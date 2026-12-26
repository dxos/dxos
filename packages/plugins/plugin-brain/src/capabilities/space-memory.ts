//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { ClientService } from '@dxos/client';
import * as Service from '@dxos/compute/Service';
import * as MemoryService from '@dxos/echo-memory/MemoryService';
import * as RdfStore from '@dxos/echo-memory/RdfStore';
import { invariant } from '@dxos/invariant';

/** The quad store under the space's memory. */
const RdfStoreLayerSpec = Service.provide(RdfStore.RdfStore, {
  lifecycle: 'space',
  requires: [ClientService],
  make: (context) =>
    Layer.unwrap(
      Effect.gen(function* () {
        invariant(context.space, 'space context required for RdfStore layer');
        const client = yield* ClientService.client;
        return Layer.succeed(RdfStore.RdfStore, client.rdf(context.space));
      }),
    ),
});

/**
 * The space's one set of facts. The client services host runs it beside the space's store, so every page and operation
 * shares one rule evaluator per space.
 */
const MemoryLayerSpec = Service.provide(MemoryService.MemoryService, {
  lifecycle: 'space',
  requires: [ClientService],
  make: (context) =>
    Layer.unwrap(
      Effect.gen(function* () {
        invariant(context.space, 'space context required for MemoryService layer');
        const client = yield* ClientService.client;
        return Layer.succeed(MemoryService.MemoryService, client.memory(context.space));
      }),
    ),
});

export default Capability.makeModule(() =>
  Effect.succeed(Capability.contributeAll(Capabilities.ServiceProvider, [RdfStoreLayerSpec, MemoryLayerSpec])),
);
