//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { marqueeMode, marqueeSelection, polygonIntersects } from './marquee.ts';

describe('marquee', () => {
  test('a plain sweep replaces, Shift adds and Alt subtracts', ({ expect }) => {
    expect(marqueeMode({ altKey: false, shiftKey: false })).toBe('replace');
    expect(marqueeMode({ altKey: false, shiftKey: true })).toBe('add');
    expect(marqueeMode({ altKey: true, shiftKey: false })).toBe('subtract');
    // Alt wins, as a held Alt does everywhere else it frees a gesture.
    expect(marqueeMode({ altKey: true, shiftKey: true })).toBe('subtract');
  });

  test('the hits replace the selection, join it once each, or leave it', ({ expect }) => {
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], 'replace')).toEqual(['b', 'c']);
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], 'add')).toEqual(['a', 'b', 'c']);
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], 'subtract')).toEqual(['a']);
    expect(marqueeSelection(new Set(['a']), [], 'replace')).toEqual([]);
    expect(marqueeSelection(new Set(['a']), [], 'add')).toEqual(['a']);
  });

  test('a diamond overlaps a box over its middle but not one in the corner of its bounds', ({ expect }) => {
    const diamond = [
      { x: 50, y: 0 },
      { x: 100, y: 50 },
      { x: 50, y: 100 },
      { x: 0, y: 50 },
    ];
    expect(polygonIntersects(diamond, { x: 40, y: 40, width: 20, height: 20 })).toBe(true);
    // Inside the diamond's bounds, outside the diamond.
    expect(polygonIntersects(diamond, { x: 0, y: 0, width: 20, height: 20 })).toBe(false);
    expect(polygonIntersects(diamond, { x: 0, y: 0, width: 30, height: 30 })).toBe(true);
    // A box that holds the whole diamond, and one the diamond holds.
    expect(polygonIntersects(diamond, { x: -10, y: -10, width: 120, height: 120 })).toBe(true);
    expect(polygonIntersects(diamond, { x: 49, y: 49, width: 2, height: 2 })).toBe(true);
    expect(polygonIntersects(diamond, { x: 200, y: 0, width: 20, height: 20 })).toBe(false);
  });

  test('a point or a segment is under the box that covers it', ({ expect }) => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    expect(polygonIntersects([], box)).toBe(false);
    expect(polygonIntersects([{ x: 5, y: 5 }], box)).toBe(true);
    expect(polygonIntersects([{ x: 15, y: 5 }], box)).toBe(false);
    expect(
      polygonIntersects(
        [
          { x: -5, y: 5 },
          { x: 15, y: 5 },
        ],
        box,
      ),
    ).toBe(true);
    // A slanted segment that passes the box's corner without crossing it.
    expect(
      polygonIntersects(
        [
          { x: 12, y: -4 },
          { x: 24, y: 8 },
        ],
        box,
      ),
    ).toBe(false);
  });
});
