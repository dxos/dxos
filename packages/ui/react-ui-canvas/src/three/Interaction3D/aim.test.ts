//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { aimPoint, scoresFace } from './aim.ts';

type Vec3 = Scene.Vec3;
type Point = { x: number; y: number };

/**
 * A view that draws the world slanted, 100 pixels a unit: x runs right, y up, and z down and to the left, so every
 * world axis is a line of its own on screen. `onLine` is the point of a line that shows nearest the pointer.
 */
const viewOf = (axes: { x: Point; y: Point; z: Point }) => {
  const toScreen = (point: Vec3): Point => ({
    x: point.x * axes.x.x + point.y * axes.y.x + point.z * axes.z.x,
    y: point.x * axes.x.y + point.y * axes.y.y + point.z * axes.z.y,
  });
  const onLine = (pointer: Point) => (origin: Vec3, direction: Vec3) => {
    const [start, tip] = [toScreen(origin), toScreen({ x: direction.x, y: direction.y, z: direction.z })];
    const span = tip.x * tip.x + tip.y * tip.y;
    if (!(span > 0)) {
      return undefined;
    }
    const share = ((pointer.x - start.x) * tip.x + (pointer.y - start.y) * tip.y) / span;
    return {
      x: origin.x + direction.x * share,
      y: origin.y + direction.y * share,
      z: origin.z + direction.z * share,
    };
  };
  return { toScreen, onLine };
};

const VIEW = viewOf({ x: { x: 100, y: 0 }, y: { x: 0, y: -100 }, z: { x: -50, y: 50 } });

/** Aims with the pointer at `pointer`, among nothing unless given, with a quarter-unit grid. */
const aim = (pointer: Point, given: Partial<Parameters<typeof aimPoint>[0]> = {}, { toScreen, onLine } = VIEW) =>
  aimPoint({
    pointer,
    toScreen,
    points: [],
    edges: [],
    onLine: onLine(pointer),
    step: 0.25,
    detent: 8,
    reach: 6,
    ...given,
  });

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };

