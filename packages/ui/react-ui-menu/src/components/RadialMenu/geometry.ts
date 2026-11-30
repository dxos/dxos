//
// Copyright 2026 DXOS.org
//

/** A point in client pixels. */
export type Point = { x: number; y: number };

/** The distances (px) the menu's gestures are measured against. */
export type RadialMenuGeometry = {
  /** Within this distance of the centre the pointer points at the centre (back, or close at the root). */
  deadZone: number;
  /** A held stroke commits its slice (opening a submenu) once it travels this far beyond the dead zone. */
  strokeLength: number;
  /** A held pointer that moves less than this is still a click, not a stroke. */
  dragThreshold: number;
  /** Where the items sit, from the centre. */
  radius: number;
};

export const DEFAULT_GEOMETRY: RadialMenuGeometry = {
  deadZone: 40,
  strokeLength: 60,
  dragThreshold: 15,
  radius: 84,
};

/** Wraps an angle into [0, 360). */
export const normalizeAngle = (angle: number): number => ((angle % 360) + 360) % 360;

/** The direction from `from` to `to`, in degrees: 0 is up and angles grow clockwise (screen y points down). */
export const angleOf = (from: Point, to: Point): number =>
  normalizeAngle((Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI);

export const distance = (from: Point, to: Point): number => Math.hypot(to.x - from.x, to.y - from.y);

/** The shortest unsigned distance between two angles, in [0, 180]. */
export const angleBetween = (a: number, b: number): number => {
  const delta = normalizeAngle(a - b);
  return delta > 180 ? 360 - delta : delta;
};

/** The point `radius` from `centre` in direction `angle`. */
export const pointAt = (centre: Point, angle: number, radius: number): Point => {
  const radians = (angle * Math.PI) / 180;
  return { x: centre.x + Math.sin(radians) * radius, y: centre.y - Math.cos(radians) * radius };
};

/**
 * The slot angles of a ring of `count` items. The root ring starts at the top; a submenu reserves one extra slot for its
 * parent at `parentAngle` (pointing back where the stroke came from) and lays its items clockwise after it, so the
 * returned array is `[parent, ...items]`.
 */
export const slotAngles = (count: number, parentAngle?: number): number[] => {
  if (parentAngle === undefined) {
    return count === 0 ? [] : Array.from({ length: count }, (_, index) => (index * 360) / count);
  }
  const step = 360 / (count + 1);
  return Array.from({ length: count + 1 }, (_, index) => normalizeAngle(parentAngle + index * step));
};

/** The index of the slot nearest `angle`; each slot owns the wedge up to the midpoints with its neighbours. */
export const nearestSlot = (angle: number, angles: readonly number[]): number | undefined => {
  let best: number | undefined;
  let bestDelta = Infinity;
  angles.forEach((slot, index) => {
    const delta = angleBetween(angle, slot);
    if (delta < bestDelta) {
      best = index;
      bestDelta = delta;
    }
  });
  return best;
};

/** What a pointer position points at: the centre, or a slot by index. */
export type RadialTarget = { kind: 'centre' } | { kind: 'slot'; index: number; distance: number };

/** Resolves a pointer to its target: the centre inside the dead zone, otherwise the slot in its direction. */
export const hitTest = (
  centre: Point,
  pointer: Point,
  angles: readonly number[],
  geometry: Pick<RadialMenuGeometry, 'deadZone'> = DEFAULT_GEOMETRY,
): RadialTarget => {
  const reach = distance(centre, pointer);
  const index = reach < geometry.deadZone ? undefined : nearestSlot(angleOf(centre, pointer), angles);
  return index === undefined ? { kind: 'centre' } : { kind: 'slot', index, distance: reach };
};

/** Whether a held stroke has travelled far enough from the centre to commit its slice. */
export const isStrokeCommitted = (
  reach: number,
  geometry: Pick<RadialMenuGeometry, 'deadZone' | 'strokeLength'> = DEFAULT_GEOMETRY,
): boolean => reach >= geometry.deadZone + geometry.strokeLength;

/** The keys that step the selection round the ring: +1 is clockwise, -1 anticlockwise. */
export const STEP_KEYS: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * The slot one step clockwise (`step` 1) or anticlockwise (-1) from `current`, wrapping round and passing over slots
 * `selectable` refuses; from no slot (`current` -1) clockwise starts at the top and anticlockwise at the last slot.
 */
export const stepSlot = (
  current: number,
  count: number,
  step: 1 | -1,
  selectable: (index: number) => boolean = () => true,
): number | undefined => {
  let index = current < 0 ? (step > 0 ? -1 : count) : current;
  for (let tries = 0; tries < count; tries++) {
    index = (index + step + count) % count;
    if (selectable(index)) {
      return index;
    }
  }
  return undefined;
};

/** An SVG path for the annular wedge centred on `angle`, `halfWidth` degrees either side, between two radii. */
export const wedgePath = (angle: number, halfWidth: number, inner: number, outer: number): string => {
  const origin = { x: 0, y: 0 };
  const [start, end] = [angle - halfWidth, angle + halfWidth];
  const large = halfWidth * 2 > 180 ? 1 : 0;
  const [outerStart, outerEnd] = [pointAt(origin, start, outer), pointAt(origin, end, outer)];
  const [innerEnd, innerStart] = [pointAt(origin, end, inner), pointAt(origin, start, inner)];
  const format = (value: number) => value.toFixed(2);
  return [
    `M ${format(outerStart.x)} ${format(outerStart.y)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${format(outerEnd.x)} ${format(outerEnd.y)}`,
    `L ${format(innerEnd.x)} ${format(innerEnd.y)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${format(innerStart.x)} ${format(innerStart.y)}`,
    'Z',
  ].join(' ');
};

/** Keeps a menu's centre at least `margin` inside a `width` × `height` viewport, so its ring stays on screen. */
export const clampCentre = (point: Point, width: number, height: number, margin: number): Point => ({
  x: Math.min(Math.max(point.x, margin), Math.max(margin, width - margin)),
  y: Math.min(Math.max(point.y, margin), Math.max(margin, height - margin)),
});
