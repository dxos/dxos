//
// Copyright 2026 DXOS.org
//

import { type ExpectStatic, describe, test, vi } from 'vitest';

import { type Bounds, MAJOR_GRID, type ViewNode } from '@dxos/scene';

import { type Camera } from '../model/index.ts';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  animateCamera,
  coverage,
  enterPortal,
  exitPortal,
  fitBounds,
  interpolateCamera,
  portalFrame,
  portalScale,
  retargetCamera,
  sceneToScreen,
  screenToScene,
  zoomAt,
} from './camera.ts';
import { nodeBounds } from './shapes.ts';

const viewport = { width: 800, height: 600 };

const portal: ViewNode = {
  kind: 'view',
  id: 'p',
  z: 'V',
  center: { x: 640, y: 620 },
  size: { width: 480, height: 300 },
  scene: 'child',
};

const child: Bounds = { x: -20, y: 40, width: 1600, height: 1000 };

const expectCamera = (expect: ExpectStatic, actual: Camera, expected: Camera) => {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
  expect(actual.zoom).toBeCloseTo(expected.zoom, 6);
};

describe('camera', () => {
  test('scene ↔ screen round-trips', ({ expect }) => {
    const camera = { x: 120, y: -40, zoom: 1.75 };
    const point = { x: 333, y: -12 };
    const back = screenToScene(camera, sceneToScreen(camera, point));
    expect(back.x).toBeCloseTo(point.x);
    expect(back.y).toBeCloseTo(point.y);
  });

  test('zoomAt keeps the point under the cursor fixed and clamps', ({ expect }) => {
    const camera = { x: 10, y: 20, zoom: 1 };
    const screen = { x: 300, y: 200 };
    const anchor = screenToScene(camera, screen);
    const zoomed = zoomAt(camera, screen, 2.5);
    const after = screenToScene(zoomed, screen);
    expect(after.x).toBeCloseTo(anchor.x);
    expect(after.y).toBeCloseTo(anchor.y);
    expect(zoomAt(camera, screen, 1000).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(camera, screen, 0).zoom).toBe(MIN_ZOOM);
  });

  test('fitBounds centres the bounds and fills the viewport', ({ expect }) => {
    const bounds = { x: 100, y: 100, width: 400, height: 100 };
    const camera = fitBounds(bounds, viewport, 0);
    expect(camera.zoom).toBeCloseTo(2);
    const centre = sceneToScreen(camera, { x: 300, y: 150 });
    expect(centre.x).toBeCloseTo(400);
    expect(centre.y).toBeCloseTo(300);
    expect(coverage(camera, bounds, viewport)).toBeCloseTo((800 * 200) / (800 * 600));
  });

  test('fitBounds stops at maxZoom and still centres the bounds', ({ expect }) => {
    const bounds = { x: 100, y: 100, width: 400, height: 100 };
    const camera = fitBounds(bounds, viewport, 0, 1);
    expect(camera.zoom).toBe(1);
    const centre = sceneToScreen(camera, { x: 300, y: 150 });
    expect(centre.x).toBeCloseTo(400);
    expect(centre.y).toBeCloseTo(300);
  });

  test('exitPortal ∘ enterPortal is the identity', ({ expect }) => {
    const camera = { x: -300, y: -450, zoom: 1.3 };
    expectCamera(expect, exitPortal(enterPortal(camera, portal, child), portal, child), camera);
  });

  test('enterPortal keeps a child point on the same screen pixel', ({ expect }) => {
    const camera = { x: -300, y: -450, zoom: 1.3 };
    const inner = enterPortal(camera, portal, child);
    // The child's top-left corner sits at the portal's top-left in parent space.
    const parentPoint = { x: portal.center.x - portal.size.width / 2, y: portal.center.y - portal.size.height / 2 };
    const outer = sceneToScreen(camera, parentPoint);
    const nested = sceneToScreen(inner, { x: child.x, y: child.y });
    expect(nested.x).toBeCloseTo(outer.x);
    expect(nested.y).toBeCloseTo(outer.y);
  });

  test('coverage is 0 for an empty viewport and off-screen bounds', ({ expect }) => {
    const camera = { x: 0, y: 0, zoom: 1 };
    expect(coverage(camera, { x: 0, y: 0, width: 10, height: 10 }, { width: 0, height: 0 })).toBe(0);
    expect(coverage(camera, { x: -100, y: -100, width: 10, height: 10 }, viewport)).toBe(0);
  });

  test("portalFrame centres the child in the smallest region of the portal's proportions that holds it", ({
    expect,
  }) => {
    const frame = portalFrame(portal, child);
    const { width, height } = nodeBounds(portal);
    // The portal's proportions, just large enough for the child on its tighter axis.
    expect(frame.width / frame.height).toBeCloseTo(width / height);
    expect(Math.max(child.width / frame.width, child.height / frame.height)).toBeCloseTo(1);
    // Centred on the child.
    expect(frame.x + frame.width / 2).toBeCloseTo(child.x + child.width / 2);
    expect(frame.y + frame.height / 2).toBeCloseTo(child.y + child.height / 2);
    // A frame is its own frame, so drilling in and out is stable.
    expect(portalFrame(portal, frame)).toEqual(frame);
  });

  test("a portal with a frame shows exactly that region, whatever the child holds: a placed composite's scale", ({
    expect,
  }) => {
    const region = { x: -60, y: -37.5, width: 240, height: 150 };
    const placed: ViewNode = { ...portal, frame: region };
    expect(portalFrame(placed, child)).toEqual(region);
    expect(portalFrame(placed, undefined)).toEqual(region);
    // 480 px of portal over 240 of region: the composite draws at twice its own size.
    expect(portalScale(placed, portalFrame(placed, child))).toBe(2);
  });

  test("a small or empty child is never magnified: the frame is at least the portal's own box", ({ expect }) => {
    const { width, height } = nodeBounds(portal);
    const small = portalFrame(portal, { x: 64, y: 64, width: 128, height: 128 });
    expect([small.width, small.height]).toEqual([width, height]);
    expect(small.x + small.width / 2).toBe(128);
    const empty = portalFrame(portal, undefined);
    expect(empty).toEqual({ x: -width / 2, y: -height / 2, width, height });
    // So a shape inside keeps its size through the drill-in: entering maps the zoom one to one.
    const camera = { x: 0, y: 0, zoom: 0.79 };
    expect(enterPortal(camera, portal, empty).zoom).toBeCloseTo(0.79);
  });

  test("in grid mode the frame scales by a power of 4 and its grid lines land on the parent's", ({ expect }) => {
    const square: ViewNode = { ...portal, center: { x: 144, y: 144 }, size: { width: 288, height: 288 } };
    // A child just over twice the portal's width: centred, its origin would map 6 px off the parent's 12 px grid.
    const content = { x: 0, y: 0, width: 624, height: 288 };
    const frame = portalFrame(square, content, 'grid');
    expect(frame.width).toBe(288 * 4);
    expect(frame.x).toBe(-240);
    // The child's origin, and so each of its major lines, maps onto a parent grid line, with the content still inside.
    const placed = [
      { portal: square, content },
      { portal: { ...square, center: { x: 150, y: -30 } }, content: { x: 7, y: -101, width: 900, height: 333 } },
      { portal: { ...square, size: { width: 300, height: 180 } }, content: { x: -13, y: 5, width: 290, height: 170 } },
    ];
    for (const { portal: node, content: bounds } of placed) {
      const region = portalFrame(node, bounds, 'grid');
      const factor = region.width / nodeBounds(node).width;
      expect(Math.log(factor) / Math.log(4)).toBeCloseTo(Math.round(Math.log(factor) / Math.log(4)));
      const origin = { x: nodeBounds(node).x - region.x / factor, y: nodeBounds(node).y - region.y / factor };
      const pitch = MAJOR_GRID / factor;
      expect(Math.abs(Math.round(origin.x / pitch) * pitch - origin.x)).toBeLessThan(1e-9);
      expect(Math.abs(Math.round(origin.y / pitch) * pitch - origin.y)).toBeLessThan(1e-9);
      expect(region.x).toBeLessThanOrEqual(bounds.x);
      expect(region.x + region.width).toBeGreaterThanOrEqual(bounds.x + bounds.width);
      expect(region.y).toBeLessThanOrEqual(bounds.y);
      expect(region.y + region.height).toBeGreaterThanOrEqual(bounds.y + bounds.height);
      // A frame is its own frame here too.
      expect(portalFrame(node, region, 'grid')).toEqual(region);
    }
  });

  test('interpolateCamera starts and ends on its cameras and zooms monotonically between them', ({ expect }) => {
    const from = fitBounds({ x: 0, y: 0, width: 160, height: 90 }, viewport);
    const to = fitBounds({ x: -480, y: -270, width: 1120, height: 630 }, viewport);
    const interpolate = interpolateCamera(from, to, viewport);
    expectCamera(expect, interpolate(0), from);
    expectCamera(expect, interpolate(1), to);
    const zooms = [0, 0.25, 0.5, 0.75, 1].map((t) => interpolate(t).zoom);
    zooms.slice(1).forEach((zoom, index) => expect(zoom).toBeLessThan(zooms[index]));
    expect(interpolate.duration).toBeGreaterThan(0);
  });
  test('retargetCamera leaves at the given speed and comes to rest on the new target without overshooting', ({
    expect,
  }) => {
    const from = { x: 0, y: 0, zoom: 1.2 };
    const to = zoomAt(from, { x: 400, y: 300 }, 1.5625);
    // Zooming in at 0.001 ln-width per ms (the visible width shrinking), as a zoom step under way does.
    const velocity = [0, 0, -0.001] as const;
    const curve = retargetCamera(from, velocity, to, viewport, 250);
    expectCamera(expect, curve(0), from);
    expectCamera(expect, curve(1), to);
    const step = 0.001;
    const leaving = (Math.log(viewport.width / curve(step).zoom) - Math.log(viewport.width / from.zoom)) / (step * 250);
    expect(leaving).toBeCloseTo(-0.001, 4);
    const zooms = [0, 0.25, 0.5, 0.75, 0.9, 1].map((t) => curve(t).zoom);
    zooms.slice(1).forEach((zoom, index) => expect(zoom).toBeGreaterThanOrEqual(zooms[index]));
    expect(Math.max(...zooms)).toBeLessThanOrEqual(to.zoom + 1e-9);
  });

  test('retargetCamera holds its speed back rather than overshoot a near target', ({ expect }) => {
    const from = { x: 0, y: 0, zoom: 1 };
    const to = zoomAt(from, { x: 400, y: 300 }, 1.01);
    const curve = retargetCamera(from, [0, 0, -0.01], to, viewport, 250);
    const zooms = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map((t) => curve(t).zoom);
    expect(Math.max(...zooms)).toBeLessThanOrEqual(to.zoom + 1e-9);
    expectCamera(expect, curve(1), to);
  });

  test('animateCamera over no time lands on the target at the next frame, even from a move under way', ({ expect }) => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    try {
      const from = { x: 0, y: 0, zoom: 1 };
      const to = { x: -200, y: 100, zoom: 2 };
      const applied: Camera[] = [];
      let done = false;
      animateCamera(
        from,
        to,
        viewport,
        (camera) => applied.push(camera),
        () => (done = true),
        0,
        [0.5, 0.5, 0.01],
      );
      // A frame stamped when the animation started, as one already under way is.
      frames.shift()?.(performance.now() - 5);
      expect(done).toBe(true);
      expect(applied).toHaveLength(1);
      expectCamera(expect, applied[0], to);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('animateCamera on a straight path between views of one zoom keeps that zoom, where an arc zooms out', ({
    expect,
  }) => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    try {
      const from = { x: 0, y: 0, zoom: 1 };
      const to = { x: -4000, y: 0, zoom: 1 };
      const zoomsOf = (path: 'arc' | 'straight') => {
        const applied: Camera[] = [];
        const start = performance.now();
        animateCamera(from, to, viewport, (camera) => applied.push(camera), undefined, 400, undefined, path);
        for (let elapsed = 0; elapsed <= 400; elapsed += 50) {
          frames.shift()?.(start + elapsed);
        }
        frames.length = 0;
        return applied.map((camera) => camera.zoom);
      };
      expect(Math.min(...zoomsOf('arc'))).toBeLessThan(0.9);
      for (const zoom of zoomsOf('straight')) {
        expect(zoom).toBeCloseTo(1, 6);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
