//
// Copyright 2025 DXOS.org
//

import { type Resource, defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import * as Effect from 'effect/Effect';
import * as Match from 'effect/Match';
import * as Option from 'effect/Option';
import * as Ref from 'effect/Ref';

import { type Config, getEnvString, resolveTelemetryTag } from '@dxos/config';
import { LogLevel, log } from '@dxos/log';
import { isNode, isNonNullable } from '@dxos/util';

import buildSecrets from '../../cli-observability-secrets.json';
import * as ObservabilityExtension from '../../ObservabilityExtension.ts';
import {
  getOtelLogLevel,
  isObservabilityDisabled,
  storeObservabilityDisabled,
  subscribeObservabilityDisabled,
} from '../../storage/index.ts';
import { stubExtension } from '../stub.ts';
import { type OtelMetrics } from './metrics.ts';
import { type OtelDestination } from './otel.ts';
import type * as OtelLogSink from './OtelLogSink.ts';
import type * as OtelMetricsSink from './OtelMetricsSink.ts';
import type * as OtelSpanSink from './OtelSpanSink.ts';
import { RemoteMetricsForwarder } from './remote-metrics.ts';

export type OtelWorkerMessage = OtelLogSink.Message | OtelMetricsSink.Message | OtelSpanSink.Message;

/** The OTEL extension always implements `close`, unlike the general (optional) `Extension` API. */
type OtelExtension = ObservabilityExtension.Extension & { close(): Effect.Effect<void> };

/** One-way send handle into the observability worker. */
export type OtelWorkerPort = { post: (message: OtelWorkerMessage) => void };

export type ExtensionsOptions = {
  /** For the OTEL, the name of the entity for which signals (metrics or trace) are collected. */
  serviceName: string;
  /** For the OTEL, the version of the entity for which signals (metrics or trace) are collected. */
  serviceVersion: string;
  /** For the OTEL, the environment of the entity for which signals (metrics or trace) are collected. */
  environment: string;
  /** Where the user's opt-out is stored: a localForage prefix in the browser, a config directory in node. */
  namespace?: string;
  config: Config;
  endpoint?: string;
  headers?: Record<string, string>;
  additionalDestinations?: OtelDestination[];
  logs?: boolean;
  /** Minimum log level to export. Defaults to INFO (i.e. info, warn, error). */
  logLevel?: LogLevel;
  observabilityWorker?: OtelWorkerPort;
  metrics?: boolean;
  traces?: boolean;
};

/** Create an OTEL-backed observability extension for logs, metrics, and/or traces. */
export const extensions: (options: ExtensionsOptions) => Effect.Effect<ObservabilityExtension.Extension> = Effect.fn(
  function* ({
    serviceName,
    serviceVersion,
    environment,
    namespace = serviceName,
    config,
    endpoint: _endpoint,
    headers: _headers,
    additionalDestinations = [],
    // TODO(wittjosiah): Logging integration.
    //   - logger should run even if observability is disabled
    //   - logs should be cached locally in a circular buffer
    //   - logs should be flushed to the server if user opts to include them in a bug report
    logs: logsEnabled = false,
    logLevel = LogLevel.INFO,
    observabilityWorker,
    metrics: metricsEnabled = false,
    traces: tracesEnabled = false,
  }) {
    const { OtelLogs } = yield* Effect.promise(() => import('./logs.ts'));
    const { OtelMetrics } = yield* Effect.promise(() => import('./metrics.ts'));
    const { OtelTraces } = yield* Effect.promise(() => import('#otel-traces'));

    const cachedDisabled = yield* Effect.promise(() => isObservabilityDisabled(namespace));
    const disabled = cachedDisabled || isObservabilityDisabledSync(namespace);
    const storedLogLevel = yield* Effect.promise(() => getOtelLogLevel(namespace));
    const resolvedLogLevel =
      storedLogLevel != null ? (LogLevel[storedLogLevel.toUpperCase() as keyof typeof LogLevel] ?? logLevel) : logLevel;
    const enabledRef = yield* Ref.make(!disabled);
    const tags = new Map<string, string>();
    // Tags for log records only. Kept apart from `tags` because those also land on spans and on
    // metric attributes, where a per-session value would explode cardinality.
    const logTags = new Map<string, string>();

    const rawEndpoint = isNode()
      ? (process.env.DX_OTEL_ENDPOINT ?? _endpoint ?? buildSecrets.OTEL_ENDPOINT)
      : (getEnvString(config, 'DX_OTEL_ENDPOINT') ?? _endpoint);
    // The OTLP exporter (>= 0.203) validates URLs and rejects relative paths.
    // In the browser/worker, resolve relative endpoints against the current origin
    // so callers can keep using paths like `/api/otel` for proxied deployments.
    const endpoint = !isNode() && rawEndpoint?.startsWith('/') ? resolveRelativeEndpoint(rawEndpoint) : rawEndpoint;
    const headers =
      _headers ??
      Match.value(isNode()).pipe(
        Match.when(true, () => Option.fromNullishOr(process.env.DX_OTEL_HEADERS ?? buildSecrets.OTEL_HEADERS)),
        Match.when(false, () => Option.fromNullishOr(getEnvString(config, 'DX_OTEL_HEADERS'))),
        Match.exhaustive,
        Option.map((raw) => parseHeaders(raw)),
        Option.getOrElse(() => undefined),
      );

    if (!endpoint) {
      log.info('Missing OTEL_ENDPOINT');
    }

    const destinations: OtelDestination[] = [
      ...(endpoint ? [{ endpoint, headers: headers ?? {} }] : []),
      ...additionalDestinations,
    ];
    if (destinations.length === 0) {
      return stubExtension;
    }
    log.info('otel destinations', { destinations: destinations.map(({ endpoint }) => endpoint) });

    // Matches edge's `ctx.tag` span attribute (stamped by the edge log middleware
    // when it reads the `X-DXOS-Client-Tag` header, see
    // /edge/packages/services/edge/src/log-middleware.ts).
    //
    // Stamped in TWO places:
    //   1. Resource attribute — so logs and metrics emitted from this extension
    //      also carry it, and for zero per-span cost.
    //   2. Span attribute via `tags` — because edge puts `ctx.tag` in the span-
    //      attribute context (not resource), and SigNoz indexes the two contexts
    //      separately. Stamping it on span attributes here keeps a single
    //      `ctx.tag = <value>` filter matching spans from both tiers in SigNoz
    //      without requiring qualified `attribute.ctx.tag`/`resource.ctx.tag` syntax.
    const clientTag = resolveTelemetryTag(config);
    if (clientTag) {
      tags.set('ctx.tag', clientTag);
    }

    // `service.version` is the SDK constant and cannot separate two deploys of one release.
    // Constant per build, so it adds no concurrent metric series. The semconv key `vcs.ref.head.revision` is
    // inlined to keep the 14k-export `semantic-conventions/incubating` module out of the bundle.
    const commitHash = config.get('runtime.app.build.commitHash');

    const baseAttributes = {
      [ATTR_SERVICE_NAME]: serviceName,
      [ATTR_SERVICE_VERSION]: serviceVersion,
      'deployment.environment': environment,
      'dxos.process.type': detectProcessType(),
      ...(clientTag ? { 'ctx.tag': clientTag } : {}),
      ...(commitHash ? { 'vcs.ref.head.revision': commitHash } : {}),
    };
    const sessionId = crypto.randomUUID();
    const { resource, metricsResource } = createResources(baseAttributes, sessionId);

    const traces =
      tracesEnabled && !disabled
        ? new OtelTraces({
            destinations,
            resource,
            getTags: () => Object.fromEntries(tags),
            spanSink: observabilityWorker
              ? { post: (record: OtelSpanSink.Span) => observabilityWorker.post(record) }
              : undefined,
          })
        : undefined;
    const remoteLogs = logsEnabled && !disabled ? observabilityWorker : undefined;
    const logs =
      logsEnabled && !disabled && !remoteLogs
        ? new OtelLogs({
            destinations,
            resource,
            getTags: () => ({ ...Object.fromEntries(tags), ...Object.fromEntries(logTags) }),
            logLevel: resolvedLogLevel,
            onTraceFlagged: (traceId) => traces?.promote(traceId),
          })
        : undefined;

    const remoteMetrics =
      metricsEnabled && observabilityWorker && !disabled
        ? new RemoteMetricsForwarder(observabilityWorker.post)
        : undefined;
    const metrics =
      metricsEnabled && !disabled && !observabilityWorker
        ? new OtelMetrics({
            destinations,
            resource: metricsResource,
            getTags: () => Object.fromEntries(tags),
          })
        : undefined;

    // Stops every exporter of this context. The sink worker is told first: logs reach it through a
    // processor this extension does not own, so detaching nothing here would leave them exporting.
    let stopped = false;
    const stop = Effect.fn(function* () {
      if (stopped) {
        return;
      }
      stopped = true;
      if (remoteLogs || remoteMetrics || (traces && observabilityWorker)) {
        observabilityWorker?.post({ type: 'otel-stop' });
      }
      // TODO(wittjosiah): `close` drains by design, so revoking still ships what is queued;
      //   discarding it means shutting each exporter down before its provider.
      yield* extension.close();
    });
    const detachLogs = () => {
      if (logs) {
        const index = log.runtimeConfig.processors.indexOf(logs.logProcessor);
        if (index >= 0) {
          log.runtimeConfig.processors.splice(index, 1);
        }
      }
    };

    // An opt-out written in another context (the tab, for this dedicated worker) stops this one too.
    const unsubscribeDisabled = subscribeObservabilityDisabled(namespace, (nowDisabled) => {
      if (nowDisabled) {
        Ref.set(enabledRef, false).pipe(Effect.runSync);
        detachLogs();
        stop().pipe(Effect.runFork);
      }
    });

    const extension: OtelExtension = {
      initialize: () =>
        Effect.sync(() => {
          if (logs) {
            log.runtimeConfig.processors.push(logs.logProcessor);
          }
          if (remoteLogs) {
            remoteLogs.post({
              type: 'otel-init',
              destinations,
              resourceAttributes: { ...baseAttributes, 'session.id': sessionId },
              logLevel: resolvedLogLevel,
              tags: Object.fromEntries(tags),
            });
          }
          if (remoteMetrics) {
            observabilityWorker?.post({
              type: 'otel-metrics-init',
              destinations,
              resourceAttributes: baseAttributes,
              tags: Object.fromEntries(tags),
            });
          }
          if (traces) {
            if (observabilityWorker) {
              observabilityWorker.post({
                type: 'otel-traces-init',
                destinations,
                resourceAttributes: { ...baseAttributes, 'session.id': sessionId },
              });
            }
            traces.start();
          }
        }),
      enable: Effect.fn(function* () {
        yield* Effect.promise(() => storeObservabilityDisabled(namespace, false));
        yield* Ref.update(enabledRef, () => true);
      }),
      // Ordered so nothing is captured after this point: the processor does not consult
      // `enabledRef`, and the store is awaited before a shutdown that may throw.
      disable: Effect.fn(function* () {
        yield* Ref.update(enabledRef, () => false);
        detachLogs();
        yield* Effect.promise(() => storeObservabilityDisabled(namespace, true));
        yield* stop();
      }),
      close: () =>
        Effect.promise(async () => {
          unsubscribeDisabled();
          remoteMetrics?.flush();
          remoteLogs?.post({ type: 'otel-flush' });
          // Run logs/metrics close concurrently and swallow their failures so the
          // tracer provider shutdown below ALWAYS runs. Without this, a rejection
          // from logs or metrics would drop the tracer provider's BatchSpanProcessor
          // queue on process exit, manifesting as "Missing Span" in SigNoz for any
          // already-exported children.
          const results = await Promise.allSettled([logs?.close(), metrics?.close(), remoteMetrics?.close()]);
          for (const result of results) {
            if (result.status === 'rejected') {
              log.catch(result.reason);
            }
          }
          // Critical: shut down the tracer provider so BatchSpanProcessor drains its
          // queue. Otherwise spans enqueued in the last 5s (close/teardown spans)
          // are dropped on process exit.
          await traces?.close();
        }),
      flush: () =>
        Effect.promise(async () => {
          remoteMetrics?.flush();
          remoteLogs?.post({ type: 'otel-flush' });
          const results = await Promise.allSettled([logs?.flush(), metrics?.flush()]);
          for (const result of results) {
            if (result.status === 'rejected') {
              log.catch(result.reason);
            }
          }
          await traces?.flush();
        }),
      setTags: (incomingTags, kind) => {
        const target = kind === 'logs' ? logTags : tags;
        for (const [key, value] of Object.entries(incomingTags)) {
          target.set(key, value);
        }
        remoteLogs?.post({ type: 'otel-tags', tags: { ...incomingTags } });
      },
      get enabled() {
        return Ref.get(enabledRef).pipe(Effect.runSync);
      },
      apis: [
        {
          kind: 'logs',
          isAvailable: () => Effect.succeed(!!logs || !!remoteLogs),
        } satisfies ObservabilityExtension.ExtensionApi,
        metricsApi(metrics ?? remoteMetrics),
        traces
          ? ({ kind: 'traces', isAvailable: () => Effect.succeed(true) } satisfies ObservabilityExtension.ExtensionApi)
          : undefined,
      ].filter(isNonNullable),
    };

    return extension;
  },
);

const metricsApi = (
  metrics: OtelMetrics | RemoteMetricsForwarder | undefined,
): ObservabilityExtension.ExtensionApi | undefined =>
  metrics
    ? ({
        kind: 'metrics',
        isAvailable: () => Effect.succeed(true),
        gauge: (name, value, tags, meta) => metrics.gauge(name, value, tags, meta),
        increment: (name, value, tags, meta) => metrics.increment(name, value, tags, meta),
        distribution: (name, value, tags, meta) => metrics.distribution(name, value, tags, meta),
        observe: (name, callback, tags, meta) => metrics.observe(name, callback, tags, meta),
      } satisfies ObservabilityExtension.ExtensionApi)
    : undefined;

/**
 * Builds the resource for logs/traces and the separate one for metrics.
 * Metrics omit `session.id` because a per-page-load attribute mints a new time series on every
 * reload. A separate resource is the only option: views reach datapoint attributes, not resource ones.
 */
export const createResources = (
  attributes: Record<string, string>,
  sessionId: string,
): { resource: Resource; metricsResource: Resource } => ({
  resource: defaultResource().merge(resourceFromAttributes({ ...attributes, 'session.id': sessionId })),
  metricsResource: defaultResource().merge(resourceFromAttributes(attributes)),
});

/**
 * Synchronous best-effort check for observability opt-out.
 * Prevents telemetry from being emitted before the async storage check completes.
 */
const isObservabilityDisabledSync = (serviceName: string): boolean => {
  if (isNode()) {
    return process.env.DX_DISABLE_OBSERVABILITY === 'true';
  }
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(`${serviceName}/observability-disabled`) === 'true';
    }
  } catch {
    // localStorage not available (e.g., in workers).
  }
  return false;
};

