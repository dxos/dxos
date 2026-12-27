//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { ringArea } from '../regions.ts';
import { type MeshData } from '../renderer.ts';
import { cutsRegion, faceAxis, faceDepth, faceNormal, lineStop, pickFace, regionFor } from './face.ts';

const UP: Scene.Vec3 = { x: 0, y: 1, z: 0 };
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

const concat = (...meshes: MeshData[]): MeshData => {
  const positions = meshes.flatMap((mesh) => [...mesh.positions]);
  let offset = 0;
  const indices = meshes.flatMap((mesh) => {
    const shifted = [...mesh.indices].map((index) => index + offset);
    offset += mesh.positions.length / 3;
    return shifted;
  });
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
};

const BLOCK = boxMesh({ x: -1, y: -1, z: -1 }, { x: 1, y: 1, z: 1 });
const at = (x: number, z: number): Scene.Vec3 => ({ x, y: 1, z });
/** The line between the middles of the top's +x and +z edges, which cuts off its corner. */
const CUT = { from: at(1, 0), to: at(0, 1) };

describe('faceNormal', () => {
  test('a direction a hair off a world axis is that axis, and any other is itself at unit length', () => {
    expect(faceNormal({ x: 0.0002, y: 0.999, z: -0.0001 })).toEqual(UP);
    // A face that leans a degree is not the axis's: taken as it, it would be looked for on a plane it is not on.
    const leaning = faceNormal({ x: Math.sin(Math.PI / 180), y: Math.cos(Math.PI / 180), z: 0 });
    expect(leaning.x).toBeCloseTo(0.017452, 6);
    expect(faceAxis(leaning)).toBeUndefined();
    expect(faceNormal({ x: 0, y: 0, z: -3 })).toEqual({ x: 0, y: 0, z: -1 });
    expect(faceNormal({ x: 1, y: 0, z: 1 })).toEqual({ x: 0.707107, y: 0, z: 0.707107 });
    expect(faceAxis(UP)).toBe('y');
    expect(faceAxis({ x: -1, y: 0, z: 0 })).toBe('x');
    expect(faceAxis(faceNormal({ x: 1, y: 0, z: 1 }))).toBeUndefined();
  });
});

describe('pickFace', () => {
  test('a side of a box no line crosses is one face, the whole of that side', () => {
    const face = pickFace(BLOCK, UP, at(0.2, 0.3), []);
    expect(face?.plain).toBe(true);
    expect(face?.regions).toHaveLength(1);
    expect(face?.ring).toHaveLength(4);
    expect(ringArea(face?.ring ?? [], UP)).toBeCloseTo(4, 6);
  });

  test('a line across a side makes two faces of it, each picked where the pointer is, and neither the whole side', () => {
    const corner = pickFace(BLOCK, UP, at(0.8, 0.8), [CUT]);
    expect(corner?.plain).toBe(false);
    expect(corner?.regions).toHaveLength(2);
    expect(corner?.ring).toHaveLength(3);
    expect(ringArea(corner?.ring ?? [], UP)).toBeCloseTo(0.5, 6);
    const rest = pickFace(BLOCK, UP, at(-0.5, -0.5), [CUT]);
    expect(rest?.plain).toBe(false);
    expect(rest?.ring).toHaveLength(5);
    expect(ringArea(rest?.ring ?? [], UP)).toBeCloseTo(3.5, 6);
    // A point on the line itself is on one of the two.
    expect([3, 5]).toContain(pickFace(BLOCK, UP, at(0.5, 0.5), [CUT])?.ring.length);
    // A line across another side leaves this one whole.
    const other = { from: { x: 1, y: 0, z: 1 }, to: { x: 1, y: 1, z: 0 } };
    expect(pickFace(BLOCK, UP, at(0.8, 0.8), [other])?.plain).toBe(true);
  });

  test('a face short of the bounds, or one of two on a plane, is a region; where the surface is not flat there is none', () => {
    // A post on the middle of the block: the block's top is no longer the top of the bounds.
    const posted = concat(BLOCK, boxMesh({ x: -0.5, y: 1, z: -0.5 }, { x: 0.5, y: 2, z: 0.5 }));
    expect(pickFace(posted, UP, at(0.9, 0.9), [])?.plain).toBe(false);
    expect(pickFace(posted, UP, { x: 0, y: 2, z: 0 }, [])?.plain).toBe(true);
    // Two posts of one height: each top is a face, and moving the top of the bounds would move both.
    const twin = concat(
      boxMesh({ x: -1, y: -1, z: -1 }, { x: -0.5, y: 1, z: 1 }),
      boxMesh({ x: 0.5, y: -1, z: -1 }, { x: 1, y: 1, z: 1 }),
    );
    const left = pickFace(twin, UP, at(-0.75, 0), []);
    expect(left?.plain).toBe(false);
    expect(ringArea(left?.ring ?? [], UP)).toBeCloseTo(1, 6);
    // No face of the block faces along its diagonal.
    expect(pickFace(BLOCK, faceNormal({ x: 1, y: 0, z: 1 }), { x: 1, y: 0, z: 1 }, [])).toBeUndefined();
  });

  test('given the faces a solid offers, a flat patch that is none of them is no face: a facet of a curve', () => {
    const top = { normal: UP, ring: [at(-1, -1), at(-1, 1), at(1, 1), at(1, -1)], plane: 0 };
    expect(pickFace(BLOCK, UP, at(0, 0), [], [top])?.plain).toBe(true);
    // Offered only its bottom, or nothing, the block's top is not picked, though its triangles lie flat there.
    const bottom = { normal: { x: 0, y: -1, z: 0 }, ring: [{ x: 0, y: -1, z: 0 }], plane: 0 };
    expect(pickFace(BLOCK, UP, at(0, 0), [], [bottom])).toBeUndefined();
    expect(pickFace(BLOCK, UP, at(0, 0), [], [])).toBeUndefined();
    // A face on a plane beside the one picked on is not it.
    const above = { ...top, ring: top.ring.map((point) => ({ ...point, y: point.y + 0.5 })) };
    expect(pickFace(BLOCK, UP, at(0, 0), [], [above])).toBeUndefined();
  });

  test('a push can take as much as the solid has behind the face', () => {
    expect(faceDepth(BLOCK, UP, at(0, 0))).toBeCloseTo(2, 6);
    expect(faceDepth(BLOCK, UP, { x: 0, y: 0.5, z: 0 })).toBeCloseTo(1.5, 6);
    expect(faceDepth(BLOCK, faceNormal({ x: 1, y: 0, z: 1 }), { x: 0.5, y: 0, z: 0.5 })).toBeCloseTo(
      Math.SQRT1_2 + Math.SQRT2,
      5,
    );
  });
});

