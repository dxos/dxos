//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { renderHook } from '@testing-library/react';
import * as Registry from 'effect/reactivity/AtomRegistry';
import React, { type PropsWithChildren } from 'react';
import { describe, test, vi } from 'vitest';

import { type HullNode, type LayoutIntent, type Node, type Scene, applyIntent, findLayout } from '@dxos/scene';

import { type ConstrainIntent, type RenderList2D } from '../../model/index.ts';
import { constrain2D } from '../../modes/index.ts';
import { DEFAULT_LATTICE, cellBounds, collapseHulls, createNode, initialKeys } from '../../utils/index.ts';
import { drawnLists2D, fromRenderLists2D } from '../../viewport2d/index.ts';
import { useDocumentStore } from './useDocumentStore.ts';

const COUNT = 200;

const grid = (count: number): RenderList2D => {
  const nodes: Record<string, Node> = {};
  const keys = initialKeys(count);
  for (let index = 0; index < count; index++) {
    const id = `n${index}`;
    nodes[id] = createNode({
      kind: 'rect',
      id,
      z: keys[index],
      center: { x: (index % 20) * 64, y: Math.floor(index / 20) * 64 },
    });
  }
  return { id: 'root', nodes, links: {} };
};

/** Two shapes side by side on the default lattice, in one hull, stored as the editor stores a hull: its group. */
const hullOnLattice = (): Scene.SceneDocument => {
  const shape = (id: string, col: number, z: string): Node => {
    const bounds = cellBounds({ col, row: 0, spanX: 1, spanY: 1 }, DEFAULT_LATTICE);
    return {
      ...createNode({
        kind: 'rect',
        id,
        z,
        center: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
        size: { width: bounds.width, height: bounds.height },
      }),
      parent: 'hull',
    };
  };
  const hull: HullNode = {
    kind: 'hull',
    id: 'hull',
    z: 'a0',
    center: { x: 0, y: 0 },
    size: { width: 64, height: 64 },
    shape: 'box',
  };
  const root: RenderList2D = {
    id: 'root',
    nodes: { hull, a: shape('a', 0, 'a1'), b: shape('b', 1, 'a2') },
    links: {},
  };
  const document = fromRenderLists2D(Object.values(collapseHulls({ root })), { root: 'root' });
  return {
    ...document,
    layouts: document.layouts.map((layout) =>
      layout.dim === '2d' && layout.id === 'root' ? { ...layout, lattice: DEFAULT_LATTICE } : layout,
    ),
  };
};

const setup = (
  document: Scene.SceneDocument,
  options: { constrain?: ConstrainIntent; host?: boolean; snap?: boolean } = {},
) => {
  const registry = Registry.make();
  const onIntent = vi.fn<(layout: string, intent: LayoutIntent) => void>();
  const wrapper = ({ children }: PropsWithChildren) => (
    <RegistryContext.Provider value={registry}>{children}</RegistryContext.Provider>
  );
  const hook = renderHook(
    () =>
      useDocumentStore(registry, {
        document,
        context: () => ({ snap: options.snap ?? false }),
        constrain: options.constrain,
        onIntent: options.host === false ? undefined : onIntent,
      }),
    { wrapper },
  );
  const { store } = hook.result.current;
  const lists = () => registry.get(store.views);
  /** What a gesture leaves in the draw state on release: every node of `root` moved or resized by `change`. */
  const release = (change: (node: Node) => Node) => {
    const root = lists().root;
    registry.set(store.views, {
      ...lists(),
      root: { ...root, nodes: Object.fromEntries(Object.entries(root.nodes).map(([id, node]) => [id, change(node)])) },
    });
  };
  return { onIntent, lists, release };
};

const moved = (node: Node): Node => ({ ...node, center: { x: node.center.x + 10, y: node.center.y + 20 } });

/** The ids of the elements an intent writes. */
const writesOf = (intent: LayoutIntent): string[] =>
  intent.kind === 'batch'
    ? intent.intents.flatMap(writesOf)
    : intent.kind === 'update'
      ? [intent.id]
      : intent.kind === 'create'
        ? [intent.element.id]
        : [];

describe('useDocumentStore', () => {
  test('a drag of 200 elements writes once on release', ({ expect }) => {
    const { onIntent, release } = setup(fromRenderLists2D([grid(COUNT)]));
    expect(onIntent).not.toHaveBeenCalled();
    release(moved);
    expect(onIntent).toHaveBeenCalledTimes(1);
    const [layout, intent] = onIntent.mock.calls[0];
    expect(layout).toBe('root');
    expect(new Set(writesOf(intent)).size).toBe(COUNT);
  });

  test('resize emits a size update at release', ({ expect }) => {
    const document = fromRenderLists2D([grid(1)]);
    const { onIntent, release } = setup(document);
    release((node) => ({ ...node, size: { width: 64, height: 48 } }));
    expect(onIntent).toHaveBeenCalledTimes(1);
    const layout = findLayout(document, 'root');
    if (layout?.dim !== '2d') {
      throw new Error('The drawing has no 2D root layout.');
    }
    expect(applyIntent(layout, onIntent.mock.calls[0][1]).elements.n0.size).toEqual({ width: 64, height: 48 });
  });

  test('a write the mode refuses is drawn as stored', ({ expect }) => {
    const document = fromRenderLists2D([grid(2)]);
    const { onIntent, lists, release } = setup(document, { constrain: () => undefined });
    const before = lists().root.nodes.n0.center;
    release(moved);
    expect(onIntent).toHaveBeenCalledTimes(1);
    expect(lists().root.nodes.n0.center).toEqual(before);
  });

  test('a hull dragged on the lattice writes its shapes onto the cells nearest where they are dropped', ({
    expect,
  }) => {
    const document = hullOnLattice();
    const { onIntent, lists, release } = setup(document, { constrain: constrain2D, snap: true });
    // Most of a cell right and a little down: the shapes land one column right, on the same row.
    const { x: pitchX } = { x: DEFAULT_LATTICE.width + DEFAULT_LATTICE.gutterX };
    release((node) => ({ ...node, center: { x: node.center.x + 0.7 * pitchX, y: node.center.y + 90 } }));
    expect(onIntent).toHaveBeenCalled();
    const stored = onIntent.mock.calls.reduce(
      (doc, [layout, intent]) => ({
        ...doc,
        layouts: doc.layouts.map((next) => (next.id === layout ? applyIntent(next, intent) : next)),
      }),
      document,
    );
    const drawn = Object.fromEntries(drawnLists2D(stored).lists.map((list) => [list.id, list]));
    const centerOf = (col: number, row: number) => {
      const bounds = cellBounds({ col, row, spanX: 1, spanY: 1 }, DEFAULT_LATTICE);
      return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    };
    expect(drawn.root.nodes.a.center).toEqual(centerOf(1, 0));
    expect(drawn.root.nodes.b.center).toEqual(centerOf(2, 0));
    expect(lists().root.nodes.a.center).toEqual(centerOf(0, 0));
  });

  test('with no host a change is drawn as stored', ({ expect }) => {
    const { onIntent, lists, release } = setup(fromRenderLists2D([grid(2)]), { host: false });
    const before = lists().root.nodes.n0.center;
    release(moved);
    expect(onIntent).not.toHaveBeenCalled();
    expect(lists().root.nodes.n0.center).toEqual(before);
  });
});
