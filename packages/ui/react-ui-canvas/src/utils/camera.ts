//
// Copyright 2026 DXOS.org
//

//
// Camera math (docs/DESIGN.md §5): per-scene coordinates, one CSS transform for the camera, and the
// portal mapping that lets a camera be re-expressed in a child scene's space so drill-in is seamless.
//

import { interpolateZoom } from 'd3';

import {
  type Bounds,
  MAJOR_GRID,
  MAJOR_GRID_RATIO,
  type Node,
  type Point,
  type Scene,
  type Size,
  nodeFrame,
} from '@dxos/scene';

import { type Camera } from '../model/index.ts';
import { nodeBounds } from './shapes.ts';

export const MIN_ZOOM = 1 / 32;
export const MAX_ZOOM = 32;

/** True size: one scene px is one screen px, at every level. Fit never zooms past it. */
export const NOMINAL_ZOOM = 1;

export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export const sceneToScreen = (camera: Camera, point: Point): Point => ({
  x: (point.x + camera.x) * camera.zoom,
  y: (point.y + camera.y) * camera.zoom,
});

export const screenToScene = (camera: Camera, point: Point): Point => ({
  x: point.x / camera.zoom - camera.x,
  y: point.y / camera.zoom - camera.y,
});

/** Change zoom while keeping the scene point under `screen` fixed. */
export const zoomAt = (camera: Camera, screen: Point, zoom: number): Camera => {
  const clamped = clampZoom(zoom);
  const anchor = screenToScene(camera, screen);
  return { zoom: clamped, x: screen.x / clamped - anchor.x, y: screen.y / clamped - anchor.y };
};

export const panBy = (camera: Camera, delta: Point): Camera => ({
  ...camera,
  x: camera.x + delta.x,
  y: camera.y + delta.y,
});

export const cameraTransform = (camera: Camera) => `scale(${camera.zoom}) translate(${camera.x}px, ${camera.y}px)`;

export const boundsCenter = (bounds: Bounds): Point => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});

export const screenBounds = (camera: Camera, bounds: Bounds): Bounds => {
  const origin = sceneToScreen(camera, bounds);
  return { ...origin, width: bounds.width * camera.zoom, height: bounds.height * camera.zoom };
};

/**
 * Camera that centres `bounds` in the viewport at the largest zoom that fits it with `inset` px around,
 * never above `maxZoom` (a small region is centred rather than blown up past it).
 */
export const fitBounds = (bounds: Bounds, viewport: Size, inset = 0, maxZoom = MAX_ZOOM): Camera => {
  const zoom = clampZoom(
    Math.min(maxZoom, viewport.width / (bounds.width + 2 * inset), viewport.height / (bounds.height + 2 * inset)),
  );
  return {
    zoom,
    x: viewport.width / (2 * zoom) - (bounds.x + bounds.width / 2),
    y: viewport.height / (2 * zoom) - (bounds.y + bounds.height / 2),
  };
};

/** Uniform scale that maps a child-space region into the portal node (letterboxed). */
export const portalScale = (portal: Node, region: Bounds) => {
  const { width, height } = nodeBounds(portal);
  return Math.min(width / region.width, height / region.height);
};

/**
 * The frame a portal gives its child: the child-space region, of the portal's proportions, that maps onto
 * the portal's box. It is the child's content (`child`) centred in the smallest such region that holds it,
 * and never smaller than the box itself, so the preview shrinks a large scene to fit but never magnifies a
 * small one. Every scene keeps its own scale: the frame only says where the child sits under the portal,
 * and entering it maps the camera through the frame, so a shape is the same size at the same zoom on any
 * level. An empty child is the box itself, centred on its origin. A portal with a `frame` (a placed composite at its
 * scale) shows that region instead.
 */
export const portalFrame = (portal: Node, child: Bounds | undefined, scale: Scene.ViewScale = 'fit'): Bounds => {
  const fixed = nodeFrame(portal);
  if (fixed) {
    return fixed;
  }
  const box = nodeBounds(portal);
  const content = child ?? { x: 0, y: 0, width: 0, height: 0 };
  const fit = Math.max(1, content.width / box.width, content.height / box.height);
  const centred = (factor: number): Bounds => ({
    x: content.x + (content.width - box.width * factor) / 2,
    y: content.y + (content.height - box.height * factor) / 2,
    width: box.width * factor,
    height: box.height * factor,
  });
  if (scale === 'fit') {
    return centred(fit);
  }
  // The epsilon keeps an exact power from rounding up a level through floating-point error.
  let factor = MAJOR_GRID_RATIO ** Math.ceil(Math.log(fit) / Math.log(MAJOR_GRID_RATIO) - 1e-9);
  // A larger factor leaves more room around the content, so within a few steps an aligned position fits.
  for (let step = 0; step < 4; step++, factor *= MAJOR_GRID_RATIO) {
    const frame = centred(factor);
    const x = gridAligned(frame.x, content.x + content.width - frame.width, content.x, box.x * factor);
    const y = gridAligned(frame.y, content.y + content.height - frame.height, content.y, box.y * factor);
    if (x !== undefined && y !== undefined) {
      return { ...frame, x, y };
    }
  }
  return centred(factor);
};

