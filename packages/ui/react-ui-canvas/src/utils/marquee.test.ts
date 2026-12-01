//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { marqueeMode, marqueeSelection, polygonIntersects } from './marquee.ts';

describe('marquee', () => {
  test('a plain sweep replaces, Shift toggles and Alt subtracts', ({ expect }) => {
    expect(marqueeMode({ altKey: false, shiftKey: false })).toBe('replace');
    expect(marqueeMode({ altKey: false, shiftKey: true })).toBe('toggle');
    expect(marqueeMode({ altKey: true, shiftKey: false })).toBe('subtract');
    // Alt wins, as a held Alt does everywhere else it frees a gesture.
    expect(marqueeMode({ altKey: true, shiftKey: true })).toBe('subtract');
  });

  test('the hits replace the selection, toggle in it, or leave it', ({ expect }) => {
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], 'replace')).toEqual(['b', 'c']);
    // A hit that was selected leaves; one that was not joins, after those that stay.
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], 'toggle')).toEqual(['a', 'c']);
    expect(marqueeSelection(['a'], ['b', 'c'], 'toggle')).toEqual(['a', 'b', 'c']);
    expect(marqueeSelection(['a', 'b'], ['a', 'b'], 'toggle')).toEqual([]);
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], 'subtract')).toEqual(['a']);
    expect(marqueeSelection(new Set(['a']), [], 'replace')).toEqual([]);
    expect(marqueeSelection(new Set(['a']), [], 'toggle')).toEqual(['a']);
  });

  test('items a key names are told apart by it, so two copies of one are one', ({ expect }) => {
    const key = ({ id }: { id: string }) => id;
    const [first, second, third] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(marqueeSelection([first, second], [{ id: 'b' }, third], 'toggle', key)).toEqual([first, third]);
    expect(marqueeSelection([first, second], [{ id: 'b' }], 'subtract', key)).toEqual([first]);
    expect(marqueeSelection([first], [third, { id: 'c' }], 'replace', key)).toEqual([third]);
    // Without a key each copy is its own item.
    expect(marqueeSelection([first], [{ id: 'a' }], 'toggle')).toHaveLength(2);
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
