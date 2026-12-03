//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { layout, toDsl } from './layout.ts';
import { SERVICES } from './testing.ts';

describe('ServiceGraph layout', () => {
  test('draws a frame per host, a box per provider and per unsatisfied requirement', ({ expect }) => {
    const { source, nodes } = toDsl('local', SERVICES);
    expect(source.split('\n')[1]).toBe('group h0 "local" color=light-green {');
    expect(source).toContain('group h1 "edge" color=light-blue {');

    const services = [...nodes.values()].filter((node) => node.kind === 'service');
    const externals = [...nodes.values()].flatMap((node) => (node.kind === 'external' ? [node] : []));
    expect(services).toHaveLength(SERVICES.length);
    expect(externals.map(({ key, binding }) => `${binding}:${key}`)).toEqual([
      'host:effect/persistence/KeyValueStore',
      'host:@dxos/functions/ServiceBroker',
      'host:@dxos/echo/Database/Service',
      'missing:@dxos/echo/Feed/Service',
      'local:org.dxos.platform.ai',
    ]);
  });

  test('binds a requirement to a listed provider on the side its binding names', ({ expect }) => {
    const { source } = toDsl('local', SERVICES);
    // Trigger dispatcher → process manager, in the same host.
    expect(source).toContain('edge s1 depends-on s0');
    // Detector → the translator EDGE serves.
    expect(source).toContain('edge s2 depends-on s4');
  });

  test('ignores build state, so building a service does not move it', ({ expect }) => {
    const built = SERVICES.map((service) => ({ ...service, built: true, calls: service.calls + 1 }));
    expect(toDsl('local', built).source).toBe(toDsl('local', SERVICES).source);
  });

  test('lays every box out', ({ expect }) => {
    const { source, nodes } = toDsl('local', SERVICES);
    const ids = new Set(layout(source).objects.map((object) => object.id));
    for (const id of nodes.keys()) {
      expect(ids.has(id)).toBe(true);
    }
    expect(layout(toDsl('local', []).source).objects).toEqual([]);
  });
});
