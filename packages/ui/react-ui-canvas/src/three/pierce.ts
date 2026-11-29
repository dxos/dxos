//
// Copyright 2026 DXOS.org
//

//
// Whether a mesh passes through itself: what moving a solid's corners can leave, which Manifold neither prevents nor
// reports, and which the solid's volume alone does not show (a face pushed through the far side keeps a positive one).
//

import { type MeshData } from './renderer.ts';

type Triple = readonly [number, number, number];

/** More triangles than this are not tested, since every pair is: a mesh that large is taken to be sound. */
const MOST_TRIANGLES = 1000;

/** How far inside a triangle, and along an edge, a crossing must be to count: a touch at a corner or a rim is none. */
const INSIDE = 1e-6;

const minus = (left: Triple, right: Triple): Triple => [left[0] - right[0], left[1] - right[1], left[2] - right[2]];

const cross = (left: Triple, right: Triple): Triple => [
  left[1] * right[2] - left[2] * right[1],
  left[2] * right[0] - left[0] * right[2],
  left[0] * right[1] - left[1] * right[0],
];

const dot = (left: Triple, right: Triple): number => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

/** Whether the segment from `from` to `to` passes through the inside of the triangle `corners` (Möller and Trumbore). */
const segmentPierces = (
  from: Triple,
  to: Triple,
  [first, second, third]: readonly [Triple, Triple, Triple],
): boolean => {
  const along = minus(to, from);
  const sideOne = minus(second, first);
  const sideTwo = minus(third, first);
  const normal = cross(along, sideTwo);
  const facing = dot(sideOne, normal);
  // Scaled by the lengths that make it up, so a segment in the triangle's plane is parallel at any size.
  const scale = Math.sqrt(dot(along, along) * dot(sideOne, sideOne) * dot(sideTwo, sideTwo));
  if (Math.abs(facing) <= INSIDE * scale) {
    return false;
  }
  const offset = minus(from, first);
  const acrossOne = dot(offset, normal) / facing;
  const turned = cross(offset, sideOne);
  const acrossTwo = dot(along, turned) / facing;
  const reach = dot(sideTwo, turned) / facing;
  return (
    acrossOne > INSIDE &&
    acrossTwo > INSIDE &&
    acrossOne + acrossTwo < 1 - INSIDE &&
    reach > INSIDE &&
    reach < 1 - INSIDE
  );
};

/**
 * Whether an edge of one of the mesh's triangles passes through the inside of another. Vertices at one place are one
 * vertex, and an edge is tested against a triangle only where it ends at neither of that triangle's corners, so
 * triangles that meet along an edge or at a corner do not count as crossing there. Triangles that overlap in one plane
 * are not found.
 */
export const selfPierces = ({ positions, indices }: MeshData): boolean => {
  if (indices.length / 3 > MOST_TRIANGLES) {
    return false;
  }
  const places = new Map<string, number>();
  const points: Triple[] = [];
  const placeOf = (vertex: number): number => {
    const point: Triple = [positions[vertex * 3], positions[vertex * 3 + 1], positions[vertex * 3 + 2]];
    const key = point.map((value) => Math.round(value * 1e6)).join();
    const known = places.get(key);
    if (known !== undefined) {
      return known;
    }
    places.set(key, points.length);
    points.push(point);
    return points.length - 1;
  };
  const triangles: Triple[] = [];
  for (let corner = 0; corner + 2 < indices.length; corner += 3) {
    const triangle: Triple = [placeOf(indices[corner]), placeOf(indices[corner + 1]), placeOf(indices[corner + 2])];
    // A triangle with two corners at one place has no inside to pass through.
    new Set(triangle).size === 3 && triangles.push(triangle);
  }
  const bounds = triangles.map((triangle) =>
    [0, 1, 2].map((axis) => {
      const along = triangle.map((vertex) => points[vertex][axis]);
      return [Math.min(...along), Math.max(...along)];
    }),
  );
  const apart = (left: number, right: number): boolean =>
    [0, 1, 2].some(
      (axis) => bounds[left][axis][1] < bounds[right][axis][0] || bounds[right][axis][1] < bounds[left][axis][0],
    );
  /** Whether an edge of `edges` that ends at no corner of `face` passes through it. */
  const pierces = (edges: Triple, face: Triple): boolean => {
    const corners = [points[face[0]], points[face[1]], points[face[2]]] as const;
    return [0, 1, 2].some((index) => {
      const [from, to] = [edges[index], edges[(index + 1) % 3]];
      return !face.includes(from) && !face.includes(to) && segmentPierces(points[from], points[to], corners);
    });
  };
  for (let left = 0; left < triangles.length; left++) {
    for (let right = left + 1; right < triangles.length; right++) {
      if (
        !apart(left, right) &&
        (pierces(triangles[left], triangles[right]) || pierces(triangles[right], triangles[left]))
      ) {
        return true;
      }
    }
  }
  return false;
};
