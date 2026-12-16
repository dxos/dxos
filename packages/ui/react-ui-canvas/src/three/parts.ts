//
// Copyright 2026 DXOS.org
//

//
// The parts of a solid a selection can hold: its flat faces, the edges two of them meet at and the points those edges
// end at. None is stored; all are read from the triangles the solid is drawn with, so a face a cut left has edges and
// corners as a box's side has.
//

import { type Scene } from '@dxos/scene';

import { faceLoops, ringArea, triangleNormal } from './regions.ts';
import { type MeshData } from './renderer.ts';

/**
 * A mesh's flat faces, the edges where two of them meet and the points those edges end at, in the mesh's coordinates.
 * `plane` and `planes` number the planes the faces lie on, and `edges` indexes the edges that end at a point, so what
 * faces the camera is settled once per plane.
 */
export type MeshParts = {
  /** Each flat face's outline, counter-clockwise seen from outside, and its outward unit normal. */
  faces: { ring: Scene.Vec3[]; normal: Scene.Vec3; plane: number }[];
  edges: { ends: [Scene.Vec3, Scene.Vec3]; planes: number[] }[];
  points: { at: Scene.Vec3; edges: number[] }[];
};

/** How nearly two triangles' normals agree for them to lie on one face: within about a quarter of a degree. */
const COPLANAR = 1 - 1e-5;

/** Two faces that turn less than this (20 degrees) run smoothly into each other, as a cylinder's facets do. */
const CREASE = Math.cos((20 * Math.PI) / 180);

const subtract = (left: Scene.Vec3, right: Scene.Vec3): Scene.Vec3 => ({
  x: left.x - right.x,
  y: left.y - right.y,
  z: left.z - right.z,
});

