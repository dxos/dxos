//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { boundsFromPoints } from '../../utils/index.ts';
import { project } from '../camera.ts';
import { type Box } from '../faces.ts';
import { boxCorners, marqueeHits } from './marquee.ts';

const viewport = { width: 800, height: 600 };

const camera: Scene.Camera3D = {
  target: { x: 0, y: 0, z: 0 },
  yaw: 45,
  pitch: 35,
  distance: 12,
  fov: 0.8,
  projection: 'perspective',
};

const toScreen = (point: Scene.Vec3) => project(camera, viewport, point);

const cube = (x: number, z: number): Box => ({
  min: { x: x - 0.5, y: 0, z: z - 0.5 },
  max: { x: x + 0.5, y: 1, z: z + 0.5 },
});

const bodies = [
  { id: 'left', box: cube(-2, 2) },
  { id: 'middle', box: cube(0, 0) },
  { id: 'right', box: cube(2, -2) },
];

/** The middle of a box on screen. */
const middle = (box: Box) => {
  const at = toScreen({
    x: (box.min.x + box.max.x) / 2,
    y: (box.min.y + box.max.y) / 2,
    z: (box.min.z + box.max.z) / 2,
  });
  if (!at) {
    throw new Error('The box is behind the camera.');
  }
  return at;
};

/** A box's rectangle on screen. */
const screenRect = (box: Box) => {
  const corners = boxCorners(box).flatMap((corner) => toScreen(corner) ?? []);
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

describe('marqueeHits', () => {
  test('a box has eight corners', () => {
    const corners = boxCorners(cube(0, 0));
    expect(corners).toHaveLength(8);
    expect(new Set(corners.map(({ x, y, z }) => `${x},${y},${z}`)).size).toBe(8);
  });

  test('a sweep over one body picks it alone', () => {
    const at = middle(bodies[1].box);
    const marquee = boundsFromPoints({ x: at.x - 5, y: at.y - 5 }, { x: at.x + 5, y: at.y + 5 });
    expect(marqueeHits(bodies, marquee, toScreen)).toEqual(['middle']);
  });

  test('a sweep that touches two bodies picks both, whichever way it was dragged', () => {
    const from = middle(bodies[0].box);
    const to = middle(bodies[1].box);
    expect(marqueeHits(bodies, boundsFromPoints(from, to), toScreen)).toEqual(['left', 'middle']);
    expect(marqueeHits(bodies, boundsFromPoints(to, from), toScreen)).toEqual(['left', 'middle']);
  });

  test('a sweep over everything picks every body, and one over empty space none', () => {
    expect(marqueeHits(bodies, { x: 0, y: 0, width: 800, height: 600 }, toScreen)).toEqual(['left', 'middle', 'right']);
    expect(marqueeHits(bodies, { x: 0, y: 0, width: 20, height: 20 }, toScreen)).toEqual([]);
  });

  test('a sweep in the empty corner of the screen rectangle of a body misses it', () => {
    // Seen from a corner a cube's outline is a hexagon, which leaves the corners of its screen rectangle empty.
    const rect = screenRect(bodies[1].box);
    const corner = { x: rect.left, y: rect.top, width: 3, height: 3 };
    expect(marqueeHits([bodies[1]], corner, toScreen)).toEqual([]);
    // The same sweep carried on to the body's middle picks it.
    const at = middle(bodies[1].box);
    expect(marqueeHits([bodies[1]], boundsFromPoints({ x: rect.left, y: rect.top }, at), toScreen)).toEqual(['middle']);
  });

  test('a body behind the camera is not picked', () => {
    // Past the eye, on the far side of it from what it looks at.
    const [x, z] = [
      [40, 40],
      [40, -40],
      [-40, 40],
      [-40, -40],
    ].find(([x, z]) => boxCorners(cube(x, z)).every((corner) => toScreen(corner) === undefined)) ?? [0, 0];
    expect([x, z]).not.toEqual([0, 0]);
    expect(marqueeHits([{ id: 'behind', box: cube(x, z) }], { x: 0, y: 0, width: 800, height: 600 }, toScreen)).toEqual(
      [],
    );
  });
});
