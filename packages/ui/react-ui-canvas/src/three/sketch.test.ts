//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { type Segment } from './loops.ts';
import {
  edgeElement,
  edgeOf,
  faceElement,
  faceOf,
  facePlace,
  loopRing,
  placedEdge,
  sketchData,
  sketchOf,
} from './sketch.ts';

const at = (x: number, z: number): Scene.Vec3 => ({ x, y: 0, z });
const segment = (id: string, from: Scene.Vec3, to: Scene.Vec3): Segment => ({ id, from, to });
/** Elements by id, each with a kind, as a layout's resolved elements have. */
const record = (elements: Scene.Element3D[]) =>
  Object.fromEntries(elements.map((element) => [element.id, { ...element, kind: element.kind ?? 'cube' }]));

describe('edges', () => {
  test('an edge is stored about its middle, and stands where it was drawn', () => {
    const element = edgeElement('e', at(0, 0), at(2, 1));
    expect(element).toEqual({
      id: 'e',
      kind: 'edge',
      center: { x: 1, y: 0, z: 0.5 },
      props: { along: '-1,0,-0.5 1,0,0.5' },
    });
    expect(edgeOf(element)).toEqual([
      { x: -1, y: 0, z: -0.5 },
      { x: 1, y: 0, z: 0.5 },
    ]);
    expect(placedEdge(element)).toEqual([at(0, 0), at(2, 1)]);
    // Its middle is kept on the layout's thousandths, which a move keeps it on; its ends are exact about it.
    const fine = edgeElement('e', at(0, 0), at(1 / 3, 0));
    expect(fine.center).toEqual({ x: 0.167, y: 0, z: 0 });
    expect(placedEdge(fine)?.[1].x).toBeCloseTo(1 / 3, 6);
    expect(edgeOf({ kind: 'edge', props: { along: '0,0,0 1,0,0 2,0,0' } })).toBeUndefined();
    expect(edgeOf({ kind: 'cube' })).toBeUndefined();
  });

  test('a moved, turned or resized edge is placed as its item is drawn', () => {
    const element = edgeElement('e', at(0, 0), at(2, 0));
    const moved = placedEdge({ ...element, center: { x: 1, y: 3, z: 0 } });
    expect(moved).toEqual([
      { x: 0, y: 3, z: 0 },
      { x: 2, y: 3, z: 0 },
    ]);
    // A quarter turn about the vertical swings it from along x to along z, about its middle.
    const turned = placedEdge({ ...element, rotation: { x: 0, y: 90, z: 0 } });
    expect(turned?.map(({ x, z }) => [Number(x.toFixed(6)) + 0, Number(z.toFixed(6)) + 0])).toEqual([
      [1, 1],
      [1, -1],
    ]);
    const doubled = placedEdge({ ...element, scale: { x: 2, y: 1, z: 1 } });
    expect(doubled?.map(({ x }) => x)).toEqual([-1, 3]);
  });
});

