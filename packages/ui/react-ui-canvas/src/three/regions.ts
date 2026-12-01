//
// Copyright 2026 DXOS.org
//

//
// Regions of a face: a flat face of a solid is one region until lines drawn across it (chords between two points of
// its boundary) split it, and each region can then be pushed or pulled on its own as an extrusion's `profile`.
//

import { type Scene } from '@dxos/scene';

import { type MeshData } from './renderer.ts';

/** A point in a plane's own two axes. */
type Flat = { x: number; y: number };

/** A line across a face, between two points of a region's boundary. */
export type Chord = { from: Scene.Vec3; to: Scene.Vec3 };

/** Two unit axes lying in a plane and its unit normal, with `first × second = normal`. */
export type PlaneBasis = { first: Scene.Vec3; second: Scene.Vec3; normal: Scene.Vec3 };

const ORIGIN: Scene.Vec3 = { x: 0, y: 0, z: 0 };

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

const scaled = (vector: Scene.Vec3, factor: number): Scene.Vec3 => ({
  x: vector.x * factor,
  y: vector.y * factor,
  z: vector.z * factor,
});

/**
 * The axes of the plane whose normal is `normal`: two unit vectors lying in it and the unit normal, right-handed, so a
 * ring that is counter-clockwise in `(first, second)` turns counter-clockwise seen from the normal's tip. Undefined for
 * a normal with no direction.
 */
export const planeBasis = (normal: Scene.Vec3): PlaneBasis | undefined => {
  const size = length(normal);
  if (!Number.isFinite(size) || size === 0) {
    return undefined;
  }
  const unit = scaled(normal, 1 / size);
  // The world axis the normal leans on least, which keeps the cross product well away from zero.
  const [across, up, deep] = [Math.abs(unit.x), Math.abs(unit.y), Math.abs(unit.z)];
  const helper =
    across <= up && across <= deep ? { x: 1, y: 0, z: 0 } : up <= deep ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
  const along = cross(helper, unit);
  const first = scaled(along, 1 / length(along));
  return { first, second: cross(unit, first), normal: unit };
};

/** A point in the plane's two axes, measured from `origin`; its height off the plane is dropped. */
export const toPlane = (basis: PlaneBasis, point: Scene.Vec3, origin: Scene.Vec3 = ORIGIN): Flat => {
  const offset = subtract(point, origin);
  return { x: dot(offset, basis.first), y: dot(offset, basis.second) };
};

