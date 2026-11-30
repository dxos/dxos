//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { triangleNormal } from './regions.ts';
import { renderList } from './render-list.ts';
import { WIRE_RADIUS, isSurface, wireData, wireElement, wireMesh, wireOf, wirePlane } from './wire.ts';

const at = (x: number, y: number, z: number): Scene.Vec3 => ({ x, y, z });

// A right triangle on the ground, and an L of six corners, which turns inwards at one of them.
const TRIANGLE = [at(0, 0, 0), at(2, 0, 0), at(0, 0, 2)];
const ELL = [at(0, 0, 0), at(2, 0, 0), at(2, 0, 1), at(1, 0, 1), at(1, 0, 2), at(0, 0, 2)];

/** The triangles of a mesh, each as its three corners. */
const trianglesOf = ({ positions, indices }: { positions: Float32Array; indices: Uint32Array }): Scene.Vec3[][] =>
  Array.from({ length: indices.length / 3 }, (_, triangle) =>
    [0, 1, 2].map((corner) => {
      const offset = indices[triangle * 3 + corner] * 3;
      return at(positions[offset], positions[offset + 1], positions[offset + 2]);
    }),
  );

/** The triangles that lie flat on the ground: a surface's, as the bars along a line stand off it. */
const onGround = (triangles: Scene.Vec3[][]): Scene.Vec3[][] =>
  triangles.filter((triangle) => triangle.every(({ y }) => Math.abs(y) < 1e-9));

/** The area of a triangle. */
const areaOf = ([first, second, third]: Scene.Vec3[]): number => {
  const [left, right] = [
    at(second.x - first.x, second.y - first.y, second.z - first.z),
    at(third.x - first.x, third.y - first.y, third.z - first.z),
  ];
  return (
    Math.hypot(
      left.y * right.z - left.z * right.y,
      left.z * right.x - left.x * right.z,
      left.x * right.y - left.y * right.x,
    ) / 2
  );
};

