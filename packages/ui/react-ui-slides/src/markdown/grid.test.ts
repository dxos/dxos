//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { formatTracks, parseTracks } from './grid.ts';

describe('grid tracks', () => {
  test('a count is even tracks, and a list sizes each', ({ expect }) => {
    expect(parseTracks('3')).toEqual([
      { unit: 'fr', value: 1 },
      { unit: 'fr', value: 1 },
      { unit: 'fr', value: 1 },
    ]);
    expect(parseTracks(' 2fr 1fr auto 10rem 640px ')).toEqual([
      { unit: 'fr', value: 2 },
      { unit: 'fr', value: 1 },
      { unit: 'auto', value: 0 },
      { unit: 'rem', value: 10 },
      { unit: 'px', value: 640 },
    ]);
  });

  test('what states no tracks, or more than a slide holds, is refused', ({ expect }) => {
    expect(parseTracks('0')).toBeUndefined();
    expect(parseTracks('13')).toBeUndefined();
    expect(parseTracks('1fr wide')).toBeUndefined();
    expect(parseTracks('0fr 1fr')).toBeUndefined();
    expect(parseTracks('')).toBeUndefined();
  });

  test('tracks are written as they are read', ({ expect }) => {
    expect(formatTracks(parseTracks('3') ?? [])).toBe('3');
    expect(formatTracks(parseTracks('2fr 1fr auto 10rem 640px') ?? [])).toBe('2fr 1fr auto 10rem 640px');
  });
});
