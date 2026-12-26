//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { nudgeMove } from './nudge-move.ts';

const FOUR = ['a', 'b', 'c', 'd'];

describe('nudgeMove', () => {
  test.each<[string, string[], string, 'up' | 'down', { id: string; before?: string } | undefined]>([
    ['up', FOUR, 'c', 'up', { id: 'c', before: 'b' }],
    ['down', FOUR, 'b', 'down', { id: 'b', before: 'd' }],
    ['down to the end', FOUR, 'c', 'down', { id: 'c' }],
    ['up from the start', FOUR, 'a', 'up', undefined],
    ['down from the end', FOUR, 'd', 'down', undefined],
    ['up in a list of one', ['a'], 'a', 'up', undefined],
    ['down in a list of one', ['a'], 'a', 'down', undefined],
    ['up in an empty list', [], 'a', 'up', undefined],
    ['down in an empty list', [], 'a', 'down', undefined],
    ['an unknown item', FOUR, 'x', 'down', undefined],
  ])('%s', (_, ids, id, direction, expected) => {
    expect(nudgeMove({ ids, id, direction })).toEqual(expected);
  });
});
