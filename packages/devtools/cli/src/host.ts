//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Config, createClientServices } from '@dxos/client';
import { type ClientServicesProvider } from '@dxos/client-protocol';
import { type HostAddress, parseHostAddress } from '@dxos/host-bridge';

import { CliError } from './util/errors.ts';

/** Long enough for an app whose services are still starting. */
const CONNECT_TIMEOUT = 20_000;

/** Flags that only print, so they work whether or not the host can be reached. */
const PRINT_ONLY_FLAGS = ['--help', '-h', '--version', '--completions'];

/** Whether the invocation runs a command, as opposed to printing help or the version. */
export const needsHost = (argv: readonly string[]): boolean =>
  argv.length > 0 && !argv.some((arg) => PRINT_ONLY_FLAGS.includes(arg));

export type Host = {
  /** The CLI's config, pointed at the client services and the network services of the app. */
  config: Config;
  services: ClientServicesProvider;
  /** Fails when the app goes away, and never succeeds. */
  lost: Effect.Effect<never, CliError>;
};

/** Points the CLI's client at the app, without the token meant for the services that its config names. */
export const withRemoteSource = ({ values }: Config, { url }: HostAddress): Config =>
  new Config(
    { runtime: { client: { remoteSource: url } } },
    {
      ...values,
      runtime: values.runtime && {
        ...values.runtime,
        client: values.runtime.client && { ...values.runtime.client, remoteSourceAuthenticationToken: undefined },
      },
    },
  );

/**
 * Takes over the app's network services, so that a command which calls EDGE or the hub directly acts in the same
 * environment as the app. They replace the CLI's own rather than merge, since one missing there is not in use.
 */
export const withHostEnvironment = ({ values }: Config, host: Config): Config => {
  const hubUrl = values.runtime?.app?.env?.DX_HUB_URL ?? host.values.runtime?.app?.env?.DX_HUB_URL;
  return new Config(
    {
      runtime: { app: { env: hubUrl ? { DX_HUB_URL: hubUrl } : {} }, services: host.values.runtime?.services ?? {} },
    },
    { ...values, runtime: values.runtime && { ...values.runtime, services: undefined } },
  );
};

/** Connects to the Composer app that `DX_HOST` names, and takes its client services and environment. */
export const openHost = Effect.fn('openHost')(function* (
  value: string,
  localConfig: Config,
): Effect.fn.Return<Host, CliError> {
  const address = yield* Effect.try({
    try: () => parseHostAddress(value),
    catch: (cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause), cause }),
  });
  const config = withRemoteSource(localConfig, address);

  const unavailable = (cause?: unknown) =>
    new CliError({
      message: `Cannot use Composer at ${address.label} (DX_HOST): ${cause instanceof Error ? cause.message : 'it did not answer.'}`,
      cause,
    });
  const { services, hostConfig } = yield* Effect.tryPromise({
    try: async () => {
      const services = await createClientServices(config);
      await services.open();
      return { services, hostConfig: new Config(await services.services.SystemService?.getConfig()) };
    },
    catch: unavailable,
  }).pipe(Effect.timeoutOrElse({ duration: CONNECT_TIMEOUT, orElse: () => Effect.fail(unavailable()) }));

  const lost = Promise.withResolvers<void>();
  services.closed?.once(() => lost.resolve());

  return {
    config: withHostEnvironment(config, hostConfig),
    services,
    lost: Effect.promise(() => lost.promise).pipe(
      Effect.andThen(
        Effect.fail(
          new CliError({
            message: `Lost the connection to Composer at ${address.label}. What the command asked of it may be done or still running there, so check before you run it again.`,
          }),
        ),
      ),
    ),
  };
});
