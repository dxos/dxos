//
// Copyright 2025 DXOS.org
//

import type * as ConfigError from 'effect/Config';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Match from 'effect/Match';
import type * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { AiModelResolver, type AiService, EdgeResolver } from '@dxos/ai';
import { LMStudioResolver, OllamaResolver } from '@dxos/ai/resolvers';
import { spaceLayer } from '@dxos/cli-util';
import { ClientService, ConfigService } from '@dxos/client';
import { accessTokenResolverFromEdge, credentialsLayerFromDatabase } from '@dxos/compute-runtime';
import type * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Trace from '@dxos/compute/Trace';
import { type Database, Hypergraph, type Key, Registry } from '@dxos/echo';
import { registryLayer } from '@dxos/echo-client';
import { EdgeAiHttpClient, EdgeHttpClientService } from '@dxos/edge-client';
import { type Identity } from '@dxos/halo';
import { layerIdentity } from '@dxos/halo-adapter-client';

export type AiChatServices =
  | AiService.AiService
  | ConfigService
  | Credential.CredentialsService
  | Database.Service
  | Hypergraph.Service
  | Identity.Service
  | Operation.Service
  | Registry.Service
  | Trace.TraceService;

// TODO(wittjosiah): Factor out.
export const Provider = Schema.Literals(['edge', 'lmstudio', 'ollama']);
export type Provider = Schema.Schema.Type<typeof Provider>;

export type LayerOptions = {
  provider: Provider;
  spaceId: Option.Option<Key.SpaceId>;
  functions: OperationHandlerSet.OperationHandlerSet;
};

// TODO(wittjosiah): Factor out.
export const chatLayer = ({
  provider,
  spaceId,
  functions,
}: LayerOptions): Layer.Layer<AiChatServices, ConfigError.ConfigError, ClientService> => {
  const aiServiceLayer = Match.value(provider).pipe(
    // EDGE maps every model onto its provider, so the CLI bundles no provider SDK.
    Match.when('edge', () =>
      AiModelResolver.buildAiService.pipe(
        Layer.provideMerge(
          Layer.unwrap(
            Effect.map(ClientService.client, (client) =>
              EdgeResolver.make({ baseUrl: 'http://edge.internal' }).pipe(
                Layer.provide(EdgeAiHttpClient.layer(() => client.edge.http, { service: 'protocol' })),
              ),
            ),
          ),
        ),
      ),
    ),
    Match.when('lmstudio', () => AiModelResolver.buildAiService.pipe(Layer.provideMerge(LMStudioResolver.make()))),
    Match.when('ollama', () => AiModelResolver.buildAiService.pipe(Layer.provideMerge(OllamaResolver.make()))),
    Match.exhaustive,
  );

  const operationServiceLayer = Layer.effect(
    Operation.Service,
    Effect.gen(function* () {
      const handlers = yield* functions.handlers;
      return {
        invoke: (op: any, ...args: any[]) => {
          const handler = handlers.find((h: any) => h.meta.key === op.meta.key);
          if (!handler) {
            return Effect.die(`No handler found for operation: ${op.meta.key}`);
          }
          const result = handler.handler(args[0]);
          if (Effect.isEffect(result)) {
            return result as Effect.Effect<unknown>;
          }
          return Effect.promise(() => Promise.resolve(result));
        },
        schedule: () => Effect.void,
        invokePromise: async () => ({ error: new Error('Not implemented') }),
      } as Operation.OperationService;
    }),
  );

  return operationServiceLayer.pipe(
    Layer.provideMerge(
      Layer.effect(
        Registry.Service,
        Effect.gen(function* () {
          const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
          const registry = yield* Registry.Service;
          const handlers = yield* handlerSet.handlers;
          // One non-serializable definition (importSpace's `Uint8Array`) must not take the whole
          // registry down.
          registry.add(Operation.serializable(handlers));
          return registry;
        }),
      ),
    ),
    Layer.provideMerge(registryLayer()),
    Layer.provideMerge(OperationHandlerSet.provide(functions)),
    Layer.provideMerge(aiServiceLayer),
    Layer.provideMerge(credentialsLayerFromDatabase()),
    // Resolves server-custodied tokens through EDGE; the client is only touched when one is hit.
    Layer.provideMerge(
      Layer.unwrap(Effect.map(ClientService.client, (client) => accessTokenResolverFromEdge(() => client.edge.http))),
    ),
    Layer.provideMerge(spaceLayer(spaceId, true)),
    // The cross-space graph, beside the one space `spaceLayer` resolves: an operation that has to
    // FIND its space (a session report, whose hook payload cannot name one) declares this instead
    // of the database, and without it the call fails with "Service not found".
    Layer.provideMerge(Layer.unwrap(Effect.map(ClientService.client, (client) => Hypergraph.layer(client.graph)))),
    // What plugin operations declare in place of the client (e.g. the script skill's deploy and invoke).
    Layer.provideMerge(
      Layer.unwrap(Effect.map(ClientService.client, (client) => Layer.succeed(ConfigService, client.config))),
    ),
    // Only with an EDGE URL, since `client.edge` throws without one and non-EDGE providers must still start.
    Layer.provideMerge(
      Layer.unwrap(
        Effect.map(ClientService.client, (client) =>
          client.config.get('runtime.services.edge.url')
            ? Layer.succeed(EdgeHttpClientService, client.edge.http)
            : Layer.empty,
        ),
      ),
    ),
    Layer.provideMerge(Layer.unwrap(Effect.map(ClientService.client, (client) => layerIdentity(client)))),
    Layer.provideMerge(Trace.writerLayerNoop),
  );
};
