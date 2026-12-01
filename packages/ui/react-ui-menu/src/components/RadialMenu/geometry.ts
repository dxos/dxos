//
// Copyright 2026 DXOS.org
//

/** A point in client pixels. */
export type Point = { x: number; y: number };

/** The distances (px) the menu's gestures are measured against. */
export type RadialMenuGeometry = {
  /**
   * Within this distance of the centre the pointer points at the centre (back, or close at the root); also the radius
   * of the centre disc, which names the pointed-at item.
   */
  deadZone: number;
  /** A held stroke commits its slice (opening a submenu) once it travels this far beyond the dead zone. */
  strokeLength: number;
  /** A held pointer that moves less than this is still a click, not a stroke. */
  dragThreshold: number;
  /** Where the inner ring's items sit, from the centre: just clear of the centre disc. */
  radius: number;
  /**
   * How much further out each arc of a submenu sits than the ring it opened from: twice `band`, plus a small gap so each
   * ring reads as its own shape.
   */
  ringGap: number;
  /** The distance between neighbouring items along an arc, the same on every arc however far out. */
  arcSpacing: number;
  /** Half the depth of a ring's band, either side of its items; a click beyond the outermost band cancels. */
  band: number;
};

/** The sizes the menu is drawn at, by its items' diameter: 32 px (`sm`), 40 px (`md`) and 48 px (`lg`). */
export type RadialMenuSize = 'sm' | 'md' | 'lg';

/**
 * Each size's distances. The centre disc is just clear of the inner ring (a 6–10 px gap), a held stroke commits at the
 * ring's outer edge, and the bands of neighbouring rings are 8 px apart: 4 px of background between their outlines.
 */
export const SIZE_GEOMETRY: Record<RadialMenuSize, RadialMenuGeometry> = {
  // 34 (disc) + 6 + 16 (half an item); commits at 76 px.
  sm: { deadZone: 34, strokeLength: 42, dragThreshold: 12, radius: 56, ringGap: 48, arcSpacing: 38, band: 20 },
  // 48 (disc) + 8 + 20; commits at 106 px.
  md: { deadZone: 48, strokeLength: 58, dragThreshold: 15, radius: 76, ringGap: 68, arcSpacing: 55, band: 30 },
  // 60 (disc) + 10 + 24; commits at 130 px.
  lg: { deadZone: 60, strokeLength: 70, dragThreshold: 15, radius: 94, ringGap: 80, arcSpacing: 66, band: 36 },
};

/** The default size's distances. */
export const DEFAULT_GEOMETRY: RadialMenuGeometry = SIZE_GEOMETRY.sm;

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

/** The slot angles of a full ring of `count` items, clockwise from the top. */
export const slotAngles = (count: number): number[] =>
  count === 0 ? [] : Array.from({ length: count }, (_, index) => (index * 360) / count);

/**
 * The inner ring's angles when some items name their own (`fixed[i]`, degrees): those keep it, and the items listed
 * between two fixed ones are spread evenly over the clockwise gap between them, so list order runs clockwise. With none
 * fixed the ring is even (`slotAngles`); fixed angles are expected in clockwise list order.
 */
export const ringAngles = (fixed: readonly (number | undefined)[]): number[] => {
  const anchors = fixed.flatMap((angle, index) => (angle === undefined ? [] : [index]));
  if (anchors.length === 0) {
    return slotAngles(fixed.length);
  }
  const angles = fixed.map((angle) => (angle === undefined ? 0 : normalizeAngle(angle)));
  anchors.forEach((from, anchor) => {
    const to = anchors[(anchor + 1) % anchors.length];
    const gap = anchors.length === 1 ? 360 : normalizeAngle(angles[to] - angles[from]) || 360;
    const count = (to - from - 1 + fixed.length) % fixed.length;
    for (let offset = 1; offset <= count; offset++) {
      angles[(from + offset) % fixed.length] = normalizeAngle(angles[from] + (gap * offset) / (count + 1));
    }
  });
  return angles;
};

/**
 * The span a slot owns, as `[start, end]` clockwise (end ≥ start, at most 360 apart): towards each neighbour, half the
 * gap to it but no more than half an even ring's step, so a wide gap (a fixed angle left free) belongs to no slot.
 */
