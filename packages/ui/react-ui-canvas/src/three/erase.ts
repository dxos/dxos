//
// Copyright 2026 DXOS.org
//

//
// Erased faces: a solid keeps every face it is built with, and an `erase` operation names one that is no longer drawn,
// so the solid shows open there while what is built over it, and what reads its triangles, still has a closed solid.
//

import type { ManifoldToplevel } from 'manifold-3d';

import { type Scene } from '@dxos/scene';

import { type PlaneBasis, planeBasis, toPlane } from './regions.ts';
import { type MeshData } from './renderer.ts';

/**
 * A face that is not drawn: its outward normal, and the ring that bounds it where it is not a whole side, or a point on
 * the plane a whole side stood on when it was erased, so a later operation that moves it does not hand the erasure on.
 * A whole side's `footprint` is the outline it had then, so another face that later reaches its plane is not erased.
 */
export type Erasure = {
  face: Scene.Vec3;
  profile?: readonly Scene.Vec3[];
  at?: Scene.Vec3;
  footprint?: readonly (readonly Scene.Vec3[])[];
};

/** How a solid stands as an operand: resized, turned (degrees, about x, then y, then z) and moved, as Manifold does it. */
export type Placement = { scale?: Scene.Vec3; rotation?: Scene.Vec3; center?: Scene.Vec3 };

/** How near a triangle's corners are to a face's plane to lie on it, as a share of the mesh's size (of 1 at the least). */
const ON_PLANE = 1e-4;

/** How near one a triangle's normal and a face's are, as their dot product, to face the same way. */
const ALIGNED = 1 - 1e-6;