/**
 * The frame origin nearest `centre` within [`min`, `max`] whose major grid lines land on the parent's: a child line at
 * `n·MAJOR_GRID` maps to the parent at `portal + (n·MAJOR_GRID − origin) / factor`, a parent line just when the origin
 * is `anchor` (the portal's corner times the factor) plus whole major cells.
 */
const gridAligned = (centre: number, min: number, max: number, anchor: number): number | undefined => {
  const nearest = anchor + MAJOR_GRID * Math.round((centre - anchor) / MAJOR_GRID);
  return [nearest, nearest - MAJOR_GRID, nearest + MAJOR_GRID].find((origin) => origin >= min && origin <= max);
};

/** Child-scene CSS transform inside a portal node whose own origin is the node's top-left. */
export const portalTransform = (portal: Node, frame: Bounds) => {
  const scale = portalScale(portal, frame);
  return `scale(${scale}) translate(${-frame.x}px, ${-frame.y}px)`;
};

/**
 * Re-express a parent-space camera in child-scene space so the swap is visually seamless:
 * screen = (parentPoint + cam) * zoom and parentPoint = portalOrigin + (childPoint - childOrigin) * s.
 */
export const enterPortal = (camera: Camera, portal: Node, child: Bounds): Camera => {
  const scale = portalScale(portal, child);
  const origin = nodeBounds(portal);
  return {
    zoom: camera.zoom * scale,
    x: (origin.x - child.x * scale + camera.x) / scale,
    y: (origin.y - child.y * scale + camera.y) / scale,
  };
};

/** Inverse of `enterPortal`. */
export const exitPortal = (camera: Camera, portal: Node, child: Bounds): Camera => {
  const scale = portalScale(portal, child);
  const origin = nodeBounds(portal);
  return {
    zoom: camera.zoom / scale,
    x: camera.x * scale - origin.x + child.x * scale,
    y: camera.y * scale - origin.y + child.y * scale,
  };
};

/** A portal filling this share of the viewport (on its tighter axis) leaves the rest of its layer fully shown… */
const FADE_START = 0.25;
/** …and this share hides it: zooming into a portal fades out what is around it, and zooming out fades it back. */
const FADE_END = 0.75;

/**
 * The opacity of a layer around a portal, from how much of the viewport the portal fills on its tighter axis:
 * 1 while it is small, falling to 0 as it grows towards filling the view. A wheel zoom, a drill-in and a
 * drill-out all move the camera, so all three fade alike.
 */
export const layerOpacity = (camera: Camera, bounds: Bounds, viewport: Size): number => {
  if (viewport.width === 0 || viewport.height === 0) {
    return 1;
  }
  const fill = Math.min((bounds.width * camera.zoom) / viewport.width, (bounds.height * camera.zoom) / viewport.height);
  return Math.min(1, Math.max(0, (FADE_END - fill) / (FADE_END - FADE_START)));
};

/** Fraction of the viewport covered by the bounds' screen rectangle. */
export const coverage = (camera: Camera, bounds: Bounds, viewport: Size) => {
  if (viewport.width === 0 || viewport.height === 0) {
    return 0;
  }
  const rect = screenBounds(camera, bounds);
  const width = Math.max(0, Math.min(rect.x + rect.width, viewport.width) - Math.max(rect.x, 0));
  const height = Math.max(0, Math.min(rect.y + rect.height, viewport.height) - Math.max(rect.y, 0));
  return (width * height) / (viewport.width * viewport.height);
};

// van Wijk & Nuij: the camera is (centre, visible width) so a zoom-out-then-in trajectory falls out of d3.
const toView = (camera: Camera, viewport: Size): [number, number, number] => [
  viewport.width / (2 * camera.zoom) - camera.x,
  viewport.height / (2 * camera.zoom) - camera.y,
  viewport.width / camera.zoom,
];

const fromView = ([cx, cy, width]: [number, number, number], viewport: Size): Camera => {
  const zoom = viewport.width / width;
  return { zoom, x: viewport.width / (2 * zoom) - cx, y: viewport.height / (2 * zoom) - cy };
};

export const MIN_ANIMATION_MS = 250;
export const MAX_ANIMATION_MS = 800;

/** How long a drill in or out takes, either way, so entering and leaving a scene feel the same. */
export const DRILL_ANIMATION_MS = 1000;

