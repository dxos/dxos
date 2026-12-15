//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Point } from '@dxos/scene';

import { fitCurve } from './fit-curve.ts';
import { canClose, cubicPoint } from './polyline.ts';

/** Samples every 2 units along a circle of `radius`, as a pointer drawing it would leave. */
const circle = (radius: number, turns = 1): Point[] => {
  const count = Math.round((2 * Math.PI * radius * turns) / 2);
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * 2 * Math.PI * turns;
    return { x: 100 + radius * Math.cos(angle), y: 100 + radius * Math.sin(angle) };
  });
};

/** The furthest any sample lies from the fitted curve, measured against a dense walk of each cubic. */
const worstDistance = (samples: readonly Point[], points: readonly Point[], fitted: ReturnType<typeof fitCurve>) => {
  const curve = fitted.bends.flatMap(({ segment, control, second }) => {
    const from = points[segment];
    const to = points[(segment + 1) % points.length];
    return Array.from({ length: 200 }, (_, step) => cubicPoint(from, control, second ?? control, to, step / 199));
  });
  return Math.max(
    ...samples.map((sample) => Math.min(...curve.map((point) => Math.hypot(point.x - sample.x, point.y - sample.y)))),
  );
};

describe('fitCurve', () => {
  test('a straight stroke is one cubic from end to end', ({ expect }) => {
    const samples = Array.from({ length: 50 }, (_, index) => ({ x: index * 2, y: index }));
    const fitted = fitCurve(samples, 1.5);
    expect(fitted.points).toEqual([samples[0], samples[49]]);
    expect(fitted.bends).toHaveLength(1);
  });

  test('a drawn circle becomes a few cubics that stay within the tolerance', ({ expect }) => {
    const samples = circle(80);
    const fitted = fitCurve(samples, 1.5, true);
    // A spline through simplified samples would keep dozens of vertices; a closed fit needs a handful.
    expect(fitted.points.length).toBeGreaterThanOrEqual(2);
    expect(fitted.points.length).toBeLessThanOrEqual(8);
    // Closed, the last segment runs back to the first point, which is not repeated.
    expect(fitted.bends).toHaveLength(fitted.points.length);
    expect(worstDistance(samples, fitted.points, fitted)).toBeLessThan(2);
  });

  test('an open wavy stroke is fitted within the tolerance', ({ expect }) => {
    const samples = Array.from({ length: 200 }, (_, index) => ({ x: index * 2, y: 40 * Math.sin(index / 15) }));
    const fitted = fitCurve(samples, 1.5);
    expect(fitted.points[0]).toEqual(samples[0]);
    expect(fitted.points.at(-1)).toEqual(samples[199]);
    expect(fitted.bends).toHaveLength(fitted.points.length - 1);
    expect(fitted.points.length).toBeLessThan(20);
    expect(worstDistance(samples, fitted.points, fitted)).toBeLessThan(2);
  });

  test('repeated samples and a single point fit without error', ({ expect }) => {
    expect(fitCurve([{ x: 1, y: 1 }], 1.5)).toEqual({ points: [{ x: 1, y: 1 }], bends: [] });
    const fitted = fitCurve(
      [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      1.5,
    );
    expect(fitted.points).toHaveLength(2);
  });

  test('a small loop fitted as two cubics still closes', ({ expect }) => {
    const loop = [
      { x: 2, y: 0 },
      { x: 0, y: 2 },
      { x: -2, y: 0 },
      { x: 0, y: -2 },
      { x: 2, y: 0 },
    ];
    const fitted = fitCurve(loop, 1.5, true);
    expect(canClose(fitted.points, fitted.bends)).toBe(true);
  });
});
