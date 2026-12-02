//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { lineDiff } from './lineDiff.ts';

describe('lineDiff', () => {
  test('keeps common lines and lists a changed run as removals then additions', ({ expect }) => {
    expect(lineDiff('a\nb\nc', 'a\nB\nc\nd')).toEqual([
      { op: ' ', text: 'a' },
      { op: '-', text: 'b' },
      { op: '+', text: 'B' },
      { op: ' ', text: 'c' },
      { op: '+', text: 'd' },
    ]);
  });

  test('an empty side is all additions or all removals', ({ expect }) => {
    expect(lineDiff('', 'x\ny').map((line) => line.op)).toEqual(['+', '+']);
    expect(lineDiff('x', '').map((line) => line.op)).toEqual(['-']);
  });
});
