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
});
