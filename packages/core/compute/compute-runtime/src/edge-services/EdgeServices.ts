//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import type * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';

import { AiService, OpaqueToolkit, TranscriptionService } from '@dxos/ai';
import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import type * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database, Hypergraph, Registry } from '@dxos/echo';

import * as LayerStack from '../LayerStack.ts';
import { accessTokenResolver } from './access-token-resolver.ts';
import { ai } from './ai.ts';
import { credentials } from './credentials.ts';
import { database } from './database.ts';
import { hypergraph } from './hypergraph.ts';
import { operation } from './operation.ts';
import { registry } from './registry.ts';
import { toolkit } from './toolkit.ts';
import { trace } from './trace.ts';
import { transcription } from './transcription.ts';

/**
 * The services EDGE provides to an operation it runs, one provider per file in this directory. Every host builds the
 * same list over its own {@link HostContext} roots. Each provider is `application` scoped because the stack that
 * builds them lives exactly as long as its host's context: one call in a bundle's isolate, one process in its
 * Durable Object.
 */
export const providers: readonly Service.AnyProvider[] = [
  database,
  hypergraph,
  registry,
  accessTokenResolver,
  credentials,
  ai,
  transcription,
  operation,
  trace,
  toolkit,
];

/** The tags {@link providers} provide; every one resolves, since each provider falls back to `notAvailable`. */
export const tags = [
  AiService.AiService,
  TranscriptionService.TranscriptionService,
  Credential.AccessTokenResolver,
  Credential.CredentialsService,
  Database.Service,
  Hypergraph.Service,
  Trace.TraceService,
  Operation.Service,
  Registry.Service,
  OpaqueToolkit.OpaqueToolkitProvider,
] as const;

export type Services = Context.Service.Identifier<(typeof tags)[number]>;

/**
 * A host's own providers, built beside {@link providers} over the same roots. One whose tag a shared provider also
 * provides replaces it, as a bundle's `Operation.Service` runs the bundle's own operations in process. A provider whose
 * requirement the host lacks is pruned, and its tag is then not provided at all, since a host-specific service has no
 * `notAvailable` form.
 */
export type Extension = {
  readonly providers: readonly Service.AnyProvider[];
  readonly roots: Context.Context<never>;
};

const none: Context.Context<never> = Context.empty();

/**
 * The services `tags` name, resolved through the broker; one it cannot provide is left out, so a handler run in this
 * context fails at the service it lacks rather than before it starts.
 */
export const resolveContext = (
  tags: readonly Service.AnyTag[],
): Effect.Effect<Context.Context<never>, never, Scope.Scope | ServiceBroker.ServiceBroker> =>
  Effect.reduce(
    tags,
    () => none,
    (context, tag) =>
      ServiceBroker.resolve(tag, {}).pipe(
        Effect.map((service): Context.Context<never> => Context.add(context, tag, service)),
        Effect.catchTag('ServiceNotAvailable', () => Effect.succeed(context)),
      ),
  );

/**
 * Builds {@link providers}, and the host's `extension`, over `roots`; the stack is destroyed when the layer's scope
 * closes. A provider that requires `ServiceBroker` is handed the stack's own broker, so it can build a fresh context
 * from the stack for each handler it runs.
 */
export const layer = (roots: Context.Context<never>, extension?: Extension): Layer.Layer<Services> => {
  const extensionProviders = extension?.providers ?? [];
  const replaced = new Set(extensionProviders.map((provider) => provider.tag.key));
  const sharedKeys = new Set<string>(tags.map((tag) => tag.key));
  const extraTags = extensionProviders.map((provider) => provider.tag).filter((tag) => !sharedKeys.has(tag.key));
  const broker = Layer.effect(
    ServiceBroker.ServiceBroker,
    Effect.gen(function* () {
      // Bound once the stack exists; a provider resolves through it only while the stack is built, which is after.
      let stackBroker: ServiceBroker.ServiceBroker | undefined;
      const self = ServiceBroker.make(
        (tag, context) =>
          Effect.suspend(() =>
            stackBroker === undefined
              ? Effect.fail(new ServiceBroker.ServiceNotAvailableError(tag.key))
              : stackBroker.resolve(tag, context),
          ),
        {
          services: {
            get: Effect.suspend(() => (stackBroker ?? ServiceBroker.empty).services.get),
            changes: Stream.suspend(() => (stackBroker ?? ServiceBroker.empty).services.changes),
          },
          search: (request, context) =>
            Effect.suspend(() => (stackBroker ?? ServiceBroker.empty).search(request, context)),
        },
      );
      const stack = new LayerStack.LayerStack({
        layers: [...providers.filter((provider) => !replaced.has(provider.tag.key)), ...extensionProviders],
        services: Context.add(
          extension === undefined ? roots : Context.merge(roots, extension.roots),
          ServiceBroker.ServiceBroker,
          self,
        ),
        hostId: 'edge',
      });
      stackBroker = stack.getServiceBroker();
      yield* Effect.addFinalizer(() => stack.destroy());
      return stackBroker;
    }),
  );
  return Layer.mergeAll(ServiceBroker.provide({}, ...tags), Layer.effectContext(resolveContext(extraTags))).pipe(
    Layer.provide(broker),
    // Unreachable: every shared tag has a provider that is always active, the host's replacement or the shared one.
    Layer.orDie,
  );
};

export * as HostContext from './HostContext.ts';
export * from './working-set.ts';
