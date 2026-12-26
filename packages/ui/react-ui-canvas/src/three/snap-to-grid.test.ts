//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, test } from 'vitest';

import { type LayoutIntent, type Scene, applyIntent } from '@dxos/scene';

import { edgeElement, faceElement } from './sketch.ts';
import { snapToGrid3D } from './snap-to-grid.ts';

const sceneOf = (...elements: Scene.Element3D[]): Scene.SceneDocument => ({
  scenes: [],
  models: [],
  layouts: [{ id: 'main', dim: '3d', elements: Object.fromEntries(elements.map((element) => [element.id, element])) }],
});

/** The document with an edit made to its one layout. */
const edited = (document: Scene.SceneDocument, intent: LayoutIntent): Scene.SceneDocument => ({
  ...document,
  layouts: document.layouts.map((layout) => applyIntent(layout, intent)),
});

describe('snapToGrid3D', () => {
  let wasm: ManifoldToplevel;

  beforeAll(async () => {
    const Module = await import('manifold-3d');
    wasm = await Module.default();
    wasm.setup();
  });

  /** The elements after the snap; undefined when it makes no edit. */
  const snapped = (document: Scene.SceneDocument, ...ids: string[]) => {
    const intent = snapToGrid3D(document, 'main', ids, wasm);
    return intent && edited(document, intent).layouts[0].elements;
  };

  test('a body lands on the grid in place and in size', ({ expect }) => {
    const cube = {
      id: 'a',
      kind: 'cube',
      center: { x: 0.6, y: 0.5, z: -0.4 },
      scale: { x: 1.1, y: 1, z: 0.9 },
    };
    const elements = snapped(sceneOf(cube), 'a');
    expect(elements?.a).toMatchObject({ center: { x: 0.5, y: 0.5, z: -0.25 }, scale: { x: 1, y: 1, z: 1 } });
  });

  test('a size never goes under one step', ({ expect }) => {
    const cube = { id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 0.05, y: 0.5, z: 0.5 } };
    expect(snapped(sceneOf(cube), 'a')?.a).toMatchObject({ scale: { x: 0.25, y: 0.5, z: 0.5 } });
  });

  test('a quarter turn sizes the axis that runs along the grid; any other turn is only moved', ({ expect }) => {
    const size = { x: 1.1, y: 0.5, z: 0.5 };
    const quarter = {
      id: 'a',
      kind: 'cube',
      center: { x: 0.1, y: 0, z: 0 },
      scale: size,
      rotation: { x: 0, y: 0, z: 90 },
    };
    expect(snapped(sceneOf(quarter), 'a')?.a).toMatchObject({ scale: { x: 1, y: 0.5, z: 0.5 } });
    const leaning = { ...quarter, rotation: { x: 0, y: 0, z: 30 } };
    const elements = snapped(sceneOf(leaning), 'a');
    expect(elements?.a).toMatchObject({ scale: size });
    expect(elements?.a.center).not.toEqual(leaning.center);
  });

  test('a solid is measured as it is built, wherever its parts are', ({ expect }) => {
    const part = (id: string, x: number) => ({ id, kind: 'cube', center: { x, y: 0.5, z: 0.5 }, hidden: true });
    const solid = { id: 's', kind: 'solid', props: { op: 'union', operands: 'a b' } };
    // The union spans 0.1 to 1.7 across: 1.6 long, so 1.5 on the grid.
    const document = sceneOf(part('a', 0.6), part('b', 1.2), solid);
    const once = snapToGrid3D(document, 'main', ['s'], wasm);
    const after = once && edited(document, once);
    expect(after?.layouts[0].elements.s).toMatchObject({ scale: { x: 0.9375, y: 1, z: 1 } });
    expect(after && snapToGrid3D(after, 'main', ['s'], wasm)).toBeUndefined();
  });

  test('a face moves with its edges, which stay joined', ({ expect }) => {
    const corners = [
      { x: 0.1, y: 0, z: 0 },
      { x: 1.2, y: 0, z: 0 },
      { x: 0.1, y: 0, z: 1 },
    ];
    const edges = corners.map((corner, index) => edgeElement(`e${index}`, corner, corners[(index + 1) % 3]));
    const face = faceElement(
      'f',
      edges.map(({ id }) => id),
    );
    const elements = snapped(sceneOf(...edges, face), 'f', 'e0');
    edges.forEach(({ id, center }) =>
      expect(elements?.[id].center).toMatchObject({ x: (center?.x ?? 0) - 0.1, y: 0, z: center?.z }),
    );
  });

  test('a line that shares a corner with a locked one stays, so the face it bounds stays closed', ({ expect }) => {
    const corners = [
      { x: 0.1, y: 0, z: 0 },
      { x: 1.2, y: 0, z: 0 },
      { x: 0.1, y: 0, z: 1 },
    ];
    const [first, ...others] = corners.map((corner, index) =>
      edgeElement(`e${index}`, corner, corners[(index + 1) % 3]),
    );
    const face = faceElement('f', ['e0', 'e1', 'e2']);
    const document = sceneOf({ ...first, locked: true }, ...others, face);
    expect(snapped(document, 'f')).toBeUndefined();
    expect(snapped(document, 'e1', 'e2')).toBeUndefined();
    const apart = edgeElement('e3', { x: 3.1, y: 0, z: 0 }, { x: 4.1, y: 0, z: 0 });
    expect(snapped(sceneOf({ ...first, locked: true }, apart), 'e3')?.e3.center).toMatchObject({ x: 3.5 });
  });

  test('a turn of half a degree is off the grid, so the body is only moved', ({ expect }) => {
    const scale = { x: 1.1, y: 0.5, z: 0.5 };
    const cube = { id: 'a', kind: 'cube', center: { x: 0.1, y: 0, z: 0 }, scale, rotation: { x: 0, y: 0, z: 0.5 } };
    expect(snapped(sceneOf(cube), 'a')?.a).toMatchObject({ scale });
  });

  test('a round body is measured by its curve, not by the cube round it', ({ expect }) => {
    const rotation = { x: 0, y: 0, z: 30 };
    const sphere = { id: 'a', kind: 'sphere', center: { x: 0.5, y: 0.5, z: 0.5 }, rotation };
    expect(snapped(sceneOf(sphere), 'a')).toBeUndefined();
    // Turned on its side, a cone's point is at -x and its base spans y.
    const cone = { id: 'a', kind: 'cone', center: { x: 0.6, y: 0.5, z: 0.5 }, rotation: { x: 0, y: 0, z: 90 } };
    expect(snapped(sceneOf(cone), 'a')?.a.center).toEqual({ x: 0.5, y: 0.5, z: 0.5 });
  });

  test('a body turned about two axes is sized along the axis it is drawn along', ({ expect }) => {
    // The renderer turns z first, which takes the long side to y, and then x, which takes it on to z.
    const cube = {
      id: 'a',
      kind: 'cube',
      center: { x: 0.25, y: 0.25, z: 0.35 },
      scale: { x: 1.35, y: 0.5, z: 0.5 },
      rotation: { x: 90, y: 0, z: 90 },
    };
    const document = sceneOf(cube);
    const once = snapToGrid3D(document, 'main', ['a'], wasm);
    const after = once && edited(document, once);
    expect(after?.layouts[0].elements.a).toEqual({
      ...cube,
      center: { x: 0.25, y: 0.25, z: 0.375 },
      scale: { x: 1.25, y: 0.5, z: 0.5 },
    });
    expect(after && snapToGrid3D(after, 'main', ['a'], wasm)).toBeUndefined();
  });

  test('a locked body is left alone, and one on the grid is no edit', ({ expect }) => {
    const off = { id: 'a', kind: 'cube', center: { x: 0.1, y: 0, z: 0 }, locked: true };
    const on = { id: 'b', kind: 'cube', center: { x: 0.5, y: 0.5, z: 0.5 } };
    expect(snapped(sceneOf(off, on), 'a', 'b')).toBeUndefined();
  });
});
