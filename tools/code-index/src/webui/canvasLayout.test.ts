//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { layoutCanvas } from './canvasLayout.ts';

describe('layoutCanvas', () => {
  test('a card opened from another sits a column to its right, ordered by the row of its source', ({ expect }) => {
    const parents = new Map([
      ['b1', 'b'],
      ['a1', 'a'],
      ['a2', 'a'],
      ['a1x', 'a1'],
    ]);
    expect(layoutCanvas(['b', 'b1', 'a', 'a1', 'a2', 'a1x'], parents)).toEqual({
      columns: [['b', 'a'], ['b1', 'a1', 'a2'], ['a1x']],
      edges: [
        { from: 'b', to: 'b1' },
        { from: 'a', to: 'a1' },
        { from: 'a', to: 'a2' },
        { from: 'a1', to: 'a1x' },
      ],
    });
  });

  test('a card whose source is closed, or that closes a cycle, starts at the left', ({ expect }) => {
    expect(layoutCanvas(['x', 'y'], new Map([['x', 'gone']])).columns).toEqual([['x', 'y']]);
    const cycle = layoutCanvas(
      ['p', 'q'],
      new Map([
        ['p', 'q'],
        ['q', 'p'],
      ]),
    );
    expect(cycle.columns.flat().toSorted()).toEqual(['p', 'q']);
    expect(cycle.edges).toHaveLength(1);
  });
});
