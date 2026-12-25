//
// Copyright 2026 DXOS.org
//

import * as Config from 'effect/Config';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { ClientService } from '@dxos/client';

import { PublishError } from './errors.ts';

/** Whether a `dx.config.ts` is a service's: its default export comes from `Service.config`. */
export const isServiceConfig = (source: string): boolean =>
  /from\s+['"]@dxos\/service-framework(\/Service)?['"]/.test(source);

export type PublishServiceOptions = {
  readonly dir: string;
  readonly dryRun: boolean;
  readonly noBuild: boolean;
  readonly channel: Option.Option<string>;
  readonly edgeUrl: Option.Option<string>;
};

/**
 * Publishes a service (spec `org.dxos.service-framework` F-8.1) with the flags a plugin takes: builds it with the
 * service framework and uploads the manifest and modules to EDGE's service registry. Services write no AT Protocol
 * records.
 */
export const publishService = (options: PublishServiceOptions) =>
  Effect.gen(function* () {
    if (options.noBuild) {
      return yield* Effect.fail(new PublishError({ message: 'A service is always built before it is published.' }));
    }
    // A dev dependency while the framework is private: a published CLI says so rather than failing to install.
    const [{ build }, { publish }] = yield* Effect.tryPromise({
      try: () =>
        Promise.all([import('@dxos/service-framework/ServiceBuild'), import('@dxos/service-framework/ServicePublish')]),
      catch: (error) =>
        new PublishError({ message: 'Publishing a service needs @dxos/service-framework installed.', cause: error }),
    });
    const built = yield* Effect.tryPromise({
      try: () => build(options.dir),
      catch: (error) =>
        new PublishError({ message: 'Failed to build the service.', context: { dir: options.dir }, cause: error }),
    });
    const { key } = built.manifest.service;
    yield* Console.log(`Built:     ${key}@${built.manifest.version} (${built.manifest.runtime.kind})`);
    if (options.dryRun) {
      yield* Console.log(`Dry run:   ${built.files.map((file) => file.path).join(', ')}; nothing uploaded.`);
      return;
    }
    const edgeUrl = Option.isSome(options.edgeUrl)
      ? options.edgeUrl.value
      : (yield* ClientService.client).edge.http.baseUrl;
    const token = Option.getOrUndefined(
      yield* Config.option(Config.String('DX_HUB_API_KEY').pipe(Config.orElse(() => Config.String('DX_API_TOKEN')))),
    );
    if (!token && Option.isNone(options.edgeUrl)) {
      return yield* Effect.fail(
        new PublishError({
          message: 'Publishing a service needs DX_HUB_API_KEY or DX_API_TOKEN, or --edge-url for a dev-like EDGE.',
        }),
      );
    }
    const result = yield* Effect.tryPromise({
      try: () => publish(built, { edgeUrl, token, channel: Option.getOrUndefined(options.channel) }),
      catch: (error) => new PublishError({ message: 'Failed to upload the service.', context: { key }, cause: error }),
    });
    yield* Console.log(
      `Published: ${result.key}@${result.version} (${result.hash.slice(0, 12)}) on ${result.channels.join(', ') || 'no channel'}`,
    );
  });
