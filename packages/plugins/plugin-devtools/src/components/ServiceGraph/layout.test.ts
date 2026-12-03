//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { depthLayout, layout, toDsl } from './layout.ts';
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
    expect(toDsl('local', SERVICES).edges).toContainEqual({ from: 's1', to: 's0' });
  });

  test('ignores build state, so building a service does not move it', ({ expect }) => {
    const built = SERVICES.map((service) => ({ ...service, built: true, calls: service.calls + 1 }));
    expect(toDsl('local', built).source).toBe(toDsl('local', SERVICES).source);
  });

  test('lays every box out', ({ expect }) => {
    const { source, nodes } = toDsl('local', SERVICES);
    const { positions, frames } = layout(source);
    for (const id of nodes.keys()) {
      expect(positions[id]).toBeDefined();
    }
    expect(frames.map(({ id, host }) => `${id}:${host}`)).toEqual(['h0:local', 'h1:edge']);
    expect(layout(toDsl('local', []).source).positions).toEqual({});
  });
});

describe('depthLayout', () => {
  test('puts every requirer above what it requires, and wraps a wide layer', ({ expect }) => {
    const ids = ['app', 'a', 'b', 'c', 'base'];
    const edges = [
      { from: 'app', to: 'a' },
      { from: 'app', to: 'b' },
      { from: 'app', to: 'c' },
      { from: 'a', to: 'base' },
      { from: 'b', to: 'base' },
      { from: 'c', to: 'base' },
    ];
    const positions = depthLayout(ids, edges, { maxColumns: 2 });
    for (const { from, to } of edges) {
      expect(positions[from].y).toBeLessThan(positions[to].y);
    }
    // Three boxes at one depth in rows of two take two rows.
    expect(new Set(['a', 'b', 'c'].map((id) => positions[id].y)).size).toBe(2);
  });

  test('survives a cycle', ({ expect }) => {
    const positions = depthLayout(
      ['a', 'b'],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' },
      ],
    );
    expect(Object.keys(positions)).toHaveLength(2);
  });
});
