//
// Copyright 2026 DXOS.org
//

//
// Where a click with the Line tool puts a point, as SketchUp infers it: on something already there that the pointer
// is near, else along a world axis from the line's last point, else on the face of a solid under the pointer, else
// on the work plane. Geometry on points alone: no element, no renderer.
//

import { planeBasis } from '@dxos/react-ui-canvas/3d';
import { type Scene } from '@dxos/scene';

type Vec3 = Scene.Vec3;
type Point = { x: number; y: number };

export type Axis = 'x' | 'y' | 'z';

/** A point for a line, what put it there, and the world axis it is held to from the line's last point, if one is. */
export type Aim = { point: Vec3; by: 'snap' | 'axis' | 'face' | 'ground'; axis?: Axis };

const AXES: Record<Axis, Vec3> = { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } };

/** How near a world axis a face's normal must be for the face to take the world's grid: as a pick's rounding leaves it. */
const AXIAL = 0.9999995;

const precise = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

const tidy = ({ x, y, z }: Vec3): Vec3 => ({ x: precise(x), y: precise(y), z: precise(z) });

const stepped = (value: number, step: number): number => (step > 0 ? Math.round(value / step) * step : value);

const dot = (left: Vec3, right: Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;

const offset = (from: Vec3, along: Vec3, by: number): Vec3 => ({
  x: from.x + along.x * by,
  y: from.y + along.y * by,
  z: from.z + along.z * by,
});

const gap = (first: Point | undefined, second: Point): number =>
  first ? Math.hypot(first.x - second.x, first.y - second.y) : Infinity;

/** How far `point` is from the line through `from` and `to` on screen, taken on without end. */
const offLine = (point: Point, from: Point, to: Point): number => {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const span = Math.hypot(dx, dy);
  return span > 0 ? Math.abs((point.x - from.x) * dy - (point.y - from.y) * dx) / span : Infinity;
};

/**
 * Where a line's next point goes for the pointer, in the world, by the first of these that holds:
 * 1. A key held for a world axis, once a line is under way: on that axis through the line's `last` point.
 * 2. A point already there within `detent` pixels: one of `points` (the ends of drawn edges, the corners of solids),
 *    else the middle of one of `edges` (drawn edges and solids' edges).
 * 3. An edge the pointer is within `reach` pixels of: the place on it under the pointer, a whole `step` along it.
 * 4. Once a line is under way, a world axis through its `last` point that the pointer is within `detent` pixels of on
 *    screen, the nearest of them: the place on the axis under the pointer, a whole `step` along it.
 * 5. The `face` of a solid under the pointer: the place on it, on a whole `step` of the world's grid where the face
 *    faces along a world axis, and of the face's own two directions where it does not.
 * 6. The `ground`: the place on the work plane under the pointer, on a whole `step` in x and z.
 * `onLine` gives the point of a line through an origin, along a direction, that the pointer's ray passes nearest.
 */
export const aimPoint = ({
  pointer,
  toScreen,
  points,
  edges,
  last,
  held,
  onLine,
  face,
  ground,
  step,
  detent,
  reach,
}: {
  pointer: Point;
  toScreen: (point: Vec3) => Point | undefined;
  points: readonly Vec3[];
  edges: readonly { from: Vec3; to: Vec3 }[];
  last?: Vec3;
  held?: Axis;
  onLine: (origin: Vec3, direction: Vec3) => Vec3 | undefined;
  face?: { point: Vec3; normal: Vec3 };
  ground?: Vec3;
  step: number;
  detent: number;
  reach: number;
}): Aim | undefined => {
  /** The place on the axis through the line's last point that the pointer is at, a whole step along it. */
  const along = (axis: Axis): Vec3 | undefined => {
    const at = last && onLine(last, AXES[axis]);
    return last && at
      ? tidy(offset(last, AXES[axis], stepped(dot(offset(at, last, -1), AXES[axis]), step)))
      : undefined;
  };
  const forced = held && along(held);
  if (held && forced) {
    return { point: forced, by: 'axis', axis: held };
  }

  const nearest = (candidates: readonly Vec3[]): Vec3 | undefined =>
    candidates.reduce<{ point?: Vec3; gap: number }>(
      (best, point) => {
        const away = gap(toScreen(point), pointer);
        return away <= detent && away < best.gap ? { point, gap: away } : best;
      },
      { gap: Infinity },
    ).point;
  const marked =
    nearest(points) ??
    nearest(edges.map(({ from, to }) => ({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 })));
  if (marked) {
    return { point: marked, by: 'snap' };
  }

  let on: { point: Vec3; gap: number } | undefined;
  for (const { from, to } of edges) {
    const run = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const span = Math.hypot(run.x, run.y, run.z);
    const unit = span > 0 ? { x: run.x / span, y: run.y / span, z: run.z / span } : undefined;
    const at = unit && onLine(from, unit);
    if (!unit || !at) {
      continue;
    }
    const far = Math.min(span, Math.max(0, dot(offset(at, from, -1), unit)));
    const away = gap(toScreen(offset(from, unit, far)), pointer);
    if (away <= reach && (!on || away < on.gap)) {
      // A whole step along the edge, short of running off its end.
      const whole = stepped(far, step);
      on = { point: offset(from, unit, whole > span + 1e-9 ? far : whole), gap: away };
    }
  }
  if (on) {
    return { point: tidy(on.point), by: 'snap' };
  }

  const origin = last && toScreen(last);
  if (last && origin && gap(origin, pointer) > detent) {
    let best: { axis: Axis; point: Vec3; gap: number } | undefined;
    for (const axis of ['x', 'y', 'z'] as const) {
      const tip = toScreen(offset(last, AXES[axis], 1));
      const away = tip ? offLine(pointer, origin, tip) : Infinity;
      const point = away <= detent ? along(axis) : undefined;
      if (point && (!best || away < best.gap)) {
        best = { axis, point, gap: away };
      }
    }
    if (best) {
      return { point: best.point, by: 'axis', axis: best.axis };
    }
  }

  if (face) {
    const size = Math.hypot(face.normal.x, face.normal.y, face.normal.z) || 1;
    const normal = { x: face.normal.x / size, y: face.normal.y / size, z: face.normal.z / size };
    const axis = (['x', 'y', 'z'] as const).find((name) => Math.abs(normal[name]) >= AXIAL);
    if (axis) {
      const { point } = face;
      return {
        point: tidy({
          x: axis === 'x' ? point.x : stepped(point.x, step),
          y: axis === 'y' ? point.y : stepped(point.y, step),
          z: axis === 'z' ? point.z : stepped(point.z, step),
        }),
        by: 'face',
      };
    }
    const basis = planeBasis(normal);
    if (basis) {
      const [across, up] = [dot(face.point, basis.first), dot(face.point, basis.second)];
      const moved = offset(
        offset(face.point, basis.first, stepped(across, step) - across),
        basis.second,
        stepped(up, step) - up,
      );
      return { point: tidy(moved), by: 'face' };
    }
  }

  return ground
    ? { point: tidy({ x: stepped(ground.x, step), y: ground.y, z: stepped(ground.z, step) }), by: 'ground' }
    : undefined;
};

/**
 * Whether a line begun on the boundary of a solid's face scores that face: where it would end on the face's boundary
 * is under the pointer (`gap` pixels off, within `detent`), or the pointer is `over` the face itself. Any other line
 * from there runs off the face, and is an edge.
 */
export const scoresFace = (gap: number | undefined, over: boolean, detent: number): boolean =>
  over || (gap !== undefined && gap <= detent);
