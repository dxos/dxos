//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { checkPierce } from './pierce.ts';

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

describe('checkPierce', () => {
  test('a closed solid whose triangles meet only along edges does not pass through itself', () => {
    expect(checkPierce(mesh(TETRAHEDRON, FACES))).toBe('clear');
  });

  test('an edge through the inside of a triangle it shares no corner with is found', () => {
    const upright = [
      [0.5, -1, 0.5],
      [0.5, 1, 0.5],
      [3, 0, 3],
    ] as const;
    expect(checkPierce(mesh([...TETRAHEDRON.slice(0, 3), ...upright], [0, 2, 1, 3, 4, 5]))).toBe('pierced');
    // Moved clear of the triangle, it is not.
    const clear = upright.map(([x, y, z]): [number, number, number] => [x + 5, y, z]);
    expect(checkPierce(mesh([...TETRAHEDRON.slice(0, 3), ...clear], [0, 2, 1, 3, 4, 5]))).toBe('clear');
  });

  test('an edge that ends on a triangle, or lies in its plane, does not count', () => {
    // An edge standing on the ground triangle's inside, and one lying across it.
    const standing = [
      [0.5, 0, 0.5],
      [0.5, 1, 0.5],
      [3, 1, 3],
    ] as const;
    expect(checkPierce(mesh([...TETRAHEDRON.slice(0, 3), ...standing], [0, 2, 1, 3, 4, 5]))).toBe('clear');
    const lying = [
      [-1, 0, 0.5],
      [3, 0, 0.5],
      [1, 0, -3],
    ] as const;
    expect(checkPierce(mesh([...TETRAHEDRON.slice(0, 3), ...lying], [0, 2, 1, 3, 4, 5]))).toBe('clear');
  });

  test('a crossing is found however many triangles stand far from it', () => {
    const upright = [
      [0.5, -1, 0.5],
      [0.5, 1, 0.5],
      [3, 0, 3],
    ] as const;
    const distant = Array.from({ length: 1200 }, (_, index): [number, number, number][] => [
      [100 + index * 2, 0, 0],
      [101 + index * 2, 0, 0],
      [100 + index * 2, 1, 0],
    ]).flat();
    const points = [...TETRAHEDRON.slice(0, 3), ...upright, ...distant];
    const triangles = [0, 2, 1, 3, 4, 5, ...distant.map((_, index) => 6 + index)];
    expect(checkPierce(mesh(points, triangles))).toBe('pierced');
  });

  test('a mesh too crowded to test within the budget is unchecked, not clear', () => {
    // Parallel slanted triangles a hair apart: no two cross, but every pair's bounds overlap.
    const stacked = Array.from({ length: 1500 }, (_, index): [number, number, number][] => [
      [index * 1e-4, 0, 0],
      [1 + index * 1e-4, 1, 0],
      [index * 1e-4, 1, 1],
    ]).flat();
    expect(
      checkPierce(
        mesh(
          stacked,
          stacked.map((_, index) => index),
        ),
      ),
    ).toBe('unchecked');
    expect(
      checkPierce(
        mesh(
          stacked.slice(0, 30),
          stacked.slice(0, 30).map((_, index) => index),
        ),
      ),
    ).toBe('clear');
  });

  test('long boxes stacked apart are clear, though every pair of their triangles overlaps along their length', () => {
    // 150 boxes 200 long, each half a unit tall a unit apart: 1800 triangles, 1.6 million pairs overlapping along x.
    const corners = [0, 1, 2, 3, 4, 5, 6, 7];
    const sides = [
      0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3,
    ];
    const boxes = Array.from({ length: 150 }, (_, index) =>
      corners.map((corner): [number, number, number] => [
        corner & 4 ? 200 : 0,
        index + (corner & 2 ? 0.5 : 0),
        corner & 1 ? 1 : 0,
      ]),
    );
    const triangles = boxes.flatMap((_, index) => sides.map((corner) => index * 8 + corner));
    expect(checkPierce(mesh(boxes.flat(), triangles))).toBe('clear');
  });

  test('vertices at one place are one vertex, so triangles joined there do not cross', () => {
    // The tetrahedron with each face given corners of its own.
    const split = FACES.map((vertex) => TETRAHEDRON[vertex]);
    expect(
      checkPierce(
        mesh(
          split,
          split.map((_, index) => index),
        ),
      ),
    ).toBe('clear');
  });
});
