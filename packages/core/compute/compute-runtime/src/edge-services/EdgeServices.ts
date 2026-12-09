//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { AiService, OpaqueToolkit } from '@dxos/ai';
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
  operation,
  trace,
  toolkit,
];

/** The tags {@link providers} provide; every one resolves, since each provider falls back to `notAvailable`. */
export const tags = [
  AiService.AiService,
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

/** Builds {@link providers} over `roots`; the stack is destroyed when the layer's scope closes. */
export const layer = (roots: Context.Context<never>): Layer.Layer<Services> =>
  ServiceBroker.provide({}, ...tags).pipe(
    Layer.provide(
      Layer.effect(
        ServiceBroker.ServiceBroker,
        Effect.gen(function* () {
          const stack = new LayerStack.LayerStack({ layers: [...providers], services: roots, hostId: 'edge' });
          yield* Effect.addFinalizer(() => stack.destroy());
          return stack.getServiceBroker();
        }),
      ),
    ),
    // Unreachable: every provider is always active, so each tag resolves.
    Layer.orDie,
  );

export * as HostContext from './HostContext.ts';
export * from './working-set.ts';
