//
// Copyright 2026 DXOS.org
//

//
// Faces as the 3D editor picks them: the flat patch of an item's surface under the pointer, read from the triangles the
// item is drawn with, so a face a cut left (a chamfer) is picked as a box's side is; and the regions the lines scored
// across a face split it into, each of which is a face of its own.
//

import { type Scene } from '@dxos/scene';

import { type MeshParts } from '../parts.ts';
import {
  type Chord,
  faceLoops,
  faceOutline,
  faceRegions,
  nearestOnRing,
  regionAt,
  ringArea,
  ringStops,
  splitOutline,
  triangulate,
} from '../regions.ts';
import { type MeshData } from '../renderer.ts';
import { nearestOnScreen } from './move.ts';
import { type OfferedFace } from './parts.ts';

/**
 * How near a world axis a face's direction must be to be taken as that axis: within about a twentieth of a degree,
 * which a pick's rounding stays inside and a face that leans does not.
 */
const AXIAL = 0.9999995;

/** How nearly two directions agree for a picked face to be one a solid offers: within about 2.5 degrees. */
const SAME_WAY = 0.999;

/** How far off a face's plane or boundary a point may be and still be on it, in world units. */
const ON = 1e-4;

const precise = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

const dot = (left: Scene.Vec3, right: Scene.Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;

/**
 * A face's outward direction as a unit vector: the world axis it is all but along, which a pick's rounding leaves it a
 * hair off, else its own, as a face a cut left has.
 */
export const faceNormal = ({ x, y, z }: Scene.Vec3): Scene.Vec3 => {
  const size = Math.hypot(x, y, z) || 1;
  const unit = { x: x / size, y: y / size, z: z / size };
  const [ax, ay, az] = [Math.abs(unit.x), Math.abs(unit.y), Math.abs(unit.z)];
  if (Math.max(ax, ay, az) < AXIAL) {
    return { x: precise(unit.x), y: precise(unit.y), z: precise(unit.z) };
  }
  if (ax >= ay && ax >= az) {
    return { x: Math.sign(unit.x), y: 0, z: 0 };
  }
  return ay >= az ? { x: 0, y: Math.sign(unit.y), z: 0 } : { x: 0, y: 0, z: Math.sign(unit.z) };
};

/** The world axis a face points along, when it points along one. */
export const faceAxis = ({ x, y, z }: Scene.Vec3): 'x' | 'y' | 'z' | undefined => {
  const along = [x !== 0, y !== 0, z !== 0];
  return along.filter(Boolean).length !== 1 ? undefined : along[0] ? 'x' : along[1] ? 'y' : 'z';
};

/** How far an item's triangles go behind the plane through `at` that faces along `normal`: what a push there can take. */
export const faceDepth = (mesh: MeshData, normal: Scene.Vec3, at: Scene.Vec3): number => {
  let lowest = Infinity;
  for (let offset = 0; offset + 2 < mesh.positions.length; offset += 3) {
    lowest = Math.min(
      lowest,
      dot(normal, { x: mesh.positions[offset], y: mesh.positions[offset + 1], z: mesh.positions[offset + 2] }),
    );
  }
  return Number.isFinite(lowest) ? Math.max(0, dot(normal, at) - lowest) : 0;
};

export type PickedFace = {
  /** The outline of the face under the point, in the mesh's coordinates, counter-clockwise seen from outside. */
  ring: Scene.Vec3[];
  /** Every region the lines across the face split it into; `ring` is the one under the point. */
  regions: Scene.Vec3[][];
  /**
   * The face is the whole of its side of the item's bounds, which an extrusion moves; any other face (a region a line
   * cut off, a face short of the bounds, one of two on a plane, one no axis is normal to) is extruded as a region.
   */
  plain: boolean;
};

/**
 * The face of `mesh` under `point`, which faces along `normal` (a unit vector), split by the `chords` scored across it.
 * Undefined where the surface there is not flat (a sphere, a cylinder's side): where no triangle lies on that plane,
 * or, given the mesh's `flat` faces, where none of them does, since a facet of a curve is flat by itself.
 */
export const pickFace = (
  mesh: MeshData,
  normal: Scene.Vec3,
  point: Scene.Vec3,
  chords: readonly Chord[],
  flat?: MeshParts['faces'],
): PickedFace | undefined => {
  const outline = faceOutline(mesh, normal, point, ON);
  const offered =
    flat === undefined ||
    flat.some(
      (face) =>
        dot(face.normal, normal) >= SAME_WAY &&
        face.ring.length > 0 &&
        Math.abs(dot(face.normal, face.ring[0]) - dot(face.normal, point)) <= 10 * ON,
    );
  if (!outline || !offered) {
    return undefined;
  }
  const regions = faceRegions(outline, chords, ON);
  const under = regionAt(regions, point, normal);
  // A point on a line between two regions falls in neither by the crossing test; either holds it.
  const ring =
    regions[under] ?? regions.find((region) => (nearestOnRing(region, point)?.distance ?? Infinity) <= ON) ?? outline;
  let highest = -Infinity;
  for (let offset = 0; offset + 2 < mesh.positions.length; offset += 3) {
    highest = Math.max(
      highest,
      dot(normal, { x: mesh.positions[offset], y: mesh.positions[offset + 1], z: mesh.positions[offset + 2] }),
    );
  }
  const faces = faceLoops(mesh, normal, point, ON).filter((loop) => ringArea(loop, normal) > 0);
  const plain =
    regions.length === 1 && faceAxis(normal) !== undefined && faces.length === 1 && dot(normal, point) >= highest - ON;
  return { ring, regions, plain };
};

/**
 * Every face `mesh` offers, as a pick on it would name it: each flat face of `shape` (the mesh's parts), cut into the
 * regions the `chords` scored across it split it into, so a sweep and a click agree on what a face is.
 */
export const offeredFaces = (mesh: MeshData, shape: MeshParts, chords: readonly Chord[]): OfferedFace[] =>
  shape.faces.flatMap(({ ring: outline, normal: raw, plane }) => {
    const normal = faceNormal(raw);
    return faceRegions(outline, chords, ON).flatMap((region) => {
      // A point inside the region, which its middle is not where the region turns inwards: the middle of an ear of it.
      const [first, second, third] = triangulate(region, normal).map((index) => region[index]);
      if (!first || !second || !third) {
        return [];
      }
      const inside = {
        x: (first.x + second.x + third.x) / 3,
        y: (first.y + second.y + third.y) / 3,
        z: (first.z + second.z + third.z) / 3,
      };
      const picked = pickFace(mesh, normal, inside, chords);
      return picked ? [{ normal, ring: picked.ring, plain: picked.plain, plane }] : [];
    });
  });

/**
 * Where a line's end goes on the boundary of `ring` for the pointer: a corner or the middle of an edge the pointer is
 * within `detent` pixels of, else the place on the boundary nearest `point` (a whole number of `step`s along its edge),
 * which the pointer must also be within `detent` of unless `anywhere`.
 */
export const lineStop = ({
  ring,
  point,
  pointer,
  toScreen,
  detent,
  step = 0,
  anywhere = false,
}: {
  ring: readonly Scene.Vec3[];
  /** Where the pointer is on the face's plane. */
  point: Scene.Vec3;
  pointer: { x: number; y: number };
  toScreen: (point: Scene.Vec3) => { x: number; y: number } | undefined;
  detent: number;
  step?: number;
  anywhere?: boolean;
}): Scene.Vec3 | undefined => {
  const stop = nearestOnScreen(ringStops(ring), pointer, toScreen, detent);
  if (stop) {
    return stop;
  }
  const on = nearestOnRing(ring, point, step)?.point;
  if (!on || anywhere) {
    return on;
  }
  // The pointer is near the boundary where it is near the place nearest it, however far along the edge a step is.
  const near = nearestOnRing(ring, point)?.point;
  const at = near && toScreen(near);
  return at && Math.hypot(at.x - pointer.x, at.y - pointer.y) <= detent ? on : undefined;
};

/**
 * The region a line from `start` towards `point` cuts: one whose boundary holds `start`, and of those the one `point`
 * is in, since a start on a line between two regions is on both.
 */
export const regionFor = (
  regions: readonly Scene.Vec3[][],
  start: Scene.Vec3,
  point: Scene.Vec3,
  normal: Scene.Vec3,
): Scene.Vec3[] | undefined => {
  const holding = regions.filter((region) => (nearestOnRing(region, start)?.distance ?? Infinity) <= ON);
  return holding[regionAt(holding, point, normal)] ?? holding[0];
};

/** Whether a line from `start` to `end` cuts `ring` in two: both on its boundary, apart, and not along one edge. */
export const cutsRegion = (ring: readonly Scene.Vec3[], start: Scene.Vec3, end: Scene.Vec3): boolean =>
  splitOutline(ring, start, end, ON) !== undefined;
