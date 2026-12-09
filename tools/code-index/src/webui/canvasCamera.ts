//
// Copyright 2026 DXOS.org
//

/** Where the canvas is looked at from: content point `p` is drawn at screen `p * scale + (x, y)`. */
export type Camera = { readonly scale: number; readonly x: number; readonly y: number };

export type Size = { readonly width: number; readonly height: number };

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export const MIN_SCALE = 0.2;
export const MAX_SCALE = 2;

/** The gap kept between the content and the viewport's edge when fitting or revealing. */
const MARGIN = 16;

export const initialCamera: Camera = { scale: 1, x: MARGIN, y: MARGIN };

const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** Zooms by `factor` about a screen point, so the content under the point stays under it. */
export const zoomAt = (camera: Camera, point: { x: number; y: number }, factor: number): Camera => {
  const scale = clampScale(camera.scale * factor);
  const ratio = scale / camera.scale;
  return { scale, x: point.x - (point.x - camera.x) * ratio, y: point.y - (point.y - camera.y) * ratio };
};

export const pan = (camera: Camera, dx: number, dy: number): Camera => ({
  ...camera,
  x: camera.x + dx,
  y: camera.y + dy,
});

/** The camera that shows the whole content, never zoomed in past 1: fitting is for getting an overview. */
export const fit = (content: Size, viewport: Size): Camera => {
  const scale = clampScale(
    Math.min(1, (viewport.width - 2 * MARGIN) / content.width, (viewport.height - 2 * MARGIN) / content.height),
  );
  return { scale, x: MARGIN, y: MARGIN };
};

const visible = (camera: Camera, rect: Rect, viewport: Size): boolean =>
  rect.x * camera.scale + camera.x >= 0 &&
  rect.y * camera.scale + camera.y >= 0 &&
  (rect.x + rect.width) * camera.scale + camera.x <= viewport.width &&
  (rect.y + rect.height) * camera.scale + camera.y <= viewport.height;

/**
 * Brings a card into view: unchanged if it is already in view; otherwise zoomed out (never in) until
 * the whole content fits, and then panned the least that puts the card's top-left corner in view.
 */
export const reveal = (camera: Camera, rect: Rect, content: Size, viewport: Size): Camera => {
  if (visible(camera, rect, viewport)) {
    return camera;
  }
  const fitted = fit(content, viewport);
  const scale = Math.min(camera.scale, fitted.scale);
  const zoomed = scale === camera.scale ? camera : { ...fitted, scale };
  if (visible(zoomed, rect, viewport)) {
    return zoomed;
  }
  // Still out of view at the smallest scale: pan so the card sits at the margin, edge nearest first.
  const left = rect.x * scale + zoomed.x;
  const top = rect.y * scale + zoomed.y;
  const right = (rect.x + rect.width) * scale + zoomed.x;
  const bottom = (rect.y + rect.height) * scale + zoomed.y;
  const dx =
    left < 0 ? MARGIN - left : right > viewport.width ? Math.max(viewport.width - MARGIN - right, MARGIN - left) : 0;
  const dy =
    top < 0 ? MARGIN - top : bottom > viewport.height ? Math.max(viewport.height - MARGIN - bottom, MARGIN - top) : 0;
  return pan(zoomed, dx, dy);
};
