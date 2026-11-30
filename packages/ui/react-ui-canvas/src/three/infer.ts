//
// Copyright 2026 DXOS.org
//

//
// Point inference, as SketchUp has it: a drag held to one direction takes its length from a point the pointer is
// near, projected onto that direction, so a face pulled up while the pointer rests on another body's corner lands
// level with it. It holds only while the pointer is near the point.
//

import { type Scene as Model } from '@dxos/scene';

import { type Box } from './faces.ts';

/** The corners of a box and the middles of its twelve edges: where a body offers to be inferred from. */
export const boxPoints = ({ min, max }: Box): Model.Vec3[] => {
  const mid = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  const values = (axis: 'x' | 'y' | 'z') => [min[axis], mid[axis], max[axis]];
  const points: Model.Vec3[] = [];
  for (const x of values('x')) {
    for (const y of values('y')) {
      for (const z of values('z')) {
        // A corner is at an end on all three axes, an edge's middle on two; any more middles is inside a side.
        const middles = [x === mid.x, y === mid.y, z === mid.z].filter(Boolean).length;
        const flat = [min.x === max.x, min.y === max.y, min.z === max.z].filter(Boolean).length;
        middles <= 1 + flat && points.push({ x, y, z });
      }
    }
  }
  return points;
};

/** The two ends of an edge and its middle. */
export const segmentPoints = (from: Model.Vec3, to: Model.Vec3): Model.Vec3[] => [
  from,
  to,
  { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 },
];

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
