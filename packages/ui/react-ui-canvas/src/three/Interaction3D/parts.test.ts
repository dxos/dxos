//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { type Part } from '../../model/index.ts';
import { meshParts } from '../parts.ts';
import { type MeshData } from '../renderer.ts';
import { offeredFaces } from './face.ts';
import {
  type OfferedPart,
  facePart,
  facesCamera,
  handleUp,
  keptParts,
  middleOf,
  nearPart,
  offeredParts,
  openedTo,
  partAt,
  partCorners,
  partKey,
  partsSummary,
  placedParts,
  samePart,
  sameParts,
  selectedFace,
  sweptParts,
  toggleParts,
} from './parts.ts';

const AXES = ['x', 'y', 'z'] as const;

/** A box between `min` and `max`, in Babylon's winding (clockwise seen from outside), each side with corners of its own. */
const boxMesh = (min: Scene.Vec3, max: Scene.Vec3): MeshData => {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [out, across, up] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ]) {
    for (const sign of [-1, 1]) {
      // Counter-clockwise seen from outside, so the triangles below run clockwise.
      const corners = (
        sign > 0
          ? [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ]
          : [
              [0, 0],
              [0, 1],
              [1, 1],
              [1, 0],
            ]
      ).map(([first, second]) => {
        const point = { x: 0, y: 0, z: 0 };
        point[AXES[out]] = sign > 0 ? max[AXES[out]] : min[AXES[out]];
        point[AXES[across]] = first ? max[AXES[across]] : min[AXES[across]];
        point[AXES[up]] = second ? max[AXES[up]] : min[AXES[up]];
        return point;
      });
      const base = positions.length / 3;
      corners.forEach(({ x, y, z }) => positions.push(x, y, z));
      indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
};

const point = (x: number, y: number, z: number): Part => ({ part: 'point', at: { x, y, z } });
const edge = (from: Scene.Vec3, to: Scene.Vec3): Part => ({ part: 'edge', ends: [from, to] });

describe('partKey', () => {
  test('a point is known by where it is, to a ten-thousandth', () => {
    expect(samePart(point(1, 2, 3), point(1.00001, 2, 3 - 0.00001))).toBe(true);
    expect(samePart(point(1, 2, 3), point(1.001, 2, 3))).toBe(false);
    // Nothing is a point but a point.
    expect(samePart(point(0, 0, 0), edge({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }))).toBe(false);
  });

  test('an edge is the same edge from either end', () => {
    const [from, to] = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
    ];
    expect(samePart(edge(from, to), edge(to, from))).toBe(true);
    expect(samePart(edge(from, to), edge(from, { x: 0, y: 1, z: 0 }))).toBe(false);
  });

  test('a whole side is known by its normal, and any other face by its outline from any start', () => {
    const up = { x: 0, y: 1, z: 0 };
    const ring = [
      { x: 0, y: 1, z: 0 },
      { x: 1, y: 1, z: 0 },
      { x: 1, y: 1, z: 1 },
    ];
    expect(samePart({ part: 'face', normal: up }, { part: 'face', normal: { ...up } })).toBe(true);
    expect(samePart({ part: 'face', normal: up }, { part: 'face', normal: { x: 1, y: 0, z: 0 } })).toBe(false);
    expect(
      samePart(
        { part: 'face', normal: up, region: ring },
        { part: 'face', normal: up, region: [ring[1], ring[2], ring[0]] },
      ),
    ).toBe(true);
    // A region of a side is not the whole side, and the same corners the other way round bound another face.
    expect(samePart({ part: 'face', normal: up, region: ring }, { part: 'face', normal: up })).toBe(false);
    expect(partKey({ part: 'face', normal: up, region: ring })).not.toBe(
      partKey({ part: 'face', normal: up, region: [...ring].reverse() }),
    );
  });
});

describe('the selection of parts', () => {
  test('toggling a part takes it out where it is selected and adds it where it is not', () => {
    const parts = [point(0, 0, 0), point(1, 0, 0)];
    expect(toggleParts(parts, point(1, 0, 0))).toEqual([point(0, 0, 0)]);
    expect(toggleParts(parts, point(2, 0, 0))).toEqual([...parts, point(2, 0, 0)]);
  });

  test('the one selected face is the face Extrude acts on; several parts, an edge or a point give none', () => {
    const face = { element: 'box', normal: { x: 0, y: 1, z: 0 } };
    expect(openedTo(face)).toEqual({ element: 'box', parts: [{ part: 'face', normal: face.normal }] });
    expect(selectedFace(openedTo(face))).toEqual(face);
    const region = [
      { x: 0, y: 1, z: 0 },
      { x: 1, y: 1, z: 0 },
      { x: 1, y: 1, z: 1 },
    ];
    expect(selectedFace(openedTo({ ...face, region }))).toEqual({ ...face, region });
    expect(selectedFace(undefined)).toBeUndefined();
    expect(selectedFace({ element: 'box', parts: [] })).toBeUndefined();
    expect(selectedFace({ element: 'box', parts: [point(0, 0, 0)] })).toBeUndefined();
    expect(selectedFace({ element: 'box', parts: [facePart(face), point(0, 0, 0)] })).toBeUndefined();
  });

  test('what is selected is summed up by kind', () => {
    expect(partsSummary([])).toBe('');
    expect(partsSummary([point(0, 0, 0)])).toBe('1 point');
    expect(partsSummary([point(0, 0, 0), { part: 'face', normal: { x: 0, y: 1, z: 0 } }, point(1, 0, 0)])).toBe(
      '1 face, 2 points',
    );
  });
});

