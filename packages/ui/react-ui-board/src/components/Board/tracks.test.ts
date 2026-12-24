//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  type TrackAxis,
  axisSizes,
  nearestSpan,
  scaleTracks,
  setTrackSize,
  snapTrackSize,
  spanSize,
  trackIndexAt,
  trackOffset,
  trackSize,
} from './tracks.ts';

const gap = 10;
const uniform: TrackAxis = { size: 100 };
// Track 1 is 200 wide, track -2 is 50 wide.
const mixed: TrackAxis = { size: 100, overrides: { '1': 200, '-2': 50 } };

describe('trackOffset', () => {
  test('uniform tracks step by size + gap', ({ expect }) => {
    expect(trackOffset(uniform, 0, gap)).toBe(0);
    expect(trackOffset(uniform, 3, gap)).toBe(330);
    expect(trackOffset(uniform, -2, gap)).toBe(-220);
  });

  test('overrides before the index shift it', ({ expect }) => {
    expect(trackOffset(mixed, 1, gap)).toBe(110);
    expect(trackOffset(mixed, 2, gap)).toBe(110 + 210);
    expect(trackOffset(mixed, -1, gap)).toBe(-110);
    expect(trackOffset(mixed, -2, gap)).toBe(-110 - 60);
    expect(trackOffset(mixed, -3, gap)).toBe(-110 - 60 - 110);
  });
});

describe('spanSize', () => {
  test('matches the uniform formula', ({ expect }) => {
    expect(spanSize(uniform, 4, 3, gap)).toBe(3 * 100 + 2 * gap);
  });

  test('includes overridden tracks', ({ expect }) => {
    expect(spanSize(mixed, 0, 3, gap)).toBe(100 + 200 + 100 + 2 * gap);
    expect(trackSize(mixed, 1)).toBe(200);
  });
});

describe('trackIndexAt', () => {
  test('inverts trackOffset, with the trailing gap belonging to the track', ({ expect }) => {
    for (const axis of [uniform, mixed]) {
      for (let index = -5; index <= 5; index++) {
        const start = trackOffset(axis, index, gap);
        expect(trackIndexAt(axis, start, gap)).toBe(index);
        expect(trackIndexAt(axis, start + trackSize(axis, index) + gap - 1, gap)).toBe(index);
      }
    }
  });
});

describe('nearestSpan', () => {
  test('rounds a pixel extent to whole tracks like the uniform formula', ({ expect }) => {
    for (const extent of [1, 100, 150, 155, 210, 260, 500]) {
      expect(nearestSpan(uniform, 0, extent, gap)).toBe(Math.max(1, Math.round((extent + gap) / (100 + gap))));
    }
  });

  test('accounts for a wide track', ({ expect }) => {
    // Track 1 is 200 wide, so spans from 0 are 100, 310, 420.
    expect(nearestSpan(mixed, 0, 200, gap)).toBe(1);
    expect(nearestSpan(mixed, 0, 300, gap)).toBe(2);
    expect(nearestSpan(mixed, 0, 400, gap)).toBe(3);
  });

  test('refuses tracks that take no space, which no search would get past', ({ expect }) => {
    const empty = { size: 0, overrides: { '0': 20 } };
    expect(() => nearestSpan(empty, 0, 20, 0)).toThrow();
    expect(() => trackIndexAt(empty, 30, 0)).toThrow();
    expect(nearestSpan(empty, 0, 20, gap)).toBe(1);
  });
});

describe('setTrackSize', () => {
  test('adds, clamps and removes overrides', ({ expect }) => {
    const wide = setTrackSize(uniform, 2, 180);
    expect(wide).toEqual({ size: 100, overrides: { '2': 180 } });
    expect(setTrackSize(wide, 3, 10, { min: 48 })).toEqual({ size: 100, overrides: { '2': 180, '3': 48 } });
    expect(setTrackSize(wide, 2, 100)).toEqual({ size: 100 });
  });
});

describe('scaleTracks', () => {
  test('scales defaults and overrides', ({ expect }) => {
    expect(scaleTracks({ cols: mixed, rows: uniform }, 2)).toEqual({
      cols: { size: 200, overrides: { '1': 400, '-2': 100 } },
      rows: { size: 200 },
    });
  });
});

describe('snapTrackSize', () => {
  test('rounds to the step and clamps to the minimum', ({ expect }) => {
    expect(snapTrackSize(10.4)).toBe(10);
    expect(snapTrackSize(10.6)).toBe(11);
    expect(snapTrackSize(1, { min: 3 })).toBe(3);
  });

  test('prefers a target within reach over the step', ({ expect }) => {
    expect(snapTrackSize(19.8, { targets: [20.25] })).toBe(20.25);
    expect(snapTrackSize(19, { targets: [20.25] })).toBe(19);
    expect(snapTrackSize(10.2, { targets: [10.4, 10.1] })).toBe(10.1);
  });
});

describe('axisSizes', () => {
  test('lists the default and each distinct override', ({ expect }) => {
    expect(axisSizes(mixed)).toEqual([100, 200, 50]);
    expect(axisSizes(uniform)).toEqual([100]);
  });
});
