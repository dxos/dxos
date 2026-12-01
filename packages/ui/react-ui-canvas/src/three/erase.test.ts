//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, test } from 'vitest';

import { drawnTriangles } from './erase.ts';

/** The area of the triangles drawn, or 0 where nothing is drawn differently. */
const drawnArea = (drawn: { positions: Float32Array; indices: Uint32Array } | undefined): number => {
  const { positions = new Float32Array(), indices = new Uint32Array() } = drawn ?? {};
  const corner = (vertex: number) => [0, 1, 2].map((axis) => positions[vertex * 3 + axis]);
  let area = 0;
  for (let offset = 0; offset + 2 < indices.length; offset += 3) {
    const [first, second, third] = [0, 1, 2].map((step) => corner(indices[offset + step]));
    const [one, two] = [second, third].map((point) => point.map((value, axis) => value - first[axis]));
    area +=
      Math.hypot(
        one[1] * two[2] - one[2] * two[1],
        one[2] * two[0] - one[0] * two[2],
        one[0] * two[1] - one[1] * two[0],
      ) / 2;
  }
  return area;
};

describe('drawnTriangles', () => {
  let wasm: ManifoldToplevel;

  beforeAll(async () => {
    const Module = await import('manifold-3d');
    wasm = await Module.default();
    wasm.setup();
  });

  test('regions erased from two faces folded too shallowly for their normals to tell apart are each cut from its face', () => {
    // A roof folded by 0.05 degrees: the far corner is 0.00087 off the flat half's plane, the rings share a first point.
    const angle = (0.05 * Math.PI) / 180;
    const far = { x: Math.cos(angle), y: Math.sin(angle), z: 0 };
    const origin = { x: 0, y: 0, z: 0 };
    const ridge = { x: 0, y: 0, z: 1 };
    const drawn = drawnTriangles(
      wasm,
      {
        positions: Float32Array.from([0, 0, 0, 0, 0, 1, -1, 0, 0, far.x, far.y, far.z]),
        indices: Uint32Array.from([0, 1, 2, 1, 0, 3]),
      },
      [
        { face: { x: 0, y: 1, z: 0 }, profile: [origin, { x: -1, y: 0, z: 0 }, ridge] },
        { face: { x: -far.y, y: far.x, z: 0 }, profile: [origin, far, ridge] },
      ],
    );
    expect(drawn).toBeDefined();
    expect(drawnArea(drawn)).toBeCloseTo(0, 6);
  });

  test('regions on two shallowly folded faces that each pass the other plane are each cut from their own face', () => {
    // The 0.05 degree roof with rings a tenth the size: each ring lies on both planes, the folded face's far corner does not.
    const angle = (0.05 * Math.PI) / 180;
    const far = { x: Math.cos(angle), y: Math.sin(angle), z: 0 };
    const origin = { x: 0, y: 0, z: 0 };
    const ridge = { x: 0, y: 0, z: 1 };
    const drawn = drawnTriangles(
      wasm,
      {
        positions: Float32Array.from([0, 0, 0, 0, 0, 1, -1, 0, 0, far.x, far.y, far.z]),
        indices: Uint32Array.from([0, 1, 2, 1, 0, 3]),
      },
      [
        { face: { x: 0, y: 1, z: 0 }, profile: [origin, { x: -0.1, y: 0, z: 0 }, ridge] },
        { face: { x: -far.y, y: far.x, z: 0 }, profile: [origin, { x: far.x / 10, y: far.y / 10, z: 0 }, ridge] },
      ],
    );
    // Each half of 0.5 less its ring's 0.05.
    expect(drawnArea(drawn)).toBeCloseTo(0.9, 4);
  });
});
