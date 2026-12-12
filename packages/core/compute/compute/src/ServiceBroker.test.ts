//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, expect, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as ServiceBroker from './ServiceBroker.ts';
import * as ServiceRegistry from './ServiceRegistry.ts';

const registry = (id: string, search: ServiceRegistry.ServiceRegistry['search']): ServiceRegistry.ServiceRegistry => ({
  id,
  name: id,
  search,
  resolve: () => Effect.die('Not resolvable.'),
});

const weather = ServiceRegistry.listing({
  registry: 'fast.test',
  name: 'weather',
  methods: ['forecast'],
  metadata: { title: 'Weather', description: 'Forecasts.', source: 'fast.test' },
});

describe('ServiceBroker.fromRegistries', () => {
  test('a registry that does not answer in time is an error, and the others still answer', async () => {
    const broker = ServiceBroker.fromRegistries(
      [registry('fast.test', () => Effect.succeed([weather])), registry('stuck.test', () => Effect.never)],
      { searchTimeout: '50 millis' },
    );
    const result = await EffectEx.runPromise(broker.search({ text: 'weather' }, {}));
    expect(result.services.map((info) => info.key)).toEqual(['fast.test/weather']);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].registry).toBe('stuck.test');
    expect(result.errors[0].message).toMatch(/stuck\.test did not answer within/);
  });

  test('a registry that fails is an error beside the others', async () => {
    const broker = ServiceBroker.fromRegistries([
      registry('fast.test', () => Effect.succeed([weather])),
      registry('down.test', () => Effect.fail(new ServiceRegistry.ServiceRegistryError({ message: 'Down.' }))),
    ]);
    const result = await EffectEx.runPromise(broker.search({}, {}));
    expect(result.services).toHaveLength(1);
    expect(result.errors).toEqual([{ registry: 'down.test', message: 'Down.' }]);
  });
});
