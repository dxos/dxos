//
// Copyright 2026 DXOS.org
//

import { convexHull, polygonIntersects } from '@dxos/react-ui-canvas';
import { type Box } from '@dxos/react-ui-canvas/3d';
import { type Bounds, type Point, type Scene } from '@dxos/scene';

/** A body a marquee can pick: its element, and its bounds in the world. */
export type MarqueeBody = { id: string; box: Box };

/** The eight corners of a box. */
export const boxCorners = ({ min, max }: Box): Scene.Vec3[] =>
  [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => ({ x, y, z }))));

/**
 * The bodies under a marquee: those whose bounds, as the camera shows them, the box swept on screen overlaps. A body's
 * outline is the hull of its bounds' corners on screen, so a sweep past the empty corner of its screen rectangle misses
 * it; a corner behind the camera has no place on screen and is left out.
 */
export const marqueeHits = (
  bodies: readonly MarqueeBody[],
  marquee: Bounds,
  toScreen: (point: Scene.Vec3) => Point | undefined,
): string[] =>
  bodies.flatMap(({ id, box }) => {
    const corners = boxCorners(box).flatMap((corner) => toScreen(corner) ?? []);
    return polygonIntersects(corners.length > 2 ? convexHull(corners) : corners, marquee) ? [id] : [];
  });
