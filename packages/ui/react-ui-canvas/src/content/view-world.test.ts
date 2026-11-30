//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type RenderList2D } from '../model/index.ts';
import { createLink, createNode } from '../utils/index.ts';
import { linkKey, nodeKey } from './content.ts';
import { viewWorld } from './view-world.ts';

const rect = (id: string, x: number, parent?: string) => ({
  ...createNode({ kind: 'rect', id, z: `a${x}`, center: { x, y: 0 } }),
  ...(parent ? { parent } : {}),
});

const link = (id: string, source: string, target: string) =>
  createLink({ path: 'line', id, z: `b${id}`, source: { node: source }, target: { node: target } });

/** A hull round A and B, a C beside it, and links A → B and B → C. */
const view: RenderList2D = {
  id: 'root',
  nodes: {
    hull: { ...createNode({ kind: 'hull', id: 'hull', z: 'a0', center: { x: 100, y: 0 } }) },
    a: rect('a', 0, 'hull'),
    b: rect('b', 200, 'hull'),
    c: rect('c', 400),
  },
  links: { ab: link('ab', 'a', 'b'), bc: link('bc', 'b', 'c') },
};

const ids = (only?: readonly string[]) =>
  viewWorld(view, { only })
    .map(({ id }) => id)
    .sort();

describe('viewWorld', () => {
  test('draws the whole view when nothing is picked', ({ expect }) => {
    expect(ids()).toEqual(
      [linkKey('ab'), linkKey('bc'), nodeKey('a'), nodeKey('b'), nodeKey('c'), nodeKey('hull')].sort(),
    );
    expect(ids([])).toEqual(ids());
  });

  test('a picked hull draws its shapes and the links between them, and no link leaving it', ({ expect }) => {
    expect(ids(['hull'])).toEqual([linkKey('ab'), nodeKey('a'), nodeKey('b'), nodeKey('hull')].sort());
  });

  test('a picked link is drawn without its ends', ({ expect }) => {
    expect(ids(['c', 'bc'])).toEqual([linkKey('bc'), nodeKey('c')].sort());
  });

  test('a shape drawn by its own outline is drawn as that outline, not as its box', ({ expect }) => {
    const polyline = createNode({ kind: 'polyline', id: 'line', z: 'a0', center: { x: 0, y: 0 } });
    const [object] = viewWorld({ id: 'root', nodes: { line: polyline }, links: {} });
    expect(object.id).toBe(nodeKey('line'));
    expect(object.elements.map(({ kind }) => kind)).toEqual(['line']);
    expect(object.elements[0]).not.toHaveProperty('closed');
  });

  test('a group instance is drawn as its parts, and picking it picks them', ({ expect }) => {
    const composite: RenderList2D = {
      id: 'composite',
      nodes: { p: rect('p', 0), q: rect('q', 200) },
      links: { pq: link('pq', 'p', 'q') },
    };
    const group = {
      ...createNode({ kind: 'instance', id: 'group', z: 'a0', center: { x: 1000, y: 0 }, scene: 'composite' }),
      size: { width: 400, height: 100 },
    };
    const scene: RenderList2D = { id: 'root', nodes: { group, c: rect('c', -600) }, links: {} };
    const world = (only?: readonly string[]) =>
      viewWorld(scene, { lists: { composite }, only })
        .map(({ id }) => id)
        .sort();
    expect(world()).toEqual([linkKey('group/pq'), nodeKey('c'), nodeKey('group/p'), nodeKey('group/q')].sort());
    expect(world(['group'])).toEqual([linkKey('group/pq'), nodeKey('group/p'), nodeKey('group/q')].sort());
  });

  test('picking a group keeps a part link that ends on no node', ({ expect }) => {
    const free = createLink({
      path: 'line',
      id: 'free',
      z: 'bfree',
      source: { point: { x: 0, y: 50 } },
      target: { point: { x: 200, y: 50 } },
    });
    const composite: RenderList2D = { id: 'composite', nodes: { p: rect('p', 0) }, links: { free } };
    const group = {
      ...createNode({ kind: 'instance', id: 'group', z: 'a0', center: { x: 1000, y: 0 }, scene: 'composite' }),
      size: { width: 400, height: 100 },
    };
    const scene: RenderList2D = { id: 'root', nodes: { group, c: rect('c', -600) }, links: {} };
    const ids = viewWorld(scene, { lists: { composite }, only: ['group'] }).map(({ id }) => id);
    expect(ids).toContain(linkKey('group/free'));
    expect(ids).not.toContain(nodeKey('c'));
  });
});
