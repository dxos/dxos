//
// Copyright 2026 DXOS.org
//

/** Screen px within which a moved shape is held on the line or cell it would snap to: a detent, not a jump. */
export const DETENT_PX = 8;

/** `value` held on `snapped` while within `detent` of it, otherwise left where it is. */
export const detentOf = (value: number, snapped: number, detent: number): number =>
  Math.abs(snapped - value) <= detent ? snapped : value;

/** `value` on the nearest whole `step`; a zero step leaves it. */
export const snapTo = (value: number, step: number): number => (step > 0 ? Math.round(value / step) * step : value);

/**
 * `size` as the nearest whole number of steps, never under `min` nor over `max`. A limit off the grid is taken to the
 * step inside it; with no whole step between the two, the size is only held within them.
 */
export const snapSize = (size: number, step: number, min: number, max = Infinity): number => {
  if (step <= 0) {
    return size;
  }
  const least = Math.max(1, Math.ceil(min / step)) * step;
  const most = Math.floor(max / step) * step;
  return least > most ? Math.min(Math.max(size, min), max) : Math.min(Math.max(snapTo(size, step), least), most);
};

/**
 * Where a dragged value shows while snapping is on: it follows the pointer, held on a whole `step` while within `detent`
 * of one, but never more than a quarter step, so on a fine grid the pointer still moves between lines; the release lands
 * it with {@link snapTo}.
 */
export const magnetTo = (value: number, step: number, detent: number): number =>
  detentOf(value, snapTo(value, step), Math.min(detent, step / 4));

/** The stop whose `delta` is nearest `value`, if within `detent`: object snapping picks the closest face it can reach. */
export const nearestStop = <T extends { delta: number }>(
  value: number,
  stops: readonly T[],
  detent: number,
): T | undefined =>
  stops.reduce<T | undefined>((best, stop) => {
    const gap = Math.abs(stop.delta - value);
    return gap <= detent && (!best || gap < Math.abs(best.delta - value)) ? stop : best;
  }, undefined);
