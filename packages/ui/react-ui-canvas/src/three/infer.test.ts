//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene as Model } from '@dxos/scene';

import { inferAlong, meshPoints } from './infer.ts';

// A view straight down the z axis, a unit to 100 pixels: a point's x and y are where it is on screen.
const toScreen = ({ x, y }: Model.Vec3) => ({ x: x * 100, y: -y * 100 });
const UP = { x: 0, y: 1, z: 0 };
const ORIGIN = { x: 0, y: 0, z: 0 };

describe('meshPoints', () => {
  test('a pyramid offers its four base corners and its apex, and no point of its box', () => {
    // A square base at y 0 and an apex at y 2, each triangle counter-clockwise seen from outside.
    const mesh = {
      positions: Float32Array.from([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1, 0, 2, 0]),
      indices: Uint32Array.from([0, 1, 2, 0, 2, 3, 0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0]),
    };
    const points = meshPoints(mesh);
    expect(points).toHaveLength(5);
    expect(points).toContainEqual({ x: 0, y: 2, z: 0 });
    expect(points).toContainEqual({ x: 1, y: 0, z: 1 });
    expect(points).not.toContainEqual({ x: 1, y: 2, z: 1 });
    expect(points).not.toContainEqual({ x: 1, y: 1, z: 1 });
  });
});

describe('inferAlong', () => {
  const points = [
    { x: 3, y: 3, z: 0 },
    { x: 3.05, y: 1, z: 0 },
  ];

  test('the point nearest the pointer within the radius is projected onto the direction', () => {
    const inferred = inferAlong({
      points,
      screen: { x: 304, y: -297 },
      toScreen,
      origin: ORIGIN,
      direction: UP,
      radius: 8,
    });
    expect(inferred).toEqual({ point: points[0], along: 3 });
  });

  test('no point within the radius infers nothing, so the drag follows the pointer again', () => {
    expect(
      inferAlong({ points, screen: { x: 320, y: -300 }, toScreen, origin: ORIGIN, direction: UP, radius: 8 }),
    ).toBeUndefined();
  });

  test('of two points within the radius, the nearer on screen is taken', () => {
    const inferred = inferAlong({
      points: [
        { x: 0, y: 2, z: 0 },
        { x: 0.04, y: 2, z: 0 },
      ],
      screen: { x: 3, y: -200 },
      toScreen,
      origin: ORIGIN,
      direction: { x: 1, y: 0, z: 0 },
      radius: 8,
    });
    expect(inferred?.along).toBe(0.04);
  });
});
