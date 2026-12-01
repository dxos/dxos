//
// Copyright 2026 DXOS.org
//

//
// The marquee both dimensions sweep with Select: how its hits change the selection, and whether an outline on screen
// (a body's, in 3D) lies under it.
//

import { type Bounds, type Point } from '@dxos/scene';

/**
 * How a marquee's hits change the selection: they replace it, are toggled in it (Shift), as a Shift click toggles the
 * one element under it, or are taken from it (Alt).
 */
export type MarqueeMode = 'replace' | 'toggle' | 'subtract';

/** The mode the keys held at a marquee's press pick. */
export const marqueeMode = (event: { altKey: boolean; shiftKey: boolean }): MarqueeMode =>
  event.altKey ? 'subtract' : event.shiftKey ? 'toggle' : 'replace';

/**
 * The selection a marquee leaves: `hits` in place of `previous`, toggled in it (those selected leave, the rest join)
 * or taken from it, each once. Two items are the same where `key` gives them the same value: themselves unless given,
 * which an id is; a part of an element is known by its coordinates.
 */
export const marqueeSelection = <T>(
  previous: Iterable<T>,
  hits: Iterable<T>,
  mode: MarqueeMode,
  key: (item: T) => unknown = (item) => item,
): T[] => {
  const once = (items: Iterable<T>) => [...new Map([...items].map((item) => [key(item), item])).values()];
  const before = once(previous);
  const found = once(hits);
  const held = new Set(before.map(key));
  const swept = new Set(found.map(key));
  switch (mode) {
    case 'toggle':
      return [...before.filter((item) => !swept.has(key(item))), ...found.filter((item) => !held.has(key(item)))];
    case 'subtract':
      return before.filter((item) => !swept.has(key(item)));
    case 'replace':
      return found;
  }
};

/**
 * Whether a convex `polygon` (its corners in order; one point or two is a point or a segment) and `bounds` overlap:
 * no axis of either separates them. Touching edges do not overlap, as two bounds' do not.
 */
export const polygonIntersects = (polygon: readonly Point[], bounds: Bounds): boolean => {
  if (polygon.length === 0) {
    return false;
  }
  const corners: Point[] = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height },
  ];
  const edges = polygon.map((from, index) => {
    const to = polygon[(index + 1) % polygon.length];
    return { x: from.y - to.y, y: to.x - from.x };
  });
  const axes: Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, ...edges.filter((axis) => axis.x !== 0 || axis.y !== 0)];
  const span = (points: readonly Point[], axis: Point) => {
    const along = points.map((point) => point.x * axis.x + point.y * axis.y);
    return { min: Math.min(...along), max: Math.max(...along) };
  };
  return axes.every((axis) => {
    const left = span(polygon, axis);
    const right = span(corners, axis);
    return left.min < right.max && left.max > right.min;
  });
};
