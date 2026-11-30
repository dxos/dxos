//
// Copyright 2026 DXOS.org
//

//
// A line drawn click by click with the Line tool, free of any face: the wire each click starts, lengthens or closes,
// and the wire a click or a sweep is near enough to pick, since a line has no area for the pointer to be on.
//

import { type Wire, wireElement, wireProps } from '@dxos/react-ui-canvas/3d';
import { type LayoutIntent, type Scene } from '@dxos/scene';

/**
 * A line being drawn: the wire it lengthens, once the second click has written one, and where its next segment
 * starts, in that wire's own coordinates. Its points are read from the wire each time, so an undo that takes the last
 * point back takes the line being drawn back with it.
 */
export type Chain = { id?: string; end: Scene.Vec3 };

/** How near two points are and still one, in a wire's own units: beyond the rounding of a point read back from text. */
const SAME = 1e-4;

const apart = (first: Scene.Vec3, second: Scene.Vec3): number =>
  Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z);

const same = (first: Scene.Vec3, second: Scene.Vec3): boolean => apart(first, second) <= SAME;

/**
 * The points of the line being drawn, in the order it is drawn in: the last is where the next segment starts. Before
 * its wire is written, or once an undo has taken the wire away, it is the one point it started from. A line taken up
 * from the first point of a wire runs the other way along it.
 */
export const chainPoints = (chain: Chain, wire: Wire | undefined): Scene.Vec3[] => {
  if (!wire) {
    return [chain.end];
  }
  const { points } = wire;
  return !same(points[points.length - 1], chain.end) && same(points[0], chain.end) ? [...points].reverse() : points;
};

/**
 * The line a click at `point` starts: one that goes on from an end of an open wire among `wires` when the click is
 * on that end, else a new one from the point.
 */
export const chainStart = (point: Scene.Vec3, wires: Readonly<Record<string, Wire>>): Chain => {
  for (const [id, { points, closed }] of Object.entries(wires)) {
    const end = closed ? undefined : [points[points.length - 1], points[0]].find((other) => same(other, point));
    if (end) {
      return { id, end };
    }
  }
  return { end: point };
};

/**
 * What a click at `point` does to the line being drawn, whose wire is `wire` once it has one: the line as it goes on
 * (none once it is closed), and the intent that writes the click, if it writes anything.
 * - On the point the next segment starts from, nothing.
 * - With one point only, it writes a wire of two points under `id`.
 * - On the line's first point, it closes a line of three points or more, which ends it, and does nothing to a shorter one.
 * - Anywhere else, it lengthens the wire by the point.
 */
export const chainClick = (
  chain: Chain,
  wire: Wire | undefined,
  point: Scene.Vec3,
  id: string,
): { chain?: Chain; intent?: LayoutIntent } => {
  const points = chainPoints(chain, wire);
  if (same(point, points[points.length - 1])) {
    return { chain };
  }
  const written = wire ? chain.id : undefined;
  if (written === undefined) {
    const element = wireElement(id, { points: [points[points.length - 1], point], closed: false });
    return { chain: { id, end: point }, intent: { kind: 'create', element } };
  }
  // One update of the props: the points and the flag land together, and a line taken up from a wire's first point is
  // written in the order it now runs.
  const write = (next: Wire): LayoutIntent => ({
    kind: 'update',
    id: written,
    path: ['props'],
    value: wireProps(next),
  });
  if (same(point, points[0])) {
    return points.length >= 3 ? { intent: write({ points, closed: true }) } : { chain };
  }
  return { chain: { id: written, end: point }, intent: write({ points: [...points, point], closed: false }) };
};

type Point = { x: number; y: number };

/** How far `point` is from the segment `from`→`to` on screen. */
const offSegment = (point: Point, from: Point, to: Point): number => {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const span = dx * dx + dy * dy;
  const share = span === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - from.x) * dx + (point.y - from.y) * dy) / span));
  return Math.hypot(point.x - (from.x + dx * share), point.y - (from.y + dy * share));
};

/**
 * The line drawn nearest the pointer, if within `reach` pixels of it: what a click beside a line picks. `lines` are
 * each line's points in the world, with whether it runs back to its first; a segment with an end behind the camera
 * is left out.
 */
export const lineNear = (
  lines: readonly { id: string; points: readonly Scene.Vec3[]; closed: boolean }[],
  pointer: Point,
  toScreen: (point: Scene.Vec3) => Point | undefined,
  reach = 6,
): string | undefined => {
  let best: { id: string; gap: number } | undefined;
  for (const { id, points, closed } of lines) {
    const ends = closed && points.length >= 3 ? [...points, points[0]] : points;
    ends.slice(1).forEach((to, index) => {
      const [start, end] = [toScreen(ends[index]), toScreen(to)];
      const gap = start && end ? offSegment(pointer, start, end) : Infinity;
      if (gap <= reach && (!best || gap < best.gap)) {
        best = { id, gap };
      }
    });
  }
  return best?.id;
};
