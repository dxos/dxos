//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Camera, sceneToScreen } from '@dxos/react-ui-canvas';
import { type Scene } from '@dxos/scene';

import { camera2D } from './camera2d.ts';

const AUTHORED: Camera = { x: 0, y: 0, zoom: 1 };

const SIZE = { width: 800, height: 600 };

const document: Scene.SceneDocument = {
  scenes: [{ id: 's', dim: '2d', layout: 'root', camera: { center: { x: 0, y: 0 }, zoom: 1 } }],
  layouts: [
    {
      id: 'root',
      dim: '2d',
      elements: {
        a: { id: 'a', kind: 'rect', center: { x: 100, y: 100 }, size: { width: 100, height: 100 } },
        b: { id: 'b', kind: 'rect', center: { x: 300, y: 200 }, size: { width: 100, height: 100 } },
      },
    },
    { id: 'empty', dim: '2d', elements: {} },
  ],
  models: [{ id: 'm', dim: '2d', objects: {} }],
};

describe('camera2D', () => {
  test('fit centres the open layout and never zooms past true size', () => {
    const fitted = camera2D.fit(AUTHORED, document, 'root', SIZE);
    expect(fitted.zoom).toBe(1);
    expect(sceneToScreen(fitted, { x: 200, y: 150 })).toEqual({ x: 400, y: 300 });
    const small = camera2D.fit(AUTHORED, document, 'root', { width: 200, height: 150 });
    expect(small.zoom).toBeCloseTo(2 / 3);
    const centre = sceneToScreen(small, { x: 200, y: 150 });
    expect(centre.x).toBeCloseTo(100);
    expect(centre.y).toBeCloseTo(75);
  });

  test('reset keeps the authored zoom and centres the content; an empty layout keeps the authored camera', () => {
    const authored = { x: 0, y: 0, zoom: 2 };
    const reset = camera2D.reset(authored, document, 'root', SIZE);
    expect(reset.zoom).toBe(2);
    expect(sceneToScreen(reset, { x: 200, y: 150 })).toEqual({ x: 400, y: 300 });
    expect(camera2D.reset(authored, document, 'empty', SIZE)).toEqual(authored);
    expect(camera2D.fit(authored, document, 'empty', SIZE)).toEqual(authored);
  });

  test('zoom below 1 moves closer about the centre, and percent is the zoom against the authored', () => {
    const closer = camera2D.zoom(AUTHORED, 0.5, SIZE);
    expect(closer.zoom).toBe(2);
    expect(sceneToScreen(closer, { x: 400, y: 300 })).toEqual({ x: 400, y: 300 });
    expect(camera2D.percent(closer, AUTHORED)).toBe(200);
    expect(camera2D.percent(camera2D.zoom(AUTHORED, 4, SIZE), AUTHORED)).toBe(25);
  });
});
