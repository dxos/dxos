//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { camera3D } from './camera3d.ts';

const CAMERA: Scene.Camera3D = {
  target: { x: 0, y: 0, z: 0 },
  yaw: 0,
  pitch: 30,
  distance: 10,
  fov: 0.8,
  projection: 'perspective',
};

const SIZE = { width: 800, height: 600 };

const document: Scene.SceneDocument = {
  scenes: [{ id: 's', dim: '3d', layout: 'root', camera: CAMERA }],
  layouts: [
    {
      id: 'root',
      dim: '3d',
      elements: {
        a: { id: 'a', kind: 'cube', center: { x: 10, y: 0, z: 0 } },
        b: { id: 'b', kind: 'cube', center: { x: 12, y: 0, z: 0 } },
      },
    },
  ],
  models: [{ id: 'm', dim: '3d', objects: {} }],
};

describe('camera3D', () => {
  test('fit frames the open layout and zoom keeps the angle', () => {
    const fitted = camera3D.fit(CAMERA, document, 'root', { width: 800, height: 600 });
    expect(fitted.target.x).toBeCloseTo(11);
    expect(fitted.yaw).toBe(CAMERA.yaw);
    expect(camera3D.zoom(CAMERA, 2, SIZE).distance).toBeCloseTo(20);
    expect(camera3D.percent(camera3D.zoom(CAMERA, 0.5, SIZE), CAMERA)).toBe(200);
  });

  test('reset keeps the authored view and its distance, looking at the middle of the content', () => {
    const reset = camera3D.reset(CAMERA, document, 'root', { width: 800, height: 600 });
    expect(reset).toEqual({ ...CAMERA, target: { x: 11, y: 0, z: 0 } });
  });
});
