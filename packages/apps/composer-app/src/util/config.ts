//
// Copyright 2023 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Match from 'effect/Match';

import { DXOS_VERSION, Remote } from '@dxos/client';
import { Config, Defaults, Envs, Local, Storage, getEnvString } from '@dxos/config';
import { type IdbLogStore } from '@dxos/log-store-idb';
import * as Observability from '@dxos/observability/Observability';
import * as ObservabilityExtension from '@dxos/observability/ObservabilityExtension';
import * as ObservabilityProvider from '@dxos/observability/ObservabilityProvider';
import { getHostPlatform } from '@dxos/util';

import { APP_DOMAIN, FEEDBACK_LOGS_PATH, LOG_STORE_MAX_BYTES, OBSERVABILITY_SERVICE_NAME } from './constants.ts';

export const PARAM_PROFILER = 'profiler';
export const PARAM_SAFE_MODE = 'safe';
export const PARAM_LOG_LEVEL = 'log';
/**
 * `?model=scripted` swaps every language model the assistant resolves for the offline script in
 * `util/scripted-model.ts`, so the perf flow drives a whole agent loop without a provider.
 * `?model=scripted:<scene>` names another script: `service-discovery` plays the mocked demo in
 * `demo/service-discovery/` in code mode, against mock registries and a mock video model.
 */
export const PARAM_MODEL = 'model';

/** The scripted scenes `?model=` can name. */
export type ScriptedScene = 'perf' | 'service-discovery';

/** The scene a `?model=` value names, or `undefined` for one that names no script. */
export const parseScriptedModel = (value: string | null): ScriptedScene | undefined => {
  switch (value) {
    case 'scripted':
    case 'scripted:perf':
      return 'perf';
    case 'scripted:service-discovery':
      return 'service-discovery';
    default:
      return undefined;
  }
};

export const setSafeModeUrl = (on: boolean) => {
  const url = new URL(window.location.href);
  const flat = on ? 'true' : 'false';
  url.searchParams.set(PARAM_SAFE_MODE, flat);
  history.pushState({ [PARAM_SAFE_MODE]: flat }, '', url);
  return url.toString();
};

export const setupConfig = async () => {
  const sources = [await Storage(), Envs(), Local(), Defaults()];
  // Not available in the worker.
  if (typeof window !== 'undefined') {
    const searchProps = new URLSearchParams(window.location.search);
    // TODO(burdon): Add monolithic flag. Currently, can set `target=file://local`.
    sources.splice(0, 0, Remote(searchProps.get('target') ?? undefined));
  }

  return new Config(...sources);
};

/** Data provider that sets app and OS platform tags for PostHog and OTEL. */
const platformProvider = (isTauri: boolean): Observability.DataProvider =>
  Effect.fn(function* (observability) {
    const osPlatform = yield* Match.value(isTauri).pipe(
      Match.when(
        true,
        Effect.fnUntraced(function* () {
          const { platform: tauriPlatform } = yield* Effect.promise(() => import('@tauri-apps/plugin-os'));
          return tauriPlatform();
        }),
      ),
      Match.when(false, () => Effect.succeed(getHostPlatform())),
      Match.exhaustive,
    );
    observability.setTags({ appPlatform: isTauri ? 'tauri' : 'web', osPlatform });
  });

/**
 * PostHog runtime overrides applied at `posthog.init` time when telemetry is disabled.
 * `posthog.opt_out_capturing()` blocks event capture *after* init but does not prevent the
 * recorder / dead-clicks / autocapture extension scripts from being downloaded and hooking
 * every DOM event — those scripts only respect the boot-time config. Passing these flags up
 * front means the heavy instrumentation never loads when the user has telemetry off.
 */
const POSTHOG_DISABLED_CONFIG = {
  disable_session_recording: true,
  capture_dead_clicks: false,
  capture_pageview: false,
  capture_pageleave: false,
  autocapture: false,
} as const;

/**
 * Where feedback logs are uploaded. A native build has no `/api` route on its own origin, so it must
 * name a deployment that does — its own, since each binds a separate R2 bucket.
 */
const feedbackLogsEndpoint = (config: Config, isTauri: boolean): string | undefined =>
  isTauri
    ? (getEnvString(config, 'DX_FEEDBACK_LOGS_ENDPOINT') ?? `https://${APP_DOMAIN}${FEEDBACK_LOGS_PATH}`)
    : undefined;

const composerBuildVersion = (config: Config): string | undefined => config.get('runtime.app.build.version');

/** Initialize observability extensions and data providers for Composer. */
export const initializeObservability = async (
  config: Config,
  isTauri: boolean,
  logStore?: IdbLogStore,
  observabilityDisabled = false,
  observabilityWorker?: ObservabilityExtension.Otel.OtelWorkerPort,
  sessionRecordingStart?: Effect.Effect<void>,
) =>
  Function.pipe(
    Observability.make(),
    Observability.addExtension(
      ObservabilityExtension.Otel.extensions({
        // TODO(wittjosiah): Make APP_KEY "composer"?
        serviceName: OBSERVABILITY_SERVICE_NAME,
        serviceVersion: DXOS_VERSION,
        environment: getEnvString(config, 'DX_ENVIRONMENT') ?? 'unknown',
        config,
        logs: true,
        observabilityWorker,
        metrics: true,
        traces: true,
      }),
    ),
    Observability.addExtension(
      ObservabilityExtension.PostHog.extensions({
        config,
        release: composerBuildVersion(config),
        environment: getEnvString(config, 'DX_ENVIRONMENT') ?? 'unknown',
        serviceName: OBSERVABILITY_SERVICE_NAME,
        logStore,
        feedbackLogMaxSize: LOG_STORE_MAX_BYTES,
        feedbackLogsEndpoint: feedbackLogsEndpoint(config, isTauri),
        posthog: observabilityDisabled ? POSTHOG_DISABLED_CONFIG : undefined,
        sessionRecordingStart,
      }),
    ),
    Observability.addDataProvider(ObservabilityProvider.IPData.provider(config)),
    Observability.addDataProvider(ObservabilityProvider.Storage.provider),
    Observability.addDataProvider(ObservabilityProvider.ObjectEvents.provider),
    Observability.addDataProvider(ObservabilityProvider.SpaceEvents.provider),
    // Registered here rather than in plugin-observability because this runs in the dedicated
    // worker too, and the plugin's capability only runs in the tab — so the worker's own event
    // loop would otherwise never be measured.
    Observability.addDataProvider(ObservabilityProvider.EventLoopLag.eventLoopLagProvider()),
    Observability.addDataProvider(platformProvider(isTauri)),
    Observability.initialize,
    Effect.runPromise,
  );