describe('the parts an element offers', () => {
  // A unit cube seen from in front, above and to the left, as a left-handed view shows it: x to the right, y up (down
  // on screen), z away, with what is further drawn a little up and to the left.
  const toScreen = ({ x, y, z }: Scene.Vec3) => ({ x: 100 + x * 100 - z * 30, y: 200 - y * 100 - z * 30 });
  const mesh = boxMesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
  const shape = meshParts(mesh);
  const offered = offeredParts({
    shape,
    faces: offeredFaces(mesh, shape, []),
    toScreen,
    // The element's own coordinates are the world's doubled, so what is the part's and what is drawn are told apart.
    toOwn: ({ x, y, z }) => ({ x: x * 2, y: y * 2, z: z * 2 }),
  });
  const of = (kind: Part['part'], parts: readonly OfferedPart[] = offered) =>
    parts.filter(({ part }) => part.part === kind);

  test('a face faces the camera where its outline turns clockwise on screen', () => {
    const [front, back] = [0, 1].map((z) =>
      // Counter-clockwise about -z and about +z by the right-hand rule.
      (z === 0
        ? [
            [0, 0],
            [0, 1],
            [1, 1],
            [1, 0],
          ]
        : [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ]
      ).map(([x, y]) => ({ x, y, z })),
    );
    expect(facesCamera(front, toScreen)).toBe(true);
    expect(facesCamera(back, toScreen)).toBe(false);
    // A corner behind the camera has no place on screen.
    expect(facesCamera(front, (corner) => (corner.x === 0 ? undefined : toScreen(corner)))).toBe(false);
  });

  test('a cube offers 6 faces, 12 edges and 8 points; three faces, nine edges and seven points face the camera', () => {
    expect(of('face')).toHaveLength(6);
    expect(of('edge')).toHaveLength(12);
    expect(of('point')).toHaveLength(8);
    const front = offered.filter((part) => part.front);
    expect(of('face', front).map(({ part }) => (part.part === 'face' ? part.normal : undefined))).toEqual(
      expect.arrayContaining([
        { x: 0, y: 0, z: -1 },
        { x: 0, y: 1, z: 0 },
        { x: -1, y: 0, z: 0 },
      ]),
    );
    expect(of('face', front)).toHaveLength(3);
    expect(of('edge', front)).toHaveLength(9);
    expect(of('point', front)).toHaveLength(7);
    // The corner away from the camera, where the three hidden faces meet, is the one that does not.
    const hidden = of('point').find((part) => !part.front);
    expect(hidden?.corners).toEqual([{ x: 1, y: 0, z: 1 }]);
    // A part is in the element's own coordinates; its corners are where it is drawn.
    expect(hidden?.part).toEqual(point(2, 0, 2));
    // A whole side of the bounds carries no outline.
    expect(of('face').every(({ part }) => part.part === 'face' && part.region === undefined)).toBe(true);
  });

  test('a part the element cannot place is not offered', () => {
    const none = offeredParts({ shape, faces: offeredFaces(mesh, shape, []), toScreen, toOwn: () => undefined });
    expect(none).toEqual([]);
  });

  test('a line across a face makes its two regions faces of their own, each known by its outline', () => {
    const chord = { from: { x: 0.5, y: 1, z: 0 }, to: { x: 0.5, y: 1, z: 1 } };
    const faces = offeredFaces(mesh, shape, [chord]);
    expect(faces).toHaveLength(7);
    const top = faces.filter(({ normal }) => normal.y === 1);
    expect(top).toHaveLength(2);
    expect(top.every(({ plain, ring }) => !plain && ring.length === 4)).toBe(true);
  });

  test('a marquee picks the parts wholly inside it that face the camera', () => {
    const near = toScreen({ x: 1, y: 1, z: 0 });
    const box = (from: { x: number; y: number }, to: { x: number; y: number }, pad = 5) => ({
      x: Math.min(from.x, to.x) - pad,
      y: Math.min(from.y, to.y) - pad,
      width: Math.abs(to.x - from.x) + pad * 2,
      height: Math.abs(to.y - from.y) + pad * 2,
    });
    // Round one corner: the point alone, not the edges and faces that meet there.
    expect(sweptParts(offered, box(near, near), toScreen)).toEqual([point(2, 2, 0)]);
    // Round a whole edge: the edge and its two ends.
    const foot = toScreen({ x: 1, y: 0, z: 0 });
    const swept = sweptParts(offered, box(near, foot), toScreen);
    expect(swept.map((part) => part.part)).toEqual(['edge', 'point', 'point']);
    expect(samePart(swept[0], edge({ x: 2, y: 0, z: 0 }, { x: 2, y: 2, z: 0 }))).toBe(true);
    // Round the front: that face, its four edges and four corners.
    const front = sweptParts(offered, box(toScreen({ x: 0, y: 1, z: 0 }), foot), toScreen);
    expect(front.map((part) => part.part).sort()).toEqual([
      ...Array(4).fill('edge'),
      'face',
      ...Array(4).fill('point'),
    ]);
    // Round everything: only what faces the camera, though the hidden corner is inside the box too.
    const all = sweptParts(offered, { x: -1000, y: -1000, width: 2000, height: 2000 }, toScreen);
    expect(all).toHaveLength(3 + 9 + 7);
    // A box over half an edge takes neither the edge nor the end outside it.
    const half = sweptParts(offered, box(near, { x: near.x, y: near.y + 50 }), toScreen);
    expect(half).toEqual([point(2, 2, 0)]);
    expect(sweptParts(offered, { x: 900, y: 900, width: 10, height: 10 }, toScreen)).toEqual([]);
  });

  test('a click picks the point it is near, else the edge, and neither where it is on a face', () => {
    const near = toScreen({ x: 1, y: 1, z: 0 });
    const foot = toScreen({ x: 1, y: 0, z: 0 });
    expect(partAt(offered, { x: near.x + 5, y: near.y + 5 }, toScreen)).toEqual(point(2, 2, 0));
    // Past a point's reach but on the edge below it.
    const below = partAt(offered, { x: near.x + 3, y: near.y + 20 }, toScreen);
    expect(below && samePart(below, edge({ x: 2, y: 0, z: 0 }, { x: 2, y: 2, z: 0 }))).toBe(true);
    // The middle of the front face is near no edge and no corner.
    expect(partAt(offered, { x: (near.x + foot.x) / 2 - 50, y: (near.y + foot.y) / 2 }, toScreen)).toBeUndefined();
    // The hidden corner is not picked through the body.
    const hidden = toScreen({ x: 1, y: 0, z: 1 });
    expect(partAt(offered, hidden, toScreen)?.part).not.toBe('point');
  });

  test('the corners of the selected parts are a point, the two ends of an edge and the ring of a face, each once', () => {
    const upright = edge({ x: 2, y: 0, z: 0 }, { x: 2, y: 2, z: 0 });
    // The parts are in the element's own coordinates (the world's doubled); their corners are where they are drawn.
    expect(partCorners(offered, [point(2, 2, 0)])).toEqual([{ x: 1, y: 1, z: 0 }]);
    expect(partCorners(offered, [upright])).toHaveLength(2);
    // The edge's top end is the point: three parts, four corners of the front face, none twice.
    const front: Part = { part: 'face', normal: { x: 0, y: 0, z: -1 } };
    const corners = partCorners(offered, [point(2, 2, 0), upright, front]);
    expect(corners).toHaveLength(4);
    expect(corners.every((corner) => corner.z === 0)).toBe(true);
    expect(middleOf(corners)).toEqual({ x: 0.5, y: 0.5, z: 0 });
    expect(middleOf([])).toBeUndefined();
    // A part read back a last digit out is still found; one the element does not offer has no corners.
    expect(partCorners(offered, [point(2.0004, 2, 0)])).toEqual([{ x: 1, y: 1, z: 0 }]);
    expect(partCorners(offered, [point(5, 5, 5)])).toEqual([]);
  });

  test('parts the element no longer offers leave the selection, and the rest are named as they are offered now', () => {
    const parts = offered.map(({ part }) => part);
    const corner = point(2.0004, 2, 0);
    const gone = point(3, 2, 0);
    const side: Part = { part: 'face', normal: { x: 1, y: 0, z: 0 } };
    const kept = keptParts([corner, gone, edge({ x: 2, y: 2, z: 0 }, { x: 2, y: 0, z: 0 }), side], parts);
    // The corner comes back where the element has it; a whole side stays whatever is offered.
    expect(kept).toHaveLength(3);
    expect(kept[0]).toEqual(point(2, 2, 0));
    expect(kept[2]).toEqual(side);
    expect(keptParts([side], [])).toEqual([side]);
    expect(sameParts(kept, [point(2, 2, 0), kept[1], side])).toBe(true);
    expect(sameParts(kept, [corner, kept[1], side])).toBe(false);
    expect(sameParts(kept, kept.slice(1))).toBe(false);
  });

  test('two parts are one within reach: an edge from either end, a face by its corners from any start', () => {
    expect(nearPart(point(1, 1, 1), point(1.0005, 1, 1))).toBe(true);
    expect(nearPart(point(1, 1, 1), point(1.01, 1, 1))).toBe(false);
    const [from, to] = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
    ];
    expect(nearPart(edge(from, to), edge(to, from))).toBe(true);
    expect(nearPart(edge(from, to), edge(from, from))).toBe(false);
    expect(nearPart(edge(from, to), point(0, 0, 0))).toBe(false);
    const ring = [from, to, { x: 1, y: 1, z: 0 }];
    const normal = { x: 0, y: 0, z: 1 };
    const region: Part = { part: 'face', normal, region: ring };
    expect(nearPart(region, { part: 'face', normal, region: [...ring.slice(1), ring[0]] })).toBe(true);
    expect(nearPart(region, { part: 'face', normal, region: ring.slice(0, 2) })).toBe(false);
    expect(nearPart(region, { part: 'face', normal })).toBe(false);
    expect(nearPart({ part: 'face', normal }, { part: 'face', normal })).toBe(true);
    expect(nearPart({ part: 'face', normal }, { part: 'face', normal: { x: 0, y: 1, z: 0 } })).toBe(false);
  });

  test('parts shifted by a vector keep their kind, and a face its normal', () => {
    const shift = ({ x, y, z }: Scene.Vec3) => ({ x: x + 1, y, z: z - 2 });
    const normal = { x: 0, y: 1, z: 0 };
    const ring = [
      { x: 0, y: 1, z: 0 },
      { x: 1, y: 1, z: 0 },
      { x: 1, y: 1, z: 1 },
    ];
    expect(
      placedParts(
        [point(0, 0, 0), edge({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), { part: 'face', normal, region: ring }],
        shift,
      ),
    ).toEqual([
      point(1, 0, -2),
      edge({ x: 1, y: 0, z: -2 }, { x: 1, y: 1, z: -2 }),
      { part: 'face', normal, region: ring.map(shift) },
    ]);
    // A whole side has no coordinate to shift.
    expect(placedParts([{ part: 'face', normal }], shift)).toEqual([{ part: 'face', normal }]);
    // A part with a coordinate that has nowhere to go is left out.
    expect(placedParts([point(0, 0, 0), point(1, 0, 0)], (at) => (at.x === 0 ? undefined : at))).toEqual([
      point(1, 0, 0),
    ]);
    expect(placedParts([{ part: 'face', normal, region: ring }], (at) => (at.z === 1 ? undefined : at))).toEqual([]);
  });
});

