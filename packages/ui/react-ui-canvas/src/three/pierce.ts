//
// Copyright 2026 DXOS.org
//

//
// Whether a mesh passes through itself: what moving a solid's corners can leave, which Manifold neither prevents nor
// reports, and which the solid's volume alone does not show (a face pushed through the far side keeps a positive one).
//

import { type MeshData } from './renderer.ts';

type Triple = readonly [number, number, number];

/** What a check of a mesh found; `unchecked` where it gave up, which is no proof the mesh is sound. */
export type PierceCheck = 'clear' | 'pierced' | 'unchecked';

/** How many pairs of triangles a check tests before it gives up, which bounds the time one check takes. */
const MOST_PAIRS = 500_000;

/** How many cells the broad phase cuts an axis into at most, so a mesh of one huge and many tiny triangles stays small. */
const MOST_CELLS = 256;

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
 * are not found. Only triangles whose bounds overlap on every axis are tested, found by a grid of cells over the mesh.
 */
export const checkPierce = ({ positions, indices }: MeshData): PierceCheck => {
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
  // Each axis is cut into cells about as long as a triangle's reach along it, so long thin triangles stacked apart on
  // one axis share no cell and are never paired, as a sweep along their length would pair them.
  const cells = [0, 1, 2].map((axis) => {
    const [low, high] = bounds.reduce(
      ([least, most], triangle) => [Math.min(least, triangle[axis][0]), Math.max(most, triangle[axis][1])],
      [Infinity, -Infinity],
    );
    const extents = bounds.map((triangle) => triangle[axis][1] - triangle[axis][0]).sort((left, right) => left - right);
    const size = Math.max(extents[Math.floor(extents.length / 2)] ?? 0, (high - low) / MOST_CELLS);
    return { low, size, count: size > 0 ? Math.min(MOST_CELLS, Math.floor((high - low) / size) + 1) : 1 };
  });
  const cellOf = (axis: number, value: number): number => {
    const { low, size, count } = cells[axis];
    return size > 0 ? Math.min(count - 1, Math.max(0, Math.floor((value - low) / size))) : 0;
  };
  const grid = new Map<number, number[]>();
  let placed = 0;
  for (let index = 0; index < triangles.length; index++) {
    const [from, to] = [0, 1].map((end) => [0, 1, 2].map((axis) => cellOf(axis, bounds[index][axis][end])));
    for (let column = from[0]; column <= to[0]; column++) {
      for (let row = from[1]; row <= to[1]; row++) {
        for (let layer = from[2]; layer <= to[2]; layer++) {
          if (++placed > MOST_PAIRS) {
            return 'unchecked';
          }
          const key = (column * cells[1].count + row) * cells[2].count + layer;
          const members = grid.get(key);
          members ? members.push(index) : grid.set(key, [index]);
        }
      }
    }
  }
  const seen = new Set<number>();
  let looked = 0;
  for (const members of grid.values()) {
    for (let at = 0; at < members.length; at++) {
      for (let next = at + 1; next < members.length; next++) {
        const [left, right] = [members[at], members[next]];
        const pair = left * triangles.length + right;
        if (seen.has(pair)) {
          continue;
        }
        seen.add(pair);
        // Every pair that shares a cell is charged, so a crowded mesh gives up however many pairs prove to be apart.
        if (++looked > MOST_PAIRS) {
          return 'unchecked';
        }
        if (apart(left, right)) {
          continue;
        }
        if (pierces(triangles[left], triangles[right]) || pierces(triangles[right], triangles[left])) {
          return 'pierced';
        }
      }
    }
  }
  return 'clear';
};
