//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Bounds } from '@dxos/scene';

import { resizeBounds } from './resize.ts';

const start: Bounds = { x: 100, y: 100, width: 200, height: 100 };
const minSize = { width: 64, height: 32 };
const snap = (value: number) => Math.round(value / 64) * 64;

describe('resizeBounds', () => {
  test('a moving edge lands on the snap and the opposite edge stays put', ({ expect }) => {
    // East edge 300 + 50 → 350 → snapped to 320.
    expect(resizeBounds(start, 'e', { x: 50, y: 0 }, { minSize, snap })).toEqual({ ...start, width: 220 });
    // West edge 100 - 40 → 60 → snapped to 64; the east edge stays at 300.
    expect(resizeBounds(start, 'w', { x: -40, y: 0 }, { minSize, snap })).toEqual({ ...start, x: 64, width: 236 });
    // A corner moves both axes; `n` keeps the bottom edge.
    expect(resizeBounds(start, 'ne', { x: 20, y: -28 }, { minSize })).toEqual({
      x: 100,
      y: 72,
      width: 220,
      height: 128,
    });
  });

  test('the size clamps to the limits, keeping the fixed edge', ({ expect }) => {
    expect(resizeBounds(start, 'w', { x: 300, y: 0 }, { minSize })).toEqual({ ...start, x: 236, width: 64 });
    expect(resizeBounds(start, 'se', { x: 500, y: 500 }, { minSize, maxSize: { width: 256, height: 128 } })).toEqual({
      ...start,
      width: 256,
      height: 128,
    });
  });

  test('symmetric resize keeps the centre and moves both edges', ({ expect }) => {
    const grown = resizeBounds(start, 'e', { x: 30, y: 0 }, { minSize, symmetric: true });
    expect(grown).toEqual({ x: 70, y: 100, width: 260, height: 100 });
    const shrunk = resizeBounds(start, 'n', { x: 0, y: 20 }, { minSize, symmetric: true });
    expect(shrunk).toEqual({ x: 100, y: 120, width: 200, height: 60 });
    // Limits apply about the centre too.
    const clamped = resizeBounds(start, 'w', { x: 200, y: 0 }, { minSize, symmetric: true });
    expect(clamped).toEqual({ x: 168, y: 100, width: 64, height: 100 });
  });

  test('proportional resize keeps the aspect ratio, following the axis scaled further', ({ expect }) => {
    // The corner moved further across than down: both sides grow by the width's scale, the top-left stays put.
    expect(resizeBounds(start, 'se', { x: 100, y: 10 }, { minSize, proportional: true })).toEqual({
      x: 100,
      y: 100,
      width: 300,
      height: 150,
    });
    // A corner follows the larger change of scale, not the longer move: 80 across is 1.4×, 60 down is 1.6×.
    expect(resizeBounds(start, 'se', { x: 80, y: 60 }, { minSize, proportional: true })).toEqual({
      x: 100,
      y: 100,
      width: 320,
      height: 160,
    });
    // An edge scales the other axis about its centre.
    expect(resizeBounds(start, 's', { x: 0, y: 100 }, { minSize, proportional: true })).toEqual({
      x: 0,
      y: 100,
      width: 400,
      height: 200,
    });
    // Dragged from the west corner, the east edge stays put.
    expect(resizeBounds(start, 'nw', { x: 100, y: 0 }, { minSize, proportional: true })).toEqual({
      x: 200,
      y: 150,
      width: 100,
      height: 50,
    });
  });

  test('proportional resize stops where either side meets its limit', ({ expect }) => {
    // Height 100 cannot go under 32, so the width stops at 64 rather than at its own minimum.
    expect(resizeBounds(start, 'e', { x: -190, y: 0 }, { minSize, proportional: true })).toEqual({
      x: 100,
      y: 134,
      width: 64,
      height: 32,
    });
  });

  test('proportional and symmetric together scale about the centre', ({ expect }) => {
    expect(resizeBounds(start, 'se', { x: 50, y: 0 }, { minSize, proportional: true, symmetric: true })).toEqual({
      x: 50,
      y: 75,
      width: 300,
      height: 150,
    });
  });
});
