//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { formatCompare, parseCompare } from './compareParam.ts';

describe('compare URL parameter', () => {
  test('each comparison reads back as written', ({ expect }) => {
    for (const value of ['pr:1618', 'worktree', 'worktree:main', 'main...feature/x']) {
      const comparison = parseCompare(value);
      expect(comparison && formatCompare(comparison)).toBe(value);
    }
  });

  test('a bare or #-prefixed number is a pull request, and anything else names nothing', ({ expect }) => {
    expect(parseCompare('1618')).toEqual({ _tag: 'Pull', number: 1618 });
    expect(parseCompare('#7')).toEqual({ _tag: 'Pull', number: 7 });
    expect(parseCompare('main')).toBeUndefined();
    expect(parseCompare('')).toBeUndefined();
  });
});
