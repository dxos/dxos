//
// Copyright 2026 DXOS.org
//

//
// Point inference, as SketchUp has it: a drag held to one direction takes its length from a point the pointer is
// near, projected onto that direction, so a face pulled up while the pointer rests on another body's corner lands
// level with it. It holds only while the pointer is near the point.
//

import { type Scene as Model } from '@dxos/scene';

import { meshParts } from './parts.ts';
import { type MeshData } from './renderer.ts';

/**
 * Where a solid offers to be inferred from: the corners its flat faces' edges end at, read from its triangles, so a
 * pyramid offers its apex and no point floats off the body. A sphere or a cylinder's side has no corners and offers none.
 */
export const meshPoints = (mesh: MeshData): Model.Vec3[] => meshParts(mesh).points.map(({ at }) => at);

/** A point inferred: where it is, and how far along the drag's direction from its origin it lands what is dragged. */
export type Inference = { point: Model.Vec3; along: number };

/**
 * The point of `points` nearest the pointer at `screen` on screen, within `radius` pixels, and how far along `direction`
 * (a unit vector) from `origin` it is: the length a drag held to that direction takes from it. Undefined where no
 * point is that near, or the nearest has no place on screen.
 */
export const inferAlong = ({
  points,
  screen,
  toScreen,
  origin,
  direction,
  radius,
}: {
  points: readonly Model.Vec3[];
  screen: { x: number; y: number };
  toScreen: (point: Model.Vec3) => { x: number; y: number } | undefined;
  origin: Model.Vec3;
  direction: Model.Vec3;
  radius: number;
}): Inference | undefined => {
  let best: { point: Model.Vec3; distance: number } | undefined;
  for (const point of points) {
    const at = toScreen(point);
    const distance = at ? Math.hypot(at.x - screen.x, at.y - screen.y) : Infinity;
    if (distance <= radius && (!best || distance < best.distance)) {
      best = { point, distance };
    }
  }
  if (!best) {
    return undefined;
  }
  const { point } = best;
  const along =
    (point.x - origin.x) * direction.x + (point.y - origin.y) * direction.y + (point.z - origin.z) * direction.z;
  return { point, along };
};