const dot = (left: Scene.Vec3, right: Scene.Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;

/** `vector` turned by `rotation`'s degrees about x, then y, then z. */
const turned = (vector: Scene.Vec3, rotation: Scene.Vec3): Scene.Vec3 => {
  const [sinX, cosX] = [Math.sin((rotation.x * Math.PI) / 180), Math.cos((rotation.x * Math.PI) / 180)];
  const [sinY, cosY] = [Math.sin((rotation.y * Math.PI) / 180), Math.cos((rotation.y * Math.PI) / 180)];
  const [sinZ, cosZ] = [Math.sin((rotation.z * Math.PI) / 180), Math.cos((rotation.z * Math.PI) / 180)];
  const aboutX = { x: vector.x, y: vector.y * cosX - vector.z * sinX, z: vector.y * sinX + vector.z * cosX };
  const aboutY = { x: aboutX.x * cosY + aboutX.z * sinY, y: aboutX.y, z: -aboutX.x * sinY + aboutX.z * cosY };
  return { x: aboutY.x * cosZ - aboutY.y * sinZ, y: aboutY.x * sinZ + aboutY.y * cosZ, z: aboutY.z };
};

/**
 * An erased face of a solid as it is once the solid stands where `placement` puts it, which is how a solid built over
 * it sees it. A normal is resized by the inverse of the size, so it stays square to a face stretched along one axis.
 */
export const placedErasure = (
  { face, profile, at, footprint }: Erasure,
  { scale, rotation, center }: Placement,
): Erasure => {
  const sized = (point: Scene.Vec3): Scene.Vec3 =>
    scale ? { x: point.x * scale.x, y: point.y * scale.y, z: point.z * scale.z } : point;
  const place = (point: Scene.Vec3): Scene.Vec3 => {
    const spun = rotation ? turned(sized(point), rotation) : sized(point);
    return center ? { x: spun.x + center.x, y: spun.y + center.y, z: spun.z + center.z } : spun;
  };
  const squared = scale ? { x: face.x / (scale.x || 1), y: face.y / (scale.y || 1), z: face.z / (scale.z || 1) } : face;
  const length = Math.hypot(squared.x, squared.y, squared.z) || 1;
  const unit = { x: squared.x / length, y: squared.y / length, z: squared.z / length };
  return {
    face: rotation ? turned(unit, rotation) : unit,
    ...(profile ? { profile: profile.map(place) } : {}),
    ...(at ? { at: place(at) } : {}),
    ...(footprint ? { footprint: footprint.map((ring) => ring.map(place)) } : {}),
  };
};

/** A triangle's corners in the mesh's (Babylon's) order, which runs clockwise seen from outside. */
type Triangle = readonly [Scene.Vec3, Scene.Vec3, Scene.Vec3];

/** Whether `point` is inside the rings `footprint` on the plane `basis`, by the even-odd rule, so a hole is outside. */
const inFootprint = (basis: PlaneBasis, footprint: readonly (readonly Scene.Vec3[])[], point: Scene.Vec3): boolean => {
  const flat = toPlane(basis, point);
  return footprint
    .map((ring) => ring.map((corner) => toPlane(basis, corner)))
    .reduce(
      (inside, ring) =>
        ring.reduce((crossed, from, index) => {
          const to = ring[(index + 1) % ring.length];
          const straddles = from.y > flat.y !== to.y > flat.y;
          return straddles && flat.x < from.x + ((flat.y - from.y) * (to.x - from.x)) / (to.y - from.y)
            ? !crossed
            : crossed;
        }, inside),
      false,
    );
};

/**
 * The triangles to draw of a solid's `mesh` with `erasures` not drawn, or undefined when they name nothing the mesh
 * has: a face a later operation moved is drawn again. An erased whole side is the triangles that face along its normal
 * on the plane it stood on, which are left out. Erased regions are cut out of the flat faces on their rings' plane,
 * all the rings that cut the same triangles at once, since a mesh's triangles do not follow a line scored across a face: those faces'
 * triangles are left out and what is left of the faces outside the rings is drawn as new triangles. Every vertex of
 * `mesh` is kept, in its place, so the bounds drawn are the closed solid's.
 */
export const drawnTriangles = (
  wasm: ManifoldToplevel,
  mesh: MeshData,
  erasures: readonly Erasure[],
): { positions: Float32Array; indices: Uint32Array } | undefined => {
  if (erasures.length === 0) {
    return undefined;
  }
  const { positions, indices } = mesh;
  const points = Array.from({ length: positions.length / 3 }, (_, index) => ({
    x: positions[index * 3],
    y: positions[index * 3 + 1],
    z: positions[index * 3 + 2],
  }));
  const spans = (['x', 'y', 'z'] as const).map((axis) => {
    const along = points.map((point) => point[axis]);
    return along.length > 0 ? Math.max(...along) - Math.min(...along) : 0;
  });
  const reach = ON_PLANE * Math.max(1, ...spans);
  const triangles = Array.from({ length: Math.floor(indices.length / 3) }, (_, index): Triangle => [
    points[indices[index * 3]],
    points[indices[index * 3 + 1]],
    points[indices[index * 3 + 2]],
  ]);
  /** The triangles, not yet left out, that face along `normal` with every corner at `level` along it. */
  const facing = (normal: Scene.Vec3, level: number, gone: ReadonlySet<number>): number[] =>
    triangles.flatMap(([first, second, third], index) => {
      const [sideOne, sideTwo] = [
        { x: second.x - first.x, y: second.y - first.y, z: second.z - first.z },
        { x: third.x - first.x, y: third.y - first.y, z: third.z - first.z },
      ];
      // The outward normal is the right-hand one reversed, the order being clockwise from outside.
      const out = {
        x: sideTwo.y * sideOne.z - sideTwo.z * sideOne.y,
        y: sideTwo.z * sideOne.x - sideTwo.x * sideOne.z,
        z: sideTwo.x * sideOne.y - sideTwo.y * sideOne.x,
      };
      const size = Math.hypot(out.x, out.y, out.z);
      const lies =
        !gone.has(index) &&
        size > 0 &&
        dot(out, normal) / size >= ALIGNED &&
        [first, second, third].every((point) => Math.abs(dot(normal, point) - level) <= reach);
      return lies ? [index] : [];
    });

  const keyOf = (point: Scene.Vec3): string =>
    `${Math.round(point.x / reach)},${Math.round(point.y / reach)},${Math.round(point.z / reach)}`;
  /** The triangles of `candidates` joined to one of `seeds` across sides they share, the seeds included. */
  const joined = (candidates: readonly number[], seeds: readonly number[]): number[] => {
    const bySide = new Map<string, number[]>();
    for (const index of candidates) {
      const keys = triangles[index].map(keyOf);
      keys.forEach((from, step) => {
        const to = keys[(step + 1) % 3];
        const side = from < to ? `${from}|${to}` : `${to}|${from}`;
        bySide.set(side, [...(bySide.get(side) ?? []), index]);
      });
    }
    const reached = new Set(seeds);
    const queue = [...seeds];
    for (let index = queue.shift(); index !== undefined; index = queue.shift()) {
      const keys = triangles[index].map(keyOf);
      for (const [step, from] of keys.entries()) {
        const to = keys[(step + 1) % 3];
        for (const other of bySide.get(from < to ? `${from}|${to}` : `${to}|${from}`) ?? []) {
          if (!reached.has(other)) {
            reached.add(other);
            queue.push(other);
          }
        }
      }
    }
    return [...reached];
  };

  const gone = new Set<number>();
  const added: Triangle[] = [];
  // Whole sides first, so a region erased from a side that is gone draws no remainder of it.
  for (const { face, profile, at, footprint } of erasures) {
    const basis = planeBasis(face);
    if (!basis || (profile && profile.length >= 3)) {
      continue;
    }
    // Without the plane it stood on, a whole side is the mesh's furthest reach along the normal.
    const level = at ? dot(basis.normal, at) : Math.max(...points.map((point) => dot(basis.normal, point)));
    const onPlane = facing(basis.normal, level, gone);
    // The side is the faces on its plane that overlap its outline, however a later operation reshaped them there.
    // An outline that could not be found is no outline, so the side is then matched by its plane alone.
    const side =
      footprint && footprint.length > 0
        ? joined(
            onPlane,
            onPlane.filter((index) => {
              const [first, second, third] = triangles[index];
              const middle = {
                x: (first.x + second.x + third.x) / 3,
                y: (first.y + second.y + third.y) / 3,
                z: (first.z + second.z + third.z) / 3,
              };
              return inFootprint(basis, footprint, middle);
            }),
          )
        : onPlane;
    side.forEach((index) => gone.add(index));
  }

  // The regions erased from the same triangles are cut out together, since the first cut leaves those triangles gone.
  const planes: { basis: PlaneBasis; origin: Scene.Vec3; rings: (readonly Scene.Vec3[])[]; support: Set<number> }[] =
    [];
  for (const { face, profile } of erasures) {
    const basis = planeBasis(face);
    if (!basis || !profile || profile.length < 3) {
      continue;
    }
    const [origin] = profile;
    // A ring passes the plane of a fold too shallow to see, so rings are grouped by the triangles they would cut.
    const support = facing(basis.normal, dot(basis.normal, origin), gone);
    if (support.length === 0) {
      continue;
    }
    const [known, ...others] = planes.filter((plane) => support.some((index) => plane.support.has(index)));
    if (!known) {
      planes.push({ basis, origin, rings: [profile], support: new Set(support) });
      continue;
    }
    for (const other of others) {
      known.rings.push(...other.rings);
      other.support.forEach((index) => known.support.add(index));
      planes.splice(planes.indexOf(other), 1);
    }
    known.rings.push(profile);
    support.forEach((index) => known.support.add(index));
  }
  for (const { basis, origin, rings, support } of planes) {
    const onFace = [...support].filter((index) => !gone.has(index));
    if (onFace.length === 0) {
      continue;
    }
    const flat = (point: Scene.Vec3): [number, number] => {
      const { x, y } = toPlane(basis, point, origin);
      return [x, y];
    };
    /** A contour running counter-clockwise, which is the way Manifold fills one. */
    const filled = (contour: [number, number][]): [number, number][] => {
      const doubled = contour.reduce((sum, [x, y], index) => {
        const [nextX, nextY] = contour[(index + 1) % contour.length];
        return sum + x * nextY - nextX * y;
      }, 0);
      return doubled < 0 ? [...contour].reverse() : contour;
    };
    const sections: { delete: () => void }[] = [];
    try {
      const faces = new wasm.CrossSection(
        onFace.map((index) => filled(triangles[index].map(flat))),
        'Positive',
      );
      sections.push(faces);
      const hole = new wasm.CrossSection(
        rings.map((ring) => filled(ring.map(flat))),
        'Positive',
      );
      sections.push(hole);
      const within = faces.intersect(hole);
      sections.push(within);
      // A ring that lies on none of these faces, after an operation changed them, erases nothing.
      if (within.area() <= reach * reach) {
        continue;
      }
      const rest = faces.subtract(hole);
      sections.push(rest);
      const contours = rest.toPolygons();
      const corners = contours.flat().map(([x, y]): Scene.Vec3 => ({
        x: origin.x + basis.first.x * x + basis.second.x * y,
        y: origin.y + basis.first.y * x + basis.second.y * y,
        z: origin.z + basis.first.z * x + basis.second.z * y,
      }));
      onFace.forEach((index) => gone.add(index));
      // Manifold's triangles run counter-clockwise from outside; the mesh's run the other way.
      for (const [first, second, third] of contours.length > 0 ? wasm.triangulate(contours) : []) {
        added.push([corners[first], corners[third], corners[second]]);
      }
    } finally {
      sections.forEach((section) => section.delete());
    }
  }
  if (gone.size === 0) {
    return undefined;
  }
  const kept = indices.filter((_, corner) => !gone.has(Math.floor(corner / 3)));
  const drawnPositions = new Float32Array(positions.length + added.length * 9);
  drawnPositions.set(positions);
  const drawnIndices = new Uint32Array(kept.length + added.length * 3);
  drawnIndices.set(kept);
  added.flat().forEach((point, corner) => {
    drawnPositions.set([point.x, point.y, point.z], positions.length + corner * 3);
    drawnIndices[kept.length + corner] = points.length + corner;
  });
  return { positions: drawnPositions, indices: drawnIndices };
};
