//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import {
  faceOutline,
  faceRegions,
  nearestOnRing,
  planeBasis,
  regionAt,
  ringArea,
  ringCenter,
  ringStops,
  sameRing,
  splitOutline,
  triangleNormal,
  triangulate,
} from './regions.ts';
import { type MeshData } from './renderer.ts';

const UP: Scene.Vec3 = { x: 0, y: 1, z: 0 };
const AXES = ['x', 'y', 'z'] as const;

/**
 * A box from -1 to 1 on every axis, in Babylon's winding (clockwise seen from outside), each triangle with corners of
 * its own, as a mesh that was never welded has. `divisions` cuts each side into that many strips, so its edges carry
 * vertices that lie on a straight run.
 */
const boxMesh = (divisions = 1): MeshData => {
  const positions: number[] = [];
  for (const out of AXES) {
    const [first, second] = AXES.filter((axis) => axis !== out);
    for (const sign of [-1, 1]) {
      for (let strip = 0; strip < divisions; strip++) {
        const [low, high] = [-1 + (2 * strip) / divisions, -1 + (2 * (strip + 1)) / divisions];
        const quad = [
          [low, -1],
          [high, -1],
          [high, 1],
          [low, 1],
        ].map(([one, two]): Scene.Vec3 => ({ x: 0, y: 0, z: 0, [out]: sign, [first]: one, [second]: two }));
        // The quad as written turns about `first × second`; reversed where that is not the side's outward normal.
        const turns = planeBasis({ x: 0, y: 0, z: 0, [out]: sign });
        const outward = turns ? ringArea(quad, turns.normal) > 0 : false;
        const [a, b, c, d] = outward ? quad : [...quad].reverse();
        // Counter-clockwise seen from outside is (a, b, c), (a, c, d); Babylon's is each with two corners swapped.
        for (const point of [a, c, b, a, d, c]) {
          positions.push(point.x, point.y, point.z);
        }
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(positions.length / 3).map((_, index) => index),
  };
};

const sorted = (ring: readonly Scene.Vec3[]) =>
  ring.map(({ x, y, z }) => [x, y, z].map((value) => Math.round(value * 1000) / 1000 + 0).join(',')).sort();

describe('faceOutline', () => {
  test('the top face of a box is its 4 corners, counter-clockwise seen from above', () => {
    const outline = faceOutline(boxMesh(), UP, UP);
    expect(sorted(outline ?? [])).toEqual(['-1,1,-1', '-1,1,1', '1,1,-1', '1,1,1']);
    expect(ringArea(outline ?? [], UP)).toBeCloseTo(4, 6);
  });

  test('vertices on a straight run are dropped', () => {
    const outline = faceOutline(boxMesh(4), UP, { x: 0.3, y: 1, z: -0.2 });
    expect(sorted(outline ?? [])).toEqual(['-1,1,-1', '-1,1,1', '1,1,-1', '1,1,1']);
  });

  test('every side of the box has an outline, and a point on its edge picks it', () => {
    for (const out of AXES) {
      for (const sign of [-1, 1]) {
        const normal = { x: 0, y: 0, z: 0, [out]: sign };
        expect(faceOutline(boxMesh(2), normal, normal)).toHaveLength(4);
      }
    }
    expect(faceOutline(boxMesh(), UP, { x: 1, y: 1, z: 0 })).toHaveLength(4);
  });

  test('no outline where no triangle lies on the plane, faces the other way, or holds the point', () => {
    expect(faceOutline(boxMesh(), UP, { x: 0, y: 0.5, z: 0 })).toBeUndefined();
    expect(faceOutline(boxMesh(), UP, { x: 0, y: -1, z: 0 })).toBeUndefined();
    expect(faceOutline(boxMesh(), UP, { x: 3, y: 1, z: 0 })).toBeUndefined();
    expect(faceOutline(boxMesh(), { x: 0, y: 0, z: 0 }, UP)).toBeUndefined();
  });
});

describe('face regions', () => {
  const outline = faceOutline(boxMesh(), UP, UP) ?? [];
  // Between the middles of the two edges that meet at the (1, 1, 1) corner.
  const near = { from: { x: 1, y: 1, z: 0 }, to: { x: 0, y: 1, z: 1 } };
  // The same at the opposite corner.
  const far = { from: { x: -1, y: 1, z: 0 }, to: { x: 0, y: 1, z: -1 } };
  const areas = (regions: readonly (readonly Scene.Vec3[])[]) =>
    regions.map((region) => Math.abs(ringArea(region, UP))).sort();

  test('a chord between the middles of two adjacent edges cuts a triangle off a pentagon', () => {
    const split = splitOutline(outline, near.from, near.to);
    expect(split?.map((ring) => ring.length).sort()).toEqual([3, 5]);
    expect(areas(split ?? [])).toEqual([0.5, 3.5]);
    // Each side runs the way the outline does.
    expect(split?.every((ring) => ringArea(ring, UP) > 0)).toBe(true);
  });

  test('a chord from a corner to the corner opposite halves the face', () => {
    const split = splitOutline(outline, { x: 1, y: 1, z: 1 }, { x: -1, y: 1, z: -1 });
    expect(split?.map((ring) => ring.length)).toEqual([3, 3]);
    expect(areas(split ?? [])).toEqual([2, 2]);
  });

  test('a chord off the boundary, along one edge, or of no length splits nothing', () => {
    expect(splitOutline(outline, { x: 0, y: 1, z: 0 }, near.to)).toBeUndefined();
    expect(splitOutline(outline, { x: 1, y: 1, z: 0 }, { x: 1, y: 1, z: 0.5 })).toBeUndefined();
    expect(splitOutline(outline, { x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 0 })).toBeUndefined();
    expect(splitOutline(outline, { x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: -1 })).toBeUndefined();
    expect(splitOutline(outline, near.from, near.from)).toBeUndefined();
  });

  test('chords are applied in order, each to the region that holds both its ends', () => {
    expect(faceRegions(outline, [])).toEqual([outline]);
    expect(areas(faceRegions(outline, [near]))).toEqual([0.5, 3.5]);
    expect(areas(faceRegions(outline, [near, far]))).toEqual([0.5, 0.5, 3]);
    // A chord across the triangle the first one cut off, between a corner of it and the middle of the chord.
    const within = { from: { x: 1, y: 1, z: 1 }, to: { x: 0.5, y: 1, z: 0.5 } };
    expect(areas(faceRegions(outline, [near, within]))).toEqual([0.25, 0.25, 3.5]);
  });

  test('a chord that fits no region is skipped', () => {
    const off = { from: { x: 0, y: 1, z: 0 }, to: { x: 1, y: 1, z: 0 } };
    expect(faceRegions(outline, [off])).toEqual([outline]);
    expect(areas(faceRegions(outline, [near, off, far]))).toEqual([0.5, 0.5, 3]);
  });

  test('regionAt finds the region a point is in', () => {
    const regions = faceRegions(outline, [near, far]);
    const corner = regionAt(regions, { x: 0.9, y: 1, z: 0.9 }, UP);
    expect(regions[corner]).toHaveLength(3);
    expect(Math.abs(ringArea(regions[corner], UP))).toBeCloseTo(0.5, 6);
    expect(sorted(regions[corner])).toEqual(['0,1,1', '1,1,0', '1,1,1']);
    expect(sorted(regions[regionAt(regions, { x: -0.9, y: 1, z: -0.9 }, UP)])).toEqual(['-1,1,-1', '-1,1,0', '0,1,-1']);
    expect(regions[regionAt(regions, { x: 0, y: 1, z: 0 }, UP)]).toHaveLength(6);
    expect(regionAt(regions, { x: 2, y: 1, z: 0 }, UP)).toBe(-1);
  });
});

describe('filling and reading a ring', () => {
  const at = (x: number, z: number) => ({ x, y: 1, z });
  // An L: a 2 by 2 square less its +x +z quarter, counter-clockwise seen from above.
  const ell = [at(0, 0), at(0, 2), at(1, 2), at(1, 1), at(2, 1), at(2, 0)];
  const area = (ring: readonly { x: number; y: number; z: number }[], triangles: readonly number[]) => {
    let total = 0;
    for (let offset = 0; offset < triangles.length; offset += 3) {
      total += Math.abs(
        ringArea(
          [0, 1, 2].map((corner) => ring[triangles[offset + corner]]),
          UP,
        ),
      );
    }
    return total;
  };

  test('a ring that turns inwards is filled by its own area, not its hull', () => {
    const triangles = triangulate(ell, UP);
    expect(triangles).toHaveLength((ell.length - 2) * 3);
    expect(area(ell, triangles)).toBeCloseTo(3, 6);
    // The same ring the other way round fills the same.
    const reversed = [...ell].reverse();
    expect(area(reversed, triangulate(reversed, UP))).toBeCloseTo(3, 6);
    expect(triangulate(ell.slice(0, 2), UP)).toEqual([]);
  });

  test("a ring's middle is the centre of its area", () => {
    const square = [at(0, 0), at(0, 2), at(2, 2), at(2, 0)];
    expect(ringCenter(square, UP)).toEqual({ x: 1, y: 1, z: 1 });
    const middle = ringCenter(ell, UP);
    expect(middle?.x).toBeCloseTo(5 / 6, 6);
    expect(middle?.z).toBeCloseTo(5 / 6, 6);
    expect(middle?.y).toBe(1);
  });

  test("a line's end is held on a ring's corners and edge middles, or the nearest place along an edge", () => {
    const square = [at(0, 0), at(0, 2), at(2, 2), at(2, 0)];
    expect(ringStops(square)).toHaveLength(8);
    expect(ringStops(square)).toContainEqual(at(0, 1));
    expect(nearestOnRing(square, { x: 0.1, y: 1.2, z: 0.7 })).toMatchObject({ point: at(0, 0.7), edge: 0 });
    // With a step the place is a whole number of steps along the edge from its corner.
    expect(nearestOnRing(square, { x: 0.1, y: 1, z: 0.7 }, 0.5)?.point).toEqual(at(0, 0.5));
    expect(nearestOnRing(square, { x: 0.1, y: 1, z: 1.9 }, 0.75)?.point).toEqual(at(0, 2));
  });

  test('two rings are the same from any start, and not when turned the other way', () => {
    const square = [at(0, 0), at(0, 2), at(2, 2), at(2, 0)];
    expect(sameRing(square, [...square.slice(2), ...square.slice(0, 2)])).toBe(true);
    expect(sameRing(square, [...square].reverse())).toBe(false);
    expect(sameRing(square, square.slice(0, 3))).toBe(false);
    expect(sameRing(undefined, undefined)).toBe(true);
    expect(sameRing(square, undefined)).toBe(false);
  });
});

describe('slivers', () => {
  test('a triangle thinner than the tolerance has no normal, and one that is not has its outward one', () => {
    // Wound as Babylon winds a face that looks up.
    const wide = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
    ];
    expect(triangleNormal(wide, 1e-4)).toEqual({ x: 0, y: 1, z: 0 });
    // Two units long and a fiftieth of the tolerance high: what a join leaves along an edge.
    const sliver = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 2e-6 },
      { x: 2, y: 0, z: 0 },
    ];
    expect(triangleNormal(sliver, 1e-4)).toBeUndefined();
    expect(triangleNormal([wide[0], wide[0], wide[1]], 1e-4)).toBeUndefined();
  });

  test('a lip along the top of a side, facing another way, is no part of that side', () => {
    const box = boxMesh();
    // A strip standing a hair off the +x side along its top edge, facing down and out: all of it lies within the
    // tolerance of the side's plane, as the underside of a prism that overhangs the side does.
    const strip = [
      [1, 1, -1],
      [1, 1, 1],
      [1.00005, 1.00001, 1],
      [1, 1, -1],
      [1.00005, 1.00001, 1],
      [1.00005, 1.00001, -1],
    ];
    const positions = new Float32Array([...box.positions, ...strip.flat()]);
    const count = box.positions.length / 3;
    const indices = new Uint32Array([...box.indices, ...strip.map((_, index) => count + index)]);
    const side = faceOutline({ positions, indices }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    expect(side).toHaveLength(4);
    expect(ringArea(side ?? [], { x: 1, y: 0, z: 0 })).toBeCloseTo(4, 5);
  });
});