describe('wire', () => {
  test('an element stores a line as its points in order, and that it is closed only when it is', () => {
    const open = wireElement('w', { points: TRIANGLE.slice(0, 2), closed: false });
    expect(open).toEqual({ id: 'w', kind: 'wire', props: { along: '0,0,0 2,0,0' } });
    expect(wireOf(open)).toEqual({ points: TRIANGLE.slice(0, 2), closed: false });
    const closed = wireElement('w', { points: TRIANGLE, closed: true });
    expect(closed.props).toEqual({ along: '0,0,0 2,0,0 0,0,2', closed: true });
    expect(wireOf(closed)).toEqual({ points: TRIANGLE, closed: true });
    // One point is no line, nor is anything but a wire, nor a wire whose points do not read.
    expect(wireOf({ kind: 'wire', props: { along: '0,0,0' } })).toBeUndefined();
    expect(wireOf({ kind: 'wire', props: { along: '0,0,0 1,0' } })).toBeUndefined();
    expect(wireOf({ kind: 'score', props: { along: '0,0,0 2,0,0' } })).toBeUndefined();
  });

  test('a ring of points is flat where all of them lie on one plane round some area', () => {
    // Counter-clockwise seen from below: the ground triangle as written turns about the downward normal.
    const normal = wirePlane(TRIANGLE);
    expect(normal?.x).toBeCloseTo(0);
    expect(normal?.y).toBeCloseTo(-1);
    expect(wirePlane([...TRIANGLE].reverse())?.y).toBeCloseTo(1);
    expect(wirePlane(ELL)).toBeDefined();
    // A corner lifted off the plane, three points in a row, and two points: none bounds a flat area.
    expect(wirePlane([...TRIANGLE, at(2, 0.5, 2)])).toBeUndefined();
    expect(wirePlane([at(0, 0, 0), at(1, 0, 0), at(2, 0, 0)])).toBeUndefined();
    expect(wirePlane(TRIANGLE.slice(0, 2))).toBeUndefined();
    // Tilted, it is as flat as it is lying down.
    expect(wirePlane([at(0, 0, 0), at(2, 1, 0), at(0, 0, 2)])).toBeDefined();
  });

  test('a wire bounds a surface only when it is closed and flat', () => {
    expect(isSurface({ points: TRIANGLE, closed: true })).toBe(true);
    expect(isSurface({ points: TRIANGLE, closed: false })).toBe(false);
    expect(isSurface({ points: [...TRIANGLE, at(2, 0.5, 2)], closed: true })).toBe(false);
  });

  test('an open wire is drawn as a bar along each segment, and no surface', () => {
    const mesh = wireMesh({ points: TRIANGLE, closed: false });
    const triangles = trianglesOf(mesh);
    // Two segments, each a six-sided bar of two triangles a side.
    expect(triangles).toHaveLength(2 * 6 * 2);
    expect(onGround(triangles)).toHaveLength(0);
    expect(mesh.twoSided).toBe(true);
    // The bar is as thick as a wire is drawn: every corner is that far from its segment's line.
    const first = triangles.slice(0, 12).flat();
    expect(Math.max(...first.map(({ y, z }) => Math.hypot(y, z)))).toBeCloseTo(WIRE_RADIUS, 6);
    // Each triangle faces out from the segment it is drawn round.
    for (const triangle of triangles.slice(0, 12)) {
      const normal = triangleNormal(triangle, 1e-9);
      const middle = at(
        0,
        (triangle[0].y + triangle[1].y + triangle[2].y) / 3,
        (triangle[0].z + triangle[1].z + triangle[2].z) / 3,
      );
      expect((normal?.y ?? 0) * middle.y + (normal?.z ?? 0) * middle.z).toBeGreaterThan(0);
    }
  });

  test('a closed flat wire is drawn with its surface, the whole of it and no more, and its closing segment', () => {
    const triangle = trianglesOf(wireMesh({ points: TRIANGLE, closed: true }));
    expect(triangle).toHaveLength(3 * 12 + 1);
    expect(onGround(triangle).reduce((sum, corners) => sum + areaOf(corners), 0)).toBeCloseTo(2);
    // A ring that turns inwards is filled where it is, not across the corner it turns at.
    const ell = onGround(trianglesOf(wireMesh({ points: ELL, closed: true })));
    expect(ell).toHaveLength(4);
    expect(ell.reduce((sum, corners) => sum + areaOf(corners), 0)).toBeCloseTo(3);
    // Closed but not flat, it is its line alone, the closing segment included.
    const bent = trianglesOf(wireMesh({ points: [...TRIANGLE, at(2, 0.5, 2)], closed: true }));
    expect(bent).toHaveLength(4 * 12);
  });

  test('a wire is an item drawn where its points are, with triangles of its own that are kept while it is unchanged', () => {
    const layout = (elements: Scene.Element3D[]): Scene.SceneDocument => ({
      scenes: [
        {
          id: 's',
          dim: '3d',
          layout: 'l',
          camera: { target: at(0, 0, 0), yaw: 0, pitch: 30, distance: 10, fov: 0.8, projection: 'perspective' },
        },
      ],
      layouts: [{ id: 'l', dim: '3d', elements: Object.fromEntries(elements.map((element) => [element.id, element])) }],
      models: [],
    });
    const wire = wireElement('w', { points: TRIANGLE, closed: true });
    const [item] = renderList(layout([wire])).items;
    expect(item).toMatchObject({ key: 'w', type: 'wire', center: at(0, 0, 0), scale: at(1, 1, 1) });
    expect(wireData(item)).toBe(wireData(renderList(layout([wire])).items[0]));
    expect(wireData(item)?.twoSided).toBe(true);
    // Moved, it is drawn at its centre; hidden, or with no line, it is not drawn at all.
    expect(renderList(layout([{ ...wire, center: at(0, 2, 0) }])).items[0].center).toEqual(at(0, 2, 0));
    expect(renderList(layout([{ ...wire, hidden: true }])).items).toEqual([]);
    expect(renderList(layout([{ id: 'w', kind: 'wire', props: { along: '0,0,0' } }])).items).toEqual([]);
    // A box beside it is no wire.
    const [box] = renderList(layout([{ id: 'b', kind: 'cube', center: at(0, 0, 0) }])).items;
    expect(wireData(box)).toBeUndefined();
  });
});
