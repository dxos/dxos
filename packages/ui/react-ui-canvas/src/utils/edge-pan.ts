//
// Copyright 2026 DXOS.org
//

import { type Point } from '@dxos/scene';

/** Screen px in from the canvas's edge within which a drag pans the canvas. */
export const EDGE_PAN_ZONE = 48;

/** Screen px a frame the canvas pans at with the pointer on (or past) its edge. */
export const EDGE_PAN_SPEED = 16;

/** Ms over which the pan ramps up once the pointer reaches the zone, so a drag that only passes the edge barely pans. */
export const EDGE_PAN_RAMP_MS = 300;

type Rect = { left: number; top: number; width: number; height: number };

/**
 * Screen px a frame the canvas pans toward the edge `point` is near, each axis zero outside the zone and growing
 * with the square of the depth into it (as pragmatic-drag-and-drop's auto-scroll does), to the full speed at the edge.
 */
export const edgeVelocity = (rect: Rect, point: Point): Point => {
  const axis = (value: number, start: number, size: number): number => {
    // A small canvas keeps a middle that does not pan.
    const zone = Math.min(EDGE_PAN_ZONE, size / 4);
    const speed = (inset: number) => EDGE_PAN_SPEED * Math.min(1, (zone - inset) / zone) ** 2;
    const [near, far] = [value - start, start + size - value];
    return near < zone ? -speed(near) : far < zone ? speed(far) : 0;
  };
  return { x: axis(point.x, rect.left, rect.width), y: axis(point.y, rect.top, rect.height) };
};