/** A flat ring's area by the shoelace sum: positive when it runs counter-clockwise. */
const signedArea = (ring: readonly Flat[]): number =>
  ring.reduce((sum, point, index) => {
    const next = ring[(index + 1) % ring.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;

/**
 * The area of a ring on the plane whose normal is `normal`: positive when it runs counter-clockwise seen from the
 * normal's tip, negative when clockwise, and 0 for a normal with no direction.
 */
export const ringArea = (ring: readonly Scene.Vec3[], normal: Scene.Vec3): number => {
  const basis = planeBasis(normal);
  return basis ? signedArea(ring.map((point) => toPlane(basis, point))) : 0;
};

/** Whether `point` is inside `ring`, by the crossings of a ray from it; a point on the boundary may fall either way. */
const inside = (ring: readonly Flat[], point: Flat): boolean =>
  ring.reduce((within, start, index) => {
    const end = ring[(index + 1) % ring.length];
    const crosses =
      start.y > point.y !== end.y > point.y &&
      point.x < start.x + ((point.y - start.y) / (end.y - start.y)) * (end.x - start.x);
    return crosses ? !within : within;
  }, false);

/** How far `point` is from the segment `start`→`end`. */
const distanceToSegment = (point: Scene.Vec3, start: Scene.Vec3, end: Scene.Vec3): number => {
  const along = subtract(end, start);
  const span = dot(along, along);
  const share = span === 0 ? 0 : Math.min(1, Math.max(0, dot(subtract(point, start), along) / span));
  return length(
    subtract(point, { x: start.x + along.x * share, y: start.y + along.y * share, z: start.z + along.z * share }),
  );
};

/** How nearly a triangle must face along a plane's normal to lie on it: within about 2.5 degrees. */
const FACING = 0.999;

/**
 * A triangle's outward unit normal, by Babylon's winding (clockwise seen from outside), or undefined for a sliver: one
 * whose least height is under `tolerance`. A boolean leaves such triangles along the seam where two solids are joined,
 * as wide as the two were out of line; they bound no face, and counted as one they break the faces beside them.
 */
export const triangleNormal = (
  [first, second, third]: readonly Scene.Vec3[],
  tolerance: number,
): Scene.Vec3 | undefined => {
  const outward = cross(subtract(third, first), subtract(second, first));
  const doubled = length(outward);
  const longest = Math.max(
    length(subtract(second, first)),
    length(subtract(third, second)),
    length(subtract(first, third)),
  );
  return longest > 0 && doubled / longest >= tolerance
    ? { x: outward.x / doubled, y: outward.y / doubled, z: outward.z / doubled }
    : undefined;
};

/** The ring without the vertices that lie on a straight run between their neighbours, so a box's face has 4 corners. */
const withoutStraights = (ring: readonly Scene.Vec3[], tolerance: number): Scene.Vec3[] => {
  const kept: Scene.Vec3[] = [];
  ring.forEach((point, index) => {
    const before = kept[kept.length - 1] ?? ring[ring.length - 1];
    const after = ring[(index + 1) % ring.length];
    // Neighbours that coincide make a spike, which is a corner rather than a straight run.
    const straight =
      length(subtract(after, before)) > tolerance && distanceToSegment(point, before, after) <= tolerance;
    if (!straight) {
      kept.push(point);
    }
  });
  return kept;
};

/**
 * Every loop bounding the flat faces of `mesh` that face along `normal` and lie on the plane through `at`, each with
 * its corners in order: counter-clockwise seen from the normal's tip round a face, clockwise round a hole in one. The
 * faces are the mesh's triangles on that plane that face that way; their vertices are welded by position (a mesh may
 * repeat a corner once per triangle), the edges only one of them uses are chained into loops, and vertices on a
 * straight run are dropped, so a box's face gives one loop of 4 corners. A sliver is no part of a face, nor is a
 * triangle that only lies near the plane while facing another way, as the lip a join leaves does.
 */
export const faceLoops = (mesh: MeshData, normal: Scene.Vec3, at: Scene.Vec3, tolerance = 1e-4): Scene.Vec3[][] => {
  const basis = planeBasis(normal);
  if (!basis) {
    return [];
  }
  const level = dot(basis.normal, at);
  const corner = (index: number): Scene.Vec3 => ({
    x: mesh.positions[index * 3],
    y: mesh.positions[index * 3 + 1],
    z: mesh.positions[index * 3 + 2],
  });
  const welded: Scene.Vec3[] = [];
  const weld = (point: Scene.Vec3): number => {
    const found = welded.findIndex((other) => length(subtract(other, point)) <= tolerance);
    if (found !== -1) {
      return found;
    }
    welded.push(point);
    return welded.length - 1;
  };

  // Each edge of the face's triangles, in the direction its first triangle runs it, with how many triangles use it.
  const edges = new Map<string, { from: number; to: number; uses: number }>();
  for (let offset = 0; offset + 2 < mesh.indices.length; offset += 3) {
    const points = [0, 1, 2].map((step) => corner(mesh.indices[offset + step]));
    if (points.some((point) => Math.abs(dot(basis.normal, point) - level) > tolerance)) {
      continue;
    }
    const outward = triangleNormal(points, tolerance);
    if (!outward || dot(outward, basis.normal) < FACING) {
      continue;
    }
    const [first, second, third] = points.map(weld);
    if (first === second || second === third || third === first) {
      continue;
    }
    // The triangle's corners counter-clockwise seen from the normal's tip, so a face's loop runs that way too.
    for (const [from, to] of [
      [first, third],
      [third, second],
      [second, first],
    ]) {
      if (from === to) {
        continue;
      }
      const key = from < to ? `${from}:${to}` : `${to}:${from}`;
      const edge = edges.get(key);
      if (edge) {
        edge.uses++;
      } else {
        edges.set(key, { from, to, uses: 1 });
      }
    }
  }

  const outgoing = new Map<number, number[]>();
  for (const edge of edges.values()) {
    if (edge.uses === 1) {
      outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge.to]);
    }
  }
  const loops: Scene.Vec3[][] = [];
  for (const start of outgoing.keys()) {
    for (let next = outgoing.get(start)?.pop(); next !== undefined; next = outgoing.get(start)?.pop()) {
      const loop = [start];
      let current: number | undefined = next;
      while (current !== undefined && current !== start) {
        loop.push(current);
        current = outgoing.get(current)?.pop();
      }
      // A chain that runs out before it closes bounds nothing.
      const ring =
        current === start
          ? withoutStraights(
              loop.map((index) => welded[index]),
              tolerance,
            )
          : [];
      if (ring.length >= 3) {
        loops.push(ring);
      }
    }
  }
  return loops;
};

/**
 * The outer boundary of the flat face of `mesh` that faces along `normal` and lies on the plane through `at`: its
 * corners in order, counter-clockwise seen from the normal's tip. Where the plane holds several faces (two posts of
 * one height) the one containing `at` is returned, the largest by area if several do.
 *
 * Holes are out of scope: a face with a hole returns its outer loop alone, as if the hole were filled.
 *
 * Undefined when no triangle matches, or `at` lies in none of the loops.
 */
export const faceOutline = (
  mesh: MeshData,
  normal: Scene.Vec3,
  at: Scene.Vec3,
  tolerance = 1e-4,
): Scene.Vec3[] | undefined => {
  const basis = planeBasis(normal);
  if (!basis) {
    return undefined;
  }
  const here = toPlane(basis, at);
  let best: { ring: Scene.Vec3[]; area: number } | undefined;
  for (const ring of faceLoops(mesh, normal, at, tolerance)) {
    const flat = ring.map((point) => toPlane(basis, point));
    const area = signedArea(flat);
    // A point on the boundary (the middle of an edge a line starts from) picks the face as one inside it does.
    const holds =
      inside(flat, here) ||
      ring.some((point, index) => distanceToSegment(at, point, ring[(index + 1) % ring.length]) <= tolerance);
    // A loop that runs clockwise is a hole's, which bounds no face.
    if (area > 0 && holds && (!best || area > best.area)) {
      best = { ring, area };
    }
  }
  return best?.ring;
};

/** Where `point` meets `ring`: on a vertex, or on the edge that leaves the vertex at `index`. */
const locate = (
  ring: readonly Scene.Vec3[],
  point: Scene.Vec3,
  tolerance: number,
): { index: number; vertex: boolean } | undefined => {
  const vertex = ring.findIndex((other) => length(subtract(other, point)) <= tolerance);
  if (vertex !== -1) {
    return { index: vertex, vertex: true };
  }
  const edge = ring.findIndex(
    (start, index) => distanceToSegment(point, start, ring[(index + 1) % ring.length]) <= tolerance,
  );
  return edge === -1 ? undefined : { index: edge, vertex: false };
};

/**
 * Splits a ring by the chord `from`→`to`, both of which lie on its boundary (on a vertex or an edge, within the
 * tolerance): the two points become vertices, and the result is the ring on either side of the chord, each in the
 * ring's own direction (`from`…`to`, then `to`…`from`). The chord is taken to run inside the ring, which it does for
 * every chord of a convex one.
 *
 * Undefined when a point is off the boundary, the two coincide, or both lie on one edge (a side would bound nothing).
 */
export const splitOutline = (
  outline: readonly Scene.Vec3[],
  from: Scene.Vec3,
  to: Scene.Vec3,
  tolerance = 1e-4,
): [Scene.Vec3[], Scene.Vec3[]] | undefined => {
  if (length(subtract(to, from)) <= tolerance) {
    return undefined;
  }
  const start = locate(outline, from, tolerance);
  const end = locate(outline, to, tolerance);
  if (!start || !end || (!start.vertex && !end.vertex && start.index === end.index)) {
    return undefined;
  }
  const points: Scene.Vec3[] = [];
  let first = -1;
  let second = -1;
  outline.forEach((point, index) => {
    if (start.index === index && start.vertex) {
      first = points.length;
    }
    if (end.index === index && end.vertex) {
      second = points.length;
    }
    points.push(point);
    if (start.index === index && !start.vertex) {
      first = points.length;
      points.push(from);
    }
    if (end.index === index && !end.vertex) {
      second = points.length;
      points.push(to);
    }
  });
  const walk = (begin: number, finish: number): Scene.Vec3[] => {
    const ring = [points[begin]];
    for (let index = begin; index !== finish;) {
      index = (index + 1) % points.length;
      ring.push(points[index]);
    }
    return ring;
  };
  const near = walk(first, second);
  const far = walk(second, first);
  return near.length >= 3 && far.length >= 3 ? [near, far] : undefined;
};

/**
 * The regions a face's outline is cut into by `chords`, applied in order: each splits the one region whose boundary
 * holds both its ends, and a chord that fits no region is skipped. With no chord that fits, the outline is the one
 * region.
 */
export const faceRegions = (
  outline: readonly Scene.Vec3[],
  chords: readonly Chord[],
  tolerance = 1e-4,
): Scene.Vec3[][] =>
  chords.reduce<Scene.Vec3[][]>(
    (regions, chord) => {
      for (const [index, region] of regions.entries()) {
        const split = splitOutline(region, chord.from, chord.to, tolerance);
        if (split) {
          return [...regions.slice(0, index), ...split, ...regions.slice(index + 1)];
        }
      }
      return regions;
    },
    [[...outline]],
  );

/**
 * The index of the region that contains `point`, each region a ring on the plane whose normal is `normal`; -1 when
 * none does. The point is tested where it falls on that plane, so one a little off it still picks a region.
 */
export const regionAt = (
  regions: readonly (readonly Scene.Vec3[])[],
  point: Scene.Vec3,
  normal: Scene.Vec3,
): number => {
  const basis = planeBasis(normal);
  if (!basis) {
    return -1;
  }
  const here = toPlane(basis, point);
  return regions.findIndex((region) =>
    inside(
      region.map((corner) => toPlane(basis, corner)),
      here,
    ),
  );
};

/** Twice the signed area of the triangle `first`, `second`, `third`: positive when they turn counter-clockwise. */
const turn = (first: Flat, second: Flat, third: Flat): number =>
  (second.x - first.x) * (third.y - first.y) - (second.y - first.y) * (third.x - first.x);

/**
 * A ring's triangles, as indices into it in threes, by clipping its ears, so a ring that turns inwards (an L) is
 * filled as one that does not is. Empty for fewer than three points or a normal with no direction.
 */
export const triangulate = (ring: readonly Scene.Vec3[], normal: Scene.Vec3): number[] => {
  const basis = planeBasis(normal);
  if (!basis || ring.length < 3) {
    return [];
  }
  const flat = ring.map((point) => toPlane(basis, point));
  const left = ring.map((_, index) => index);
  if (signedArea(flat) < 0) {
    left.reverse();
  }
  const triangles: number[] = [];
  // Each pass clips one ear, so a ring that has none (it crosses itself) stops rather than spin.
  for (let passes = ring.length; left.length > 3 && passes > 0; passes--) {
    const ear = left.findIndex((corner, at) => {
      const before = left[(at + left.length - 1) % left.length];
      const after = left[(at + 1) % left.length];
      const [first, second, third] = [flat[before], flat[corner], flat[after]];
      return (
        turn(first, second, third) > 0 &&
        !left.some(
          (other) =>
            other !== before &&
            other !== corner &&
            other !== after &&
            turn(first, second, flat[other]) >= 0 &&
            turn(second, third, flat[other]) >= 0 &&
            turn(third, first, flat[other]) >= 0,
        )
      );
    });
    if (ear === -1) {
      break;
    }
    triangles.push(left[(ear + left.length - 1) % left.length], left[ear], left[(ear + 1) % left.length]);
    left.splice(ear, 1);
  }
  return left.length === 3 ? [...triangles, ...left] : triangles;
};

/** The middle of a flat ring: the centre of its area, on its plane. */
export const ringCenter = (ring: readonly Scene.Vec3[], normal: Scene.Vec3): Scene.Vec3 | undefined => {
  const basis = planeBasis(normal);
  const [origin] = ring;
  if (!basis || !origin) {
    return undefined;
  }
  const flat = ring.map((point) => toPlane(basis, point, origin));
  const area = signedArea(flat);
  if (Math.abs(area) < 1e-12) {
    return undefined;
  }
  const sum = flat.reduce(
    (total, point, index) => {
      const next = flat[(index + 1) % flat.length];
      const weight = point.x * next.y - next.x * point.y;
      return { x: total.x + (point.x + next.x) * weight, y: total.y + (point.y + next.y) * weight };
    },
    { x: 0, y: 0 },
  );
  const [across, up] = [sum.x / (6 * area), sum.y / (6 * area)];
  return {
    x: origin.x + basis.first.x * across + basis.second.x * up,
    y: origin.y + basis.first.y * across + basis.second.y * up,
    z: origin.z + basis.first.z * across + basis.second.z * up,
  };
};

/** The points of a ring a line's end is held on: its corners and the middles of its edges. */
export const ringStops = (ring: readonly Scene.Vec3[]): Scene.Vec3[] =>
  ring.flatMap((point, index) => {
    const next = ring[(index + 1) % ring.length];
    return [point, { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2, z: (point.z + next.z) / 2 }];
  });

/**
 * The point of a ring's boundary nearest `point`, with the corner its edge leaves and how far along that edge it is.
 * With a `step` it is the nearest whole number of steps along the edge from that corner, or the edge's far end.
 */
export const nearestOnRing = (
  ring: readonly Scene.Vec3[],
  point: Scene.Vec3,
  step = 0,
): { point: Scene.Vec3; edge: number; distance: number } | undefined => {
  let best: { point: Scene.Vec3; edge: number; distance: number } | undefined;
  ring.forEach((start, edge) => {
    const along = subtract(ring[(edge + 1) % ring.length], start);
    const span = length(along);
    if (span === 0) {
      return;
    }
    const free = Math.min(span, Math.max(0, dot(subtract(point, start), along) / span));
    const held = step > 0 ? Math.min(span, Math.round(free / step) * step) : free;
    const share = held / span;
    const on = { x: start.x + along.x * share, y: start.y + along.y * share, z: start.z + along.z * share };
    const distance = length(subtract(point, on));
    if (!best || distance < best.distance) {
      best = { point: on, edge, distance };
    }
  });
  return best;
};

/** Whether two rings are the same points in the same order, from any start; neither or one alone is not. */
export const sameRing = (
  first: readonly Scene.Vec3[] | undefined,
  second: readonly Scene.Vec3[] | undefined,
  tolerance = 1e-6,
): boolean => {
  if (!first || !second || first.length !== second.length) {
    return first === second;
  }
  const close = (left: Scene.Vec3, right: Scene.Vec3) => length(subtract(left, right)) <= tolerance;
  return first.some(
    (_, offset) =>
      close(first[offset], second[0]) &&
      second.every((point, index) => close(first[(offset + index) % first.length], point)),
  );
};