/** Quadratic ease-in-out over `[0, 1]`. */
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * The camera at progress `t` (0–1, un-eased) along the smooth zoom-and-pan path between two cameras; pure, so a
 * frame-by-frame renderer gets the same camera for the same frame. `duration` is the path's natural length in ms.
 */
export const interpolateCamera = (
  from: Camera,
  to: Camera,
  viewport: Size,
): ((t: number) => Camera) & { duration: number } => {
  const interpolate = interpolateZoom(toView(from, viewport), toView(to, viewport));
  return Object.assign((t: number) => fromView(interpolate(t), viewport), { duration: interpolate.duration });
};

/** How fast the camera moves, per ms, in its centre (scene px) and the log of its visible width. */
export type CameraVelocity = readonly [number, number, number];

const STILL: CameraVelocity = [0, 0, 0];

const toLogView = (camera: Camera, viewport: Size): [number, number, number] => {
  const [cx, cy, width] = toView(camera, viewport);
  return [cx, cy, Math.log(width)];
};

/**
 * The camera at progress `t` (0–1) along a curve that leaves `from` at `velocity` and comes to rest on `to` after
 * `duration` ms: a retarget mid-move keeps the camera's speed rather than easing in again. A speed that would carry it
 * past `to` is held back to the most that stops on it.
 */
export const retargetCamera = (
  from: Camera,
  velocity: CameraVelocity,
  to: Camera,
  viewport: Size,
  duration: number,
): ((t: number) => Camera) => {
  const start = toLogView(from, viewport);
  const end = toLogView(to, viewport);
  // A cubic whose tangent leaves at under three times the distance stays monotone, so it cannot overshoot.
  const tangent = start.map((value, index) => {
    const distance = end[index] - value;
    const reach = velocity[index] * duration;
    return Math.sign(reach) === Math.sign(distance) && Math.abs(reach) > 3 * Math.abs(distance) ? 3 * distance : reach;
  });
  return (t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    const [cx, cy, logWidth] = start.map(
      (value, index) =>
        (2 * t3 - 3 * t2 + 1) * value + (t3 - 2 * t2 + t) * tangent[index] + (3 * t2 - 2 * t3) * end[index],
    );
    return fromView([cx, cy, Math.exp(logWidth)], viewport);
  };
};

/** An animation in flight. */
export type CameraAnimation = {
  cancel: () => void;
  /** How fast the camera was moving at the last frame drawn. */
  velocity: () => CameraVelocity;
};

/**
 * The way a camera goes between two views: `arc` zooms out over a long distance and back in, so both ends are seen on
 * the way; `straight` keeps to the zooms of its ends, for a step between neighbours where a zoom out is a flicker.
 */
export type CameraPath = 'arc' | 'straight';

/**
 * Animate between cameras, over `fixedDuration` ms or a time fitted to the distance. Given the `velocity` of a move
 * already under way it carries on at that speed into the new target, so rapid steps read as one motion. A duration of
 * 0 lands on the target at the next frame.
 */
export const animateCamera = (
  from: Camera,
  to: Camera,
  viewport: Size,
  apply: (camera: Camera) => void,
  done?: () => void,
  fixedDuration?: number,
  velocity?: CameraVelocity,
  path: CameraPath = 'arc',
): CameraAnimation => {
  const interpolate = interpolateCamera(from, to, viewport);
  const duration = fixedDuration ?? Math.min(MAX_ANIMATION_MS, Math.max(MIN_ANIMATION_MS, interpolate.duration));
  // A curve from rest is a straight line through the views, which is the path with no zoom of its own.
  const leaving = velocity ?? (path === 'straight' ? STILL : undefined);
  const curve =
    leaving && duration > 0
      ? retargetCamera(from, leaving, to, viewport, duration)
      : (t: number) => interpolate(easeInOut(t));
  const start = performance.now();
  let frame = 0;
  let last: { time: number; view: [number, number, number] } | undefined;
  let speed: CameraVelocity = STILL;
  const tick = (now: number) => {
    // A frame's time can precede `start`; the clamp keeps the progress in [0, 1] and a zero duration out of it.
    const t = duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
    const camera = curve(t);
    const view = toLogView(camera, viewport);
    if (last && now > last.time) {
      const elapsed = now - last.time;
      const [px, py, pw] = last.view;
      speed = [(view[0] - px) / elapsed, (view[1] - py) / elapsed, (view[2] - pw) / elapsed];
    }
    last = { time: now, view };
    apply(camera);
    if (t < 1) {
      frame = requestAnimationFrame(tick);
    } else {
      speed = STILL;
      done?.();
    }
  };
  frame = requestAnimationFrame(tick);
  return { cancel: () => cancelAnimationFrame(frame), velocity: () => speed };
};