describe('aimPoint', () => {
  test('with nothing near, a point goes on the ground, on a whole step of the grid', () => {
    expect(aim({ x: 0, y: 0 }, { ground: { x: 0.37, y: 0, z: 1.13 } })).toEqual({
      point: { x: 0.25, y: 0, z: 1.25 },
      by: 'ground',
    });
    // With snapping off it is where the pointer is.
    expect(aim({ x: 0, y: 0 }, { ground: { x: 0.37, y: 0, z: 1.13 }, step: 0 })?.point).toEqual({
      x: 0.37,
      y: 0,
      z: 1.13,
    });
    expect(aim({ x: 0, y: 0 })).toBeUndefined();
  });

  test('a face of a solid under the pointer takes the point before the ground, on the grid as the face has it', () => {
    const ground = { x: 9, y: 0, z: 9 };
    // The top of a block: the world's grid in x and z, at the face's own height.
    expect(
      aim({ x: 0, y: 0 }, { ground, face: { point: { x: 0.37, y: 2, z: -0.12 }, normal: { x: 0, y: 1, z: 0 } } }),
    ).toEqual({ point: { x: 0.25, y: 2, z: 0 }, by: 'face' });
    // A slanted face: the point stays on its plane, a whole step along each of the face's own two directions.
    const lean = { x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 };
    const on = { x: 0.4, y: 1.6, z: 0.33 };
    const held = aim({ x: 0, y: 0 }, { ground, face: { point: on, normal: lean } });
    expect(held?.by).toBe('face');
    const level = (point: Vec3) => point.x * lean.x + point.y * lean.y;
    expect(level(held?.point ?? ORIGIN)).toBeCloseTo(level(on), 5);
    expect(held?.point.z).toBeCloseTo(0.25, 5);
  });

  test('a world axis from the last point holds a pointer near it, before a face or the ground', () => {
    const face = { point: { x: 0.02, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } };
    // Three pixels right of the vertical through the last point, 137 up: on the vertical, a whole step along it.
    expect(aim({ x: 3, y: -137 }, { last: ORIGIN, face, ground: face.point })).toEqual({
      point: { x: 0, y: 1.25, z: 0 },
      by: 'axis',
      axis: 'y',
    });
    expect(aim({ x: 163, y: 5 }, { last: ORIGIN, ground: { x: 1.63, y: 0, z: 0 } })).toMatchObject({
      point: { x: 1.75, y: 0, z: 0 },
      axis: 'x',
    });
    // Ten pixels off it is no longer on the axis.
    expect(aim({ x: 10, y: -137 }, { last: ORIGIN, ground: { x: 0.5, y: 0, z: 0.5 } })?.by).toBe('ground');
    // Right on the last point every axis is as near, and none holds.
    expect(aim({ x: 2, y: -2 }, { last: ORIGIN, ground: ORIGIN })?.by).toBe('ground');
    // With no line under way there is no axis to be on.
    expect(aim({ x: 3, y: -137 }, { ground: { x: 0.5, y: 0, z: 0.5 } })?.by).toBe('ground');
  });

  test('of two axes the pointer is near, the nearer on screen holds it', () => {
    // A view in which z shows almost along y: the pointer is on the vertical, and two pixels off z's line.
    const close = viewOf({ x: { x: 100, y: 0 }, y: { x: 0, y: -100 }, z: { x: 4, y: -98 } });
    expect(aim({ x: 0, y: -50 }, { last: ORIGIN }, close)?.axis).toBe('y');
    expect(aim({ x: 2, y: -50 }, { last: ORIGIN }, close)?.axis).toBe('z');
  });

  test('a point already there, the middle of an edge, or a place on an edge holds the pointer before an axis', () => {
    const last = ORIGIN;
    const corner = { x: 2, y: 0.03, z: 0 };
    // Near the x axis from the last point, and nearer still to a corner: the corner.
    expect(aim({ x: 201, y: -2 }, { last, points: [corner], ground: ORIGIN })).toEqual({ point: corner, by: 'snap' });
    const edge = { from: { x: 2, y: -1, z: 0 }, to: { x: 2, y: 1, z: 0 } };
    // Its middle, where the pointer is within the detent of that.
    expect(aim({ x: 203, y: 3 }, { last, edges: [edge], ground: ORIGIN })).toEqual({
      point: { x: 2, y: 0, z: 0 },
      by: 'snap',
    });
    // Elsewhere along it, the place on it under the pointer, a whole step from its start.
    expect(aim({ x: 203, y: -62 }, { last, edges: [edge], ground: ORIGIN })).toEqual({
      point: { x: 2, y: 0.5, z: 0 },
      by: 'snap',
    });
    // Seven pixels off the edge it is not on it.
    expect(aim({ x: 207, y: -62 }, { edges: [edge], ground: { x: 2.07, y: 0, z: 0 } })?.by).toBe('ground');
    // Past the edge's end it is not on it either.
    expect(aim({ x: 200, y: -130 }, { edges: [edge], ground: { x: 2, y: 0, z: 0 } })?.by).toBe('ground');
  });

  test('a key held for an axis holds the line to it, whatever else is near', () => {
    const corner = { x: 2, y: 0.03, z: 0 };
    expect(aim({ x: 201, y: -40 }, { last: ORIGIN, held: 'x', points: [corner], ground: ORIGIN })).toEqual({
      point: { x: 2, y: 0, z: 0 },
      by: 'axis',
      axis: 'x',
    });
    expect(aim({ x: 201, y: -40 }, { last: ORIGIN, held: 'y' })).toMatchObject({
      point: { x: 0, y: 0.5, z: 0 },
      axis: 'y',
    });
    // Before a line is under way a held key has no point to hold it from.
    expect(aim({ x: 201, y: -40 }, { held: 'y', ground: { x: 2, y: 0, z: 0 } })?.by).toBe('ground');
  });
});

describe('scoresFace', () => {
  test('a line begun on a face scores it where it ends on the boundary under the pointer, or over the face', () => {
    expect(scoresFace(3, false, 8)).toBe(true);
    expect(scoresFace(40, true, 8)).toBe(true);
    // Off the face, with the boundary far from the pointer, it runs away from the face: an edge.
    expect(scoresFace(40, false, 8)).toBe(false);
    expect(scoresFace(undefined, false, 8)).toBe(false);
    expect(scoresFace(undefined, true, 8)).toBe(true);
  });
});