describe('faces', () => {
  const triangle = [
    edgeElement('a', at(0, 0), at(2, 0)),
    edgeElement('b', at(2, 0), at(0, 2)),
    edgeElement('c', at(0, 2), at(0, 0)),
  ];

  test('a face names its edges and stores nothing else', () => {
    expect(faceElement('f', ['a', 'b', 'c'])).toEqual({ id: 'f', kind: 'face', props: { edges: 'a b c' } });
    expect(faceOf(faceElement('f', ['a', 'b', 'c']))).toEqual(['a', 'b', 'c']);
    expect(faceOf({ kind: 'face', props: {} })).toBeUndefined();
    expect(faceOf({ kind: 'edge', props: { edges: 'a b' } })).toBeUndefined();
  });

  test('the ring round a loop joins its edges end to end, whichever way each was drawn and in whatever order', () => {
    const segments = new Map(
      [segment('a', at(0, 0), at(2, 0)), segment('b', at(0, 2), at(2, 0)), segment('c', at(0, 2), at(0, 0))].map(
        (entry) => [entry.id, entry],
      ),
    );
    expect(loopRing(['a', 'b', 'c'], segments)).toEqual([at(0, 0), at(2, 0), at(0, 2)]);
    expect(loopRing(['a', 'c', 'b'], segments)).toEqual([at(0, 0), at(2, 0), at(0, 2)]);
    // An edge missing, too few, or ends that do not meet: no ring.
    expect(loopRing(['a', 'b', 'gone'], segments)).toBeUndefined();
    expect(loopRing(['a', 'b'], segments)).toBeUndefined();
    segments.set('c', segment('c', at(0, 2), at(0, 0.5)));
    expect(loopRing(['a', 'b', 'c'], segments)).toBeUndefined();
  });

  test('a face stands at the middle of its edges, and nowhere once they no longer close a flat loop', () => {
    const elements = record([...triangle, faceElement('f', ['a', 'b', 'c'])]);
    const place = facePlace(elements, 'f');
    expect(place?.ring).toHaveLength(3);
    expect(place?.center.x).toBeCloseTo(2 / 3, 6);
    // Its front is up, whichever way its edges run round it.
    expect(place?.normal).toEqual({ x: 0, y: 1, z: 0 });
    const reversed = record([...triangle].reverse().concat(faceElement('f', ['c', 'b', 'a'])));
    expect(facePlace(reversed, 'f')?.normal).toEqual({ x: 0, y: 1, z: 0 });
    // It follows its edges: lifted together it is lifted; one lifted alone, the loop is open.
    const raised = (edge: Scene.Element3D): Scene.Element3D => ({
      ...edge,
      center: { x: edge.center?.x ?? 0, y: 2, z: edge.center?.z ?? 0 },
    });
    const lifted = record([...triangle.map(raised), faceElement('f', ['a', 'b', 'c'])]);
    expect(facePlace(lifted, 'f')?.center.y).toBe(2);
    const apart = { ...elements, a: { ...elements.a, center: { x: 1, y: 2, z: 0 } } };
    expect(facePlace(apart, 'f')).toBeUndefined();
    expect(facePlace({ ...elements, b: { ...elements.b, hidden: true } }, 'f')).toBeUndefined();
    expect(facePlace(elements, 'a')).toBeUndefined();
  });

  test('a layout gives its edges where they stand and its faces by name, hidden ones left out', () => {
    const elements = record([...triangle, faceElement('f', ['a', 'b', 'c']), { id: 'box', kind: 'cube' }]);
    const { segments, faces } = sketchOf({ ...elements, c: { ...elements.c, hidden: true } });
    expect(segments.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(segments[0]).toEqual({ id: 'a', from: at(0, 0), to: at(2, 0) });
    expect(faces).toEqual([{ id: 'f', edges: ['a', 'b', 'c'] }]);
  });

  test("a face's triangles are about its middle with its normal for a front; an edge's are its two ends", () => {
    const elements = record([...triangle, faceElement('f', ['a', 'b', 'c'])]);
    const face = sketchData({ id: 'f', type: 'face', elements });
    expect(face?.indices).toHaveLength(3);
    const xs = [0, 3, 6].map((offset) => face?.positions[offset] ?? 0);
    expect(xs.reduce((sum, value) => sum + value, 0)).toBeCloseTo(0, 5);
    // The same triangles are handed back while nothing they were made from changes.
    expect(sketchData({ id: 'f', type: 'face', elements: { ...elements } })).toBe(face);
    const edge = sketchData({ id: 'a', type: 'edge', elements });
    expect([...(edge?.positions ?? [])]).toEqual([-1, 0, 0, 1, 0, 0, 1, 0, 0]);
    expect(sketchData({ id: 'a', type: 'cube', elements })).toBeUndefined();
    const open = { ...elements, a: { ...elements.a, center: { x: 9, y: 0, z: 0 } } };
    expect(sketchData({ id: 'f', type: 'face', elements: open })).toBeUndefined();
  });
});