/** Best-effort detection of the JavaScript execution context type. */
const detectProcessType = (): string => {
  if (isNode()) {
    return 'node';
  }
  if (typeof window !== 'undefined') {
    return 'browser';
  }
  if (typeof (globalThis as any).ServiceWorkerGlobalScope !== 'undefined') {
    return 'service-worker';
  }
  if (typeof (globalThis as any).SharedWorkerGlobalScope !== 'undefined') {
    return 'shared-worker';
  }
  return 'dedicated-worker';
};

/**
 * Resolves a relative OTLP endpoint path against the current global origin.
 * Workers expose the same `globalThis.location` as the page that spawned them;
 * if neither is available we fall back to the original path and let the OTLP
 * exporter surface the configuration error.
 */
const resolveRelativeEndpoint = (path: string): string => {
  const origin = (globalThis as { location?: { origin?: string } }).location?.origin;
  return origin ? `${origin}${path}` : path;
};

const parseHeaders = (unparsedHeaders: string): Record<string, string> => {
  return unparsedHeaders.split(';').reduce((acc: Record<string, string>, header) => {
    const [key, ...rest] = header.split(':');
    if (key && rest.length > 0) {
      acc[key.trim().toLowerCase()] = rest.join(':').trim();
    }

    return acc;
  }, {});
};