export const slotSpan = (angles: readonly number[], index: number): [number, number] => {
  const angle = angles[index] ?? 0;
  const gaps = angles.filter((_, other) => other !== index).map((other) => normalizeAngle(other - angle));
  if (gaps.length === 0) {
    return [angle - 180, angle + 180];
  }
  const step = 360 / angles.length;
  const next = Math.min(...gaps.map((gap) => gap || 360));
  const previous = 360 - Math.max(...gaps);
  return [angle - Math.min(previous, step) / 2, angle + Math.min(next, step) / 2];
};

/** Whether `angle` lies within a slot's span. */
const withinSpan = (angle: number, [start, end]: readonly [number, number]): boolean =>
  normalizeAngle(angle - start) <= end - start + 1e-9;

/** The radius of ring `ring`: 0 is the inner ring, each arc one `ringGap` further out. */
export const ringRadius = (ring: number, geometry: Pick<RadialMenuGeometry, 'radius' | 'ringGap'> = DEFAULT_GEOMETRY) =>
  geometry.radius + ring * geometry.ringGap;

/** The angle (degrees) between neighbours on an arc at `radius`, so they keep `spacing` px apart along it. */
export const arcStep = (radius: number, spacing: number): number => ((spacing / radius) * 180) / Math.PI;

/** The angles of `count` items on an arc centred on `angle`, `step` degrees apart, in clockwise order. */
export const arcAngles = (angle: number, count: number, step: number): number[] =>
  Array.from({ length: count }, (_, index) => normalizeAngle(angle + (index - (count - 1) / 2) * step));

