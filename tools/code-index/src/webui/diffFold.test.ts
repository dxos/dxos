//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type DiffSegment, foldDiff } from './diffFold.ts';

/** A diff written one character a line: ` ` kept, `-` removed, `+` added. */
const fold = (ops: string, options?: Parameters<typeof foldDiff>[1]) =>
  foldDiff([...ops], options).map((segment: DiffSegment) =>
    segment.kind === 'fold' ? `fold ${segment.from}-${segment.to}` : segment.indices.join(','),
  );

describe('foldDiff', () => {
  test('a long kept run between two changes keeps three lines either side and folds the rest', ({ expect }) => {
    const ops = `-${' '.repeat(10)}+`;
    expect(fold(ops)).toEqual(['0,1,2,3', 'fold 4-8', '8,9,10,11']);
  });

  test('a kept run at the top or the bottom keeps only the side next to the change', ({ expect }) => {
    expect(fold(`${' '.repeat(10)}+${' '.repeat(10)}`)).toEqual(['fold 0-7', '7,8,9,10,11,12,13', 'fold 14-21']);
  });

  test('a run too short to fold is shown, and so is a diff with no change', ({ expect }) => {
    expect(fold(`-${' '.repeat(8)}+`)).toEqual(['0,1,2,3,4,5,6,7,8,9']);
    expect(fold(' '.repeat(20))).toEqual([Array.from({ length: 20 }, (_, index) => index).join(',')]);
    expect(fold('')).toEqual([]);
  });
});