describe('the handle of one selected face', () => {
  // The top of a block whose +x edge was raised a unit: it leans back towards -x.
  const tilted: Part = { part: 'face', normal: { x: 0, y: 1, z: 0 } };
  const ring = [
    { x: 1, y: 3, z: 1 },
    { x: 1, y: 3, z: -1 },
    { x: -1, y: 2, z: -1 },
    { x: -1, y: 2, z: 1 },
  ];
  const offered: OfferedPart[] = [
    { part: tilted, corners: ring, front: true },
    { part: { part: 'point', at: ring[0] }, corners: [ring[0]], front: true },
  ];

  test('it stands up square to the face, out of the element, whichever way the ring turns', () => {
    const up = handleUp(offered, [tilted]);
    expect(up?.x).toBeCloseTo(-1 / Math.sqrt(5), 6);
    expect(up?.y).toBeCloseTo(2 / Math.sqrt(5), 6);
    expect(up?.z).toBeCloseTo(0, 6);
    const reversed: OfferedPart[] = [{ part: tilted, corners: [...ring].reverse(), front: true }];
    expect(handleUp(reversed, [tilted])?.y).toBeCloseTo(2 / Math.sqrt(5), 6);
  });

  test("anything but one face keeps the world's up", () => {
    expect(handleUp(offered, [])).toBeUndefined();
    expect(handleUp(offered, [{ part: 'point', at: ring[0] }])).toBeUndefined();
    expect(handleUp(offered, [tilted, { part: 'point', at: ring[0] }])).toBeUndefined();
    // A face the element does not offer has no outline to stand square to.
    expect(handleUp([], [tilted])).toBeUndefined();
  });
});