/** One ring of slots: the full inner ring, or an arc a hovered submenu opened further out. */
export type Ring = {
  angles: readonly number[];
  radius: number;
  /** An arc's spacing (degrees); undefined for the full inner ring, whose wedges go all the way round. */
  step?: number;
  /** An arc's centre direction. */
  angle?: number;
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

/** Whether `angle` falls within an arc's span: its items plus half a step beyond each end. */
export const withinArc = (angle: number, ring: Ring): boolean =>
  ring.step === undefined ||
  ring.angle === undefined ||
  angleBetween(angle, ring.angle) <= ((ring.angles.length - 1) / 2 + 0.5) * ring.step;

/** What a pointer position points at: the centre, a slot of a ring, or nothing beyond the rings. */
export type RadialTarget =
  | { kind: 'centre' }
  | { kind: 'outside' }
  /** Within the inner ring, in a direction between slots that no slot owns. */
  | { kind: 'gap' }
  | { kind: 'slot'; ring: number; index: number; distance: number };

/**
 * Resolves a pointer to its target. Inside the dead zone it is the centre. Otherwise it is the outermost arc whose band
 * the pointer has reached (from halfway between that arc and the ring inside it, outwards without limit) and whose span
 * holds its direction, or else the inner ring's slot in that direction. With a `bound`, a pointer further than that beyond
 * the ring that would answer points outside, except short of an arc further out in that direction, where the gap
 * between them still belongs to the inner ring; without one (a stroke) every direction picks a slot however far out.
 */
export const hitTest = (
  centre: Point,
  pointer: Point,
  rings: readonly Ring[],
  geometry: Pick<RadialMenuGeometry, 'deadZone'> = DEFAULT_GEOMETRY,
  bound?: number,
): RadialTarget => {
  const reach = distance(centre, pointer);
  if (reach < geometry.deadZone || rings.length === 0) {
    return { kind: 'centre' };
  }
  const angle = angleOf(centre, pointer);
  const beyond = (ring: number) =>
    bound !== undefined &&
    reach > rings[ring].radius + bound &&
    !(ring + 1 < rings.length && withinArc(angle, rings[ring + 1]));
  for (let ring = rings.length - 1; ring > 0; ring--) {
    const inner = (rings[ring - 1].radius + rings[ring].radius) / 2;
    if (reach >= inner && withinArc(angle, rings[ring])) {
      const index = nearestSlot(angle, rings[ring].angles);
      if (beyond(ring)) {
        return { kind: 'outside' };
      }
      if (index !== undefined) {
        return { kind: 'slot', ring, index, distance: reach };
      }
    }
  }
  if (beyond(0)) {
    return { kind: 'outside' };
  }
  const index = nearestSlot(angle, rings[0].angles);
  if (index === undefined) {
    return { kind: 'centre' };
  }
  return withinSpan(angle, slotSpan(rings[0].angles, index))
    ? { kind: 'slot', ring: 0, index, distance: reach }
    : { kind: 'gap' };
};

/** Whether a held stroke has travelled far enough from the centre to commit its slice. */
export const isStrokeCommitted = (
  reach: number,
  geometry: Pick<RadialMenuGeometry, 'deadZone' | 'strokeLength'> = DEFAULT_GEOMETRY,
): boolean => reach >= geometry.deadZone + geometry.strokeLength;

/** The keys that step the selection round the ring: +1 is clockwise, -1 anticlockwise. */
export const STEP_KEYS: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * The slot one step clockwise (`step` 1) or anticlockwise (-1) from `current`, passing over slots `selectable` refuses;
 * from no slot (`current` -1) clockwise starts at the first slot and anticlockwise at the last. A full ring wraps round;
 * an arc (`wrap` false) stops at its ends, where the result is undefined.
 */
export const stepSlot = (
  current: number,
  count: number,
  step: 1 | -1,
  selectable: (index: number) => boolean = () => true,
  wrap = true,
): number | undefined => {
  let index = current < 0 ? (step > 0 ? -1 : count) : current;
  for (let tries = 0; tries < count; tries++) {
    index += step;
    if (index < 0 || index >= count) {
      if (!wrap) {
        return undefined;
      }
      index = (index + count) % count;
    }
    if (selectable(index)) {
      return index;
    }
  }
  return undefined;
};

/** An SVG path for the annular wedge centred on `angle`, `halfWidth` degrees either side, between two radii. */
export const wedgePath = (start: number, end: number, inner: number, outer: number): string => {
  const origin = { x: 0, y: 0 };
  const format = (value: number) => value.toFixed(2);
  // An arc whose ends coincide draws nothing, so a whole ring is two half circles each way, wound opposite to leave the hole.
  if (end - start >= 360) {
    const circle = (radius: number, sweep: 0 | 1) => {
      const [top, bottom] = [pointAt(origin, start, radius), pointAt(origin, start + 180, radius)];
      return [
        `M ${format(top.x)} ${format(top.y)}`,
        `A ${radius} ${radius} 0 1 ${sweep} ${format(bottom.x)} ${format(bottom.y)}`,
        `A ${radius} ${radius} 0 1 ${sweep} ${format(top.x)} ${format(top.y)}`,
        'Z',
      ].join(' ');
    };
    return `${circle(outer, 1)} ${circle(inner, 0)}`;
  }
  const large = end - start > 180 ? 1 : 0;
  const [outerStart, outerEnd] = [pointAt(origin, start, outer), pointAt(origin, end, outer)];
  const [innerEnd, innerStart] = [pointAt(origin, end, inner), pointAt(origin, start, inner)];
  return [
    `M ${format(outerStart.x)} ${format(outerStart.y)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${format(outerEnd.x)} ${format(outerEnd.y)}`,
    `L ${format(innerEnd.x)} ${format(innerEnd.y)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${format(innerStart.x)} ${format(innerStart.y)}`,
    'Z',
  ].join(' ');
};

/** An SVG path along the circle of `radius` from angle `start` clockwise to `end`; a zero sweep is a single point. */
export const arcPath = (start: number, end: number, radius: number): string => {
  const origin = { x: 0, y: 0 };
  const sweep = normalizeAngle(end - start);
  const [from, to] = [pointAt(origin, start, radius), pointAt(origin, end, radius)];
  const format = (value: number) => value.toFixed(2);
  return [
    `M ${format(from.x)} ${format(from.y)}`,
    `A ${radius} ${radius} 0 ${sweep > 180 ? 1 : 0} 1 ${format(to.x)} ${format(to.y)}`,
  ].join(' ');
};

/** Keeps a menu's centre at least `margin` inside a `width` × `height` viewport, so its ring stays on screen. */
export const clampCentre = (point: Point, width: number, height: number, margin: number): Point => ({
  x: Math.min(Math.max(point.x, margin), Math.max(margin, width - margin)),
  y: Math.min(Math.max(point.y, margin), Math.max(margin, height - margin)),
});
