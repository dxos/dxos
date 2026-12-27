//
// Copyright 2026 DXOS.org
//

//
// Resize geometry as a pure function of the start frame, the handle and the pointer offset, so the
// view only feeds it the drag and applies one `resizeTo` edit.
//

import { type Bounds, type Point, type Size } from '@dxos/scene';

import { type Handle } from '../engine/index.ts';

export type ResizeOptions = {
  minSize: Size;
  maxSize?: Size;
  /** Both edges of a moved axis move by the same amount, so the centre stays put (Alt-drag). */
  symmetric?: boolean;
  /** Width and height scale together, so the frame keeps its aspect ratio (Shift-drag). */
  proportional?: boolean;
  /** Snaps a moving edge; the fixed edge (or the centre when symmetric) never moves. */
  snap?: (value: number) => number;
};

const identity = (value: number) => value;

/** Resize by a handle: the moving edges land on `snap`, the opposite edges stay put, sizes clamp to the limits. */
export const resizeBounds = (
  start: Bounds,
  handle: Handle,
  delta: Point,
  { minSize, maxSize, symmetric = false, proportional = false, snap = identity }: ResizeOptions,
): Bounds => {
  if (proportional && start.width > 0 && start.height > 0) {
    return resizeProportional(start, handle, delta, { minSize, maxSize, symmetric, snap });
  }
  const horizontal = resizeAxis(
    { origin: start.x, length: start.width },
    { start: handle.includes('w'), end: handle.includes('e') },
    delta.x,
    { min: minSize.width, max: maxSize?.width, symmetric, snap },
  );
  const vertical = resizeAxis(
    { origin: start.y, length: start.height },
    { start: handle.includes('n'), end: handle.includes('s') },
    delta.y,
    { min: minSize.height, max: maxSize?.height, symmetric, snap },
  );
  return { x: horizontal.origin, y: vertical.origin, width: horizontal.length, height: vertical.length };
};

/**
 * Both axes by one scale: a corner follows whichever axis changes scale more, so it stays at or past the pointer, an edge
 * its own axis. The axis no handle moves grows about its centre, and the scale clamps so neither side passes its limits.
 */
const resizeProportional = (
  start: Bounds,
  handle: Handle,
  delta: Point,
  {
    minSize,
    maxSize,
    symmetric,
    snap,
  }: Required<Omit<ResizeOptions, 'maxSize' | 'proportional'>> & Pick<ResizeOptions, 'maxSize'>,
): Bounds => {
  const free = resizeBounds(start, handle, delta, {
    minSize: { width: 0, height: 0 },
    symmetric,
    snap,
  });
  const scaleX = free.width / start.width;
  const scaleY = free.height / start.height;
  const horizontal = handle.includes('w') || handle.includes('e');
  const vertical = handle.includes('n') || handle.includes('s');
  const wanted =
    horizontal && vertical
      ? Math.abs(scaleX - 1) >= Math.abs(scaleY - 1)
        ? scaleX
        : scaleY
      : horizontal
        ? scaleX
        : scaleY;
  const lowest = Math.max(minSize.width / start.width, minSize.height / start.height);
  const highest = Math.min((maxSize?.width ?? Infinity) / start.width, (maxSize?.height ?? Infinity) / start.height);
  const scale = Math.min(Math.max(wanted, lowest), highest);
  const width = start.width * scale;
  const height = start.height * scale;
  const place = (origin: number, length: number, next: number, start: boolean, end: boolean): number =>
    symmetric || (!start && !end) ? origin + (length - next) / 2 : start ? origin + length - next : origin;
  return {
    x: place(start.x, start.width, width, handle.includes('w'), handle.includes('e')),
    y: place(start.y, start.height, height, handle.includes('n'), handle.includes('s')),
    width,
    height,
  };
};

type Axis = { origin: number; length: number };
type AxisOptions = { min: number; max?: number; symmetric: boolean; snap: (value: number) => number };

const resizeAxis = (
  axis: Axis,
  moving: { start: boolean; end: boolean },
  delta: number,
  { min, max, symmetric, snap }: AxisOptions,
): Axis => {
  if (!moving.start && !moving.end) {
    return axis;
  }
  const center = axis.origin + axis.length / 2;
  let start = axis.origin;
  let end = axis.origin + axis.length;
  if (moving.end) {
    end = snap(end + delta);
  }
  if (moving.start) {
    start = snap(start + delta);
  }
  if (symmetric) {
    const half = moving.end ? end - center : center - start;
    const length = clamp(2 * half, min, max);
    return { origin: center - length / 2, length };
  }
  const length = clamp(end - start, min, max);
  return moving.start ? { origin: end - length, length } : { origin: start, length };
};

const clamp = (value: number, min: number, max: number | undefined): number =>
  Math.min(Math.max(value, min), max ?? Infinity);

/** Where a handle sits on a frame: a corner, or the middle of an edge. */
export const handlePoint = (bounds: Bounds, handle: Handle): Point => {
  const x = handle.includes('w')
    ? bounds.x
    : handle.includes('e')
      ? bounds.x + bounds.width
      : bounds.x + bounds.width / 2;
  const y = handle.includes('n')
    ? bounds.y
    : handle.includes('s')
      ? bounds.y + bounds.height
      : bounds.y + bounds.height / 2;
  return { x, y };
};
