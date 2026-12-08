//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Camera, MAX_SCALE, MIN_SCALE, fit, initialCamera, reveal, zoomAt } from './canvasCamera.ts';

/** Where a content point is drawn on screen. */
const toScreen = (camera: Camera, point: { x: number; y: number }) => ({
  x: point.x * camera.scale + camera.x,
  y: point.y * camera.scale + camera.y,
});

describe('canvasCamera', () => {
  test('zooming keeps the content under the cursor under it', ({ expect }) => {
    const camera: Camera = { scale: 1, x: 40, y: 10 };
    const cursor = { x: 300, y: 200 };
    const under = { x: (cursor.x - camera.x) / camera.scale, y: (cursor.y - camera.y) / camera.scale };
    const zoomed = zoomAt(camera, cursor, 1.5);
    expect(zoomed.scale).toBe(1.5);
    expect(toScreen(zoomed, under)).toEqual(cursor);
  });

  test('zoom stays within its bounds', ({ expect }) => {
    expect(zoomAt(initialCamera, { x: 0, y: 0 }, 100).scale).toBe(MAX_SCALE);
    expect(zoomAt(initialCamera, { x: 0, y: 0 }, 0.001).scale).toBe(MIN_SCALE);
  });

  test('fitting zooms out to show the content, and never zooms in', ({ expect }) => {
    expect(fit({ width: 2000, height: 400 }, { width: 1032, height: 800 }).scale).toBe(0.5);
    expect(fit({ width: 100, height: 100 }, { width: 1000, height: 800 }).scale).toBe(1);
  });

  test('a card in view leaves the camera alone', ({ expect }) => {
    const card = { x: 0, y: 0, width: 480, height: 300 };
    expect(reveal(initialCamera, card, { width: 480, height: 300 }, { width: 1000, height: 800 })).toBe(initialCamera);
  });

  test('a card added past the edge zooms out until the content fits', ({ expect }) => {
    const card = { x: 1088, y: 0, width: 480, height: 300 };
    const camera = reveal(initialCamera, card, { width: 1568, height: 300 }, { width: 816, height: 600 });
    expect(camera.scale).toBe(0.5);
    const right = toScreen(camera, { x: card.x + card.width, y: 0 });
    expect(right.x).toBeLessThanOrEqual(816);
  });

  test('a card still out of view at the smallest scale is panned to', ({ expect }) => {
    const card = { x: 20000, y: 0, width: 480, height: 300 };
    const camera = reveal(initialCamera, card, { width: 20480, height: 300 }, { width: 800, height: 600 });
    expect(camera.scale).toBe(MIN_SCALE);
    const left = toScreen(camera, card);
    expect(left.x).toBeGreaterThanOrEqual(0);
    expect(toScreen(camera, { x: card.x + card.width, y: 0 }).x).toBeLessThanOrEqual(800);
  });
});