describe('lineStop', () => {
  const square = [at(-1, -1), at(-1, 1), at(1, 1), at(1, -1)];
  // Seen from above at 100 pixels a unit.
  const toScreen = (point: Scene.Vec3) => ({ x: point.x * 100, y: point.z * 100 });
  const stop = (x: number, z: number, more: { step?: number; anywhere?: boolean } = {}) => {
    const end = lineStop({ ring: square, point: at(x, z), pointer: toScreen(at(x, z)), toScreen, detent: 8, ...more });
    return end && { x: Math.round(end.x * 1e6) / 1e6, y: end.y, z: Math.round(end.z * 1e6) / 1e6 };
  };

  test("a line's end is held on a corner or the middle of an edge the pointer is near", () => {
    expect(stop(0.95, 0.04)).toEqual(at(1, 0));
    expect(stop(-0.97, 0.96)).toEqual(at(-1, 1));
  });

  test('away from those it is the place on the edge under the pointer, a whole number of steps along it', () => {
    expect(stop(0.96, 0.4)).toEqual(at(1, 0.4));
    expect(stop(0.96, 0.4, { step: 0.25 })).toEqual(at(1, 0.5));
  });

  test('a pointer not near the boundary starts no line, but a line being drawn ends on the nearest of it', () => {
    expect(stop(0.5, 0.2)).toBeUndefined();
    expect(stop(0.5, 0.2, { anywhere: true })).toEqual(at(1, 0.2));
  });
});

describe('regionFor', () => {
  const [corner, rest] = [pickFace(BLOCK, UP, at(0.8, 0.8), [CUT]), pickFace(BLOCK, UP, at(-0.5, -0.5), [CUT])];
  const regions = corner?.regions ?? [];

  test('a line from a point on a cut goes across the part the pointer is over', () => {
    const start = at(0.5, 0.5);
    expect(regionFor(regions, start, at(0.9, 0.9), UP)).toEqual(corner?.ring);
    expect(regionFor(regions, start, at(-0.5, -0.5), UP)).toEqual(rest?.ring);
    // A point only one part holds is a line across that part, wherever the pointer is.
    expect(regionFor(regions, at(-1, 0), at(0.9, 0.9), UP)).toEqual(rest?.ring);
    expect(regionFor(regions, at(0, 0), at(0.9, 0.9), UP)).toBeUndefined();
  });

  test('a line cuts a part in two only between two places on its boundary that are apart and not on one edge', () => {
    const ring = rest?.ring ?? [];
    expect(cutsRegion(ring, at(-1, 0), at(0.5, 0.5))).toBe(true);
    expect(cutsRegion(ring, at(-1, 0), at(-1, 0.5))).toBe(false);
    expect(cutsRegion(ring, at(-1, 0), at(-1, 0))).toBe(false);
    expect(cutsRegion(ring, at(-1, 0), at(0, 0))).toBe(false);
  });
});