const dot = (left: Scene.Vec3, right: Scene.Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;

const cross = (left: Scene.Vec3, right: Scene.Vec3): Scene.Vec3 => ({
  x: left.y * right.z - left.z * right.y,
  y: left.z * right.x - left.x * right.z,
  z: left.x * right.y - left.y * right.x,
});

const length = (vector: Scene.Vec3): number => Math.hypot(vector.x, vector.y, vector.z);

/**
 * The flat faces of `mesh`, with the edges and points they give. A face is flat unless it turns gently (by less than
 * a crease of 20 degrees) into two neighbours or more: the facets of a sphere, or of a cylinder's side, run on into
 * the next on either hand and are no faces, so a sphere gives nothing and a cylinder its two ends alone. A face that
 * a moved corner folded turns gently into its other half alone, so both halves are faces and the fold an edge. An
 * edge is where two flat faces meet, so a cylinder's rim is none; a point is where an edge ends. A sliver along a
 * seam is no triangle of any face, so it neither is one nor makes the faces beside it part of a curve.
 */
export const meshParts = (mesh: MeshData, tolerance = 1e-4): MeshParts => {
  const keyOf = ({ x, y, z }: Scene.Vec3): string =>
    `${Math.round(x / tolerance)},${Math.round(y / tolerance)},${Math.round(z / tolerance)}`;
  const corner = (index: number): Scene.Vec3 => ({
    x: mesh.positions[index * 3],
    y: mesh.positions[index * 3 + 1],
    z: mesh.positions[index * 3 + 2],
  });

  // A mesh may repeat a corner once per triangle, so triangles are joined by where their corners are.
  const welded = new Map<string, number>();
  const weld = (point: Scene.Vec3): number => {
    const key = keyOf(point);
    const found = welded.get(key);
    if (found !== undefined) {
      return found;
    }
    welded.set(key, welded.size);
    return welded.size - 1;
  };

  const triangles: { normal: Scene.Vec3; at: Scene.Vec3; points: Scene.Vec3[]; offset: number }[] = [];
  const sides = new Map<string, number[]>();
  for (let offset = 0; offset + 2 < mesh.indices.length; offset += 3) {
    const points = [0, 1, 2].map((step) => corner(mesh.indices[offset + step]));
    const normal = triangleNormal(points, tolerance);
    const ids = points.map(weld);
    if (!normal || new Set(ids).size < 3) {
      continue;
    }
    const index = triangles.length;
    triangles.push({ normal, at: points[0], points, offset });
    ids.forEach((from, step) => {
      const to = ids[(step + 1) % 3];
      if (from !== to) {
        const key = from < to ? `${from}:${to}` : `${to}:${from}`;
        sides.set(key, [...(sides.get(key) ?? []), index]);
      }
    });
  }

  // Triangles that share a side and a plane are one face; one that runs smoothly into a neighbour is part of a curve.
  const parent = triangles.map((_, index) => index);
  const root = (index: number): number => {
    let top = index;
    while (parent[top] !== top) {
      top = parent[top];
    }
    parent[index] = top;
    return top;
  };
  // Normals alone pass a fold too shallow to see, whose far corner is still off the plane by more than the tolerance.
  const onPlaneOf = (plane: { normal: Scene.Vec3; at: Scene.Vec3 }, points: readonly Scene.Vec3[]): boolean =>
    points.every((point) => Math.abs(dot(plane.normal, subtract(point, plane.at))) <= tolerance);
  const gentle: [number, number][] = [];
  for (const sharing of sides.values()) {
    sharing.forEach((first, at) => {
      for (const second of sharing.slice(at + 1)) {
        const agreement = dot(triangles[first].normal, triangles[second].normal);
        if (
          agreement >= COPLANAR &&
          onPlaneOf(triangles[first], triangles[second].points) &&
          onPlaneOf(triangles[second], triangles[first].points)
        ) {
          parent[root(first)] = root(second);
        } else if (agreement > CREASE) {
          gentle.push([first, second]);
        }
      }
    });
  }
  // A facet of a curve turns gently into the next on two sides or more; a face folded once does so on one, and is flat.
  const turns = new Map<number, Set<number>>();
  for (const [first, second] of gentle) {
    const [left, right] = [root(first), root(second)];
    turns.set(left, (turns.get(left) ?? new Set()).add(right));
    turns.set(right, (turns.get(right) ?? new Set()).add(left));
  }
  const smooth = new Set([...turns].flatMap(([face, others]) => (others.size >= 2 ? [face] : [])));

  // Each plane a flat face lies on, once: two posts of one height share theirs. Each must lie on the other's plane, as
  // a sliver's tip lies within reach of a broad face's plane however far the broad face is off the sliver's.
  const planes: { normal: Scene.Vec3; at: Scene.Vec3; points: Scene.Vec3[] }[] = [];
  const planeOf = new Map<number, number>();
  triangles.forEach((triangle, index) => {
    if (root(index) !== index || smooth.has(index)) {
      return;
    }
    const known = planes.findIndex(
      (plane) =>
        dot(plane.normal, triangle.normal) >= COPLANAR &&
        onPlaneOf(plane, triangle.points) &&
        onPlaneOf(triangle, plane.points),
    );
    planeOf.set(index, known >= 0 ? known : planes.push(triangle) - 1);
  });
  // A plane's loops are read without the faces of another, which may lie within reach of it all the same.
  const elsewhere = planes.map(
    (_, plane) =>
      new Set(
        triangles.flatMap(({ offset }, index) => {
          const assigned = planeOf.get(root(index));
          return assigned !== undefined && assigned !== plane ? [offset] : [];
        }),
      ),
  );

  const faces: MeshParts['faces'] = [];
  const corners = new Map<string, Scene.Vec3>();
  const segments: { from: Scene.Vec3; to: Scene.Vec3; plane: number }[] = [];
  planes.forEach(({ normal, at }, plane) => {
    const own = {
      positions: mesh.positions,
      indices: mesh.indices.filter((_, corner) => !elsewhere[plane].has(corner - (corner % 3))),
    };
    for (const ring of faceLoops(own, normal, at, tolerance)) {
      // A loop that runs clockwise is a hole's: it bounds no face, but its sides are edges all the same.
      if (ringArea(ring, normal) > 0) {
        faces.push({ ring, normal, plane });
      }
      ring.forEach((from, index) => {
        corners.set(keyOf(from), from);
        segments.push({ from, to: ring[(index + 1) % ring.length], plane });
      });
    }
  });

  // A face's side may run past a corner of its neighbour, which ends an edge there: each side is cut at every corner on it.
  const found = new Map<string, { ends: [Scene.Vec3, Scene.Vec3]; planes: Set<number> }>();
  for (const { from, to, plane } of segments) {
    const along = subtract(to, from);
    const span = length(along);
    if (!(span > tolerance)) {
      continue;
    }
    const stops = [...corners.values()]
      .map((point) => ({ point, share: dot(subtract(point, from), along) / (span * span) }))
      .filter(({ point, share }) => {
        const on = { x: from.x + along.x * share, y: from.y + along.y * share, z: from.z + along.z * share };
        return share * span > tolerance && (1 - share) * span > tolerance && length(subtract(point, on)) <= tolerance;
      })
      .sort((left, right) => left.share - right.share)
      .map(({ point }) => point);
    const run = [from, ...stops, to];
    run.slice(1).forEach((end, index) => {
      const start = run[index];
      const [first, second] = [keyOf(start), keyOf(end)];
      const key = first < second ? `${first}|${second}` : `${second}|${first}`;
      const edge = found.get(key) ?? { ends: [start, end], planes: new Set<number>() };
      edge.planes.add(plane);
      found.set(key, edge);
    });
  }

  const edges: MeshParts['edges'] = [...found.values()]
    .filter((edge) => edge.planes.size >= 2)
    .map((edge) => ({ ends: edge.ends, planes: [...edge.planes] }));
  const ended = new Map<string, { at: Scene.Vec3; edges: number[] }>();
  edges.forEach(({ ends }, index) => {
    for (const at of ends) {
      const point = ended.get(keyOf(at)) ?? { at, edges: [] };
      point.edges.push(index);
      ended.set(keyOf(at), point);
    }
  });
  return { faces, edges, points: [...ended.values()] };
};
