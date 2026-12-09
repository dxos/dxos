//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Registry from 'effect/reactivity/AtomRegistry';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import { ServiceRuntime } from '@dxos/compute-runtime';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import { spaceBrokerLayer } from './space-broker.ts';

/** A space-scoped service that answers with the space it was built for. */
const Where = Service.make('org.dxos.service.test.where', {
  version: '0.1.0',
  methods: {},
  properties: {},
  events: {},
});

describe('spaceBrokerLayer', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase());
  });

  afterEach(async () => {
    await builder.close();
  });

  test('builds a space-scoped provider for the opened space', async ({ expect }) => {
    const built: (string | undefined)[] = [];
    const provider = Service.provide(Where, {
      lifecycle: 'space',
      make: ({ space }) => {
        built.push(space);
        return Layer.succeed(Where, {});
      },
    });

    await Effect.gen(function* () {
      const runtime = yield* ServiceRuntime.make({ hostId: 'local', providers: [provider] });
      const manager = CapabilityManager.make({ registry: Registry.make() });
      manager.contribute({ interface: Capabilities.ServiceBroker, implementation: runtime.broker, module: 'test' });

      // Unbound, the app's broker has no space to build the provider in.
      const unbound = yield* ServiceBroker.get(Where).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, runtime.broker),
        Effect.flip,
      );
      expect(unbound.message).toContain('space');

      yield* ServiceBroker.get(Where).pipe(
        Effect.provide(
          spaceBrokerLayer.pipe(
            Layer.provide(Layer.merge(Database.layer(db), Layer.succeed(Capability.Service, manager))),
          ),
        ),
      );
    }).pipe(Effect.scoped, EffectEx.runPromise);

    expect(built).toEqual([db.spaceId]);
  });
});
