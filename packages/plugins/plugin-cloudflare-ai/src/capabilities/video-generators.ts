//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Credential from '@dxos/compute/Credential';
import * as Service from '@dxos/compute/Service';
import * as VideoGenerator from '@dxos/plugin-studio/VideoGenerator';

import { Catalog } from '../catalog/index.ts';
import { CLIP_CONTENT_TYPE, CLOUDFLARE_SOURCE } from '../constants.ts';
import { type Transport, fetchAccountId, runVideoModel } from '../services/cloudflare-run.ts';

const failure = (cause: unknown) =>
  new Service.CallError({
    message: cause instanceof Error ? cause.message : String(cause),
    cause,
    context: { key: VideoGenerator.Contract.key, member: 'generate' },
  });

/**
 * One provider per catalog model, so a consumer chooses a model as it chooses any service. Each is built on first
 * use and scoped to a space, where the Cloudflare grant is kept.
 */
export const providers = (options: { readonly transport?: Transport } = {}): Service.AnyProvider[] =>
  Catalog.models.map((model) =>
    Service.provide(VideoGenerator.Contract, {
      id: model.id,
      lifecycle: 'space',
      requires: [Credential.CredentialsService],
      metadata: Catalog.metadata(model),
      make: () =>
        Layer.effect(
          VideoGenerator.Contract,
          Effect.gen(function* () {
            const credentials = yield* Credential.CredentialsService;
            return {
              generate: (request) =>
                Effect.gen(function* () {
                  // Read per call, so an account connected after the provider was built is found.
                  const credential = yield* Effect.tryPromise({
                    try: () => credentials.getCredential({ service: CLOUDFLARE_SOURCE }),
                    catch: () => failure('Connect a Cloudflare account to generate video.'),
                  });
                  if (!credential.apiKey) {
                    return yield* Effect.fail(failure('Connect a Cloudflare account to generate video.'));
                  }
                  const token = Redacted.make(credential.apiKey);
                  const accountId = yield* fetchAccountId({ token, ...options });
                  const { input, duration, cost } = Catalog.fit(model, request);
                  const url = yield* runVideoModel({ accountId, token, model: model.id, input, ...options });
                  return { url, contentType: CLIP_CONTENT_TYPE, model: model.id, duration, cost };
                }).pipe(Effect.mapError(failure)),
            };
          }),
        ),
    }),
  );

export default Capability.makeModule(() =>
  Effect.succeed(Capability.contributeAll(Capabilities.ServiceProvider, providers())),
);
