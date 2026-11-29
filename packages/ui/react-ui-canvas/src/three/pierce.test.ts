//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { selfPierces } from './pierce.ts';

const mesh = (points: readonly (readonly [number, number, number])[], triangles: readonly number[]) => ({
  positions: new Float32Array(points.flat()),
  indices: new Uint32Array(triangles),
});

// A tetrahedron on the ground with its apex a unit up.
const TETRAHEDRON: [number, number, number][] = [
  [0, 0, 0],
  [2, 0, 0],
  [0, 0, 2],
  [0.5, 1, 0.5],
];
const FACES = [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3];

describe('selfPierces', () => {
  test('a closed solid whose triangles meet only along edges does not pass through itself', () => {
    expect(selfPierces(mesh(TETRAHEDRON, FACES))).toBe(false);
  });

  test('an edge through the inside of a triangle it shares no corner with is found', () => {
    const upright = [
      [0.5, -1, 0.5],
      [0.5, 1, 0.5],
      [3, 0, 3],
    ] as const;
    expect(selfPierces(mesh([...TETRAHEDRON.slice(0, 3), ...upright], [0, 2, 1, 3, 4, 5]))).toBe(true);
    // Moved clear of the triangle, it is not.
    const clear = upright.map(([x, y, z]): [number, number, number] => [x + 5, y, z]);
    expect(selfPierces(mesh([...TETRAHEDRON.slice(0, 3), ...clear], [0, 2, 1, 3, 4, 5]))).toBe(false);
  });

  test('an edge that ends on a triangle, or lies in its plane, does not count', () => {
    // An edge standing on the ground triangle's inside, and one lying across it.
    const standing = [
      [0.5, 0, 0.5],
      [0.5, 1, 0.5],
      [3, 1, 3],
    ] as const;
    expect(selfPierces(mesh([...TETRAHEDRON.slice(0, 3), ...standing], [0, 2, 1, 3, 4, 5]))).toBe(false);
    const lying = [
      [-1, 0, 0.5],
      [3, 0, 0.5],
      [1, 0, -3],
    ] as const;
    expect(selfPierces(mesh([...TETRAHEDRON.slice(0, 3), ...lying], [0, 2, 1, 3, 4, 5]))).toBe(false);
  });

  test('vertices at one place are one vertex, so triangles joined there do not cross', () => {
    // The tetrahedron with each face given corners of its own.
    const split = FACES.map((vertex) => TETRAHEDRON[vertex]);
    expect(
      selfPierces(
        mesh(
          split,
          split.map((_, index) => index),
        ),
      ),
    ).toBe(false);
  });
});
