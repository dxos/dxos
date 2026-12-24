//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { getAuthorName, isLeadingTrigger } from './util.ts';

describe('isLeadingTrigger', () => {
  test.each([
    { doc: '/call', text: 'call', expected: true },
    { doc: '/', text: '', expected: true },
    { doc: '/tmp /call', text: 'call', expected: false },
    { doc: '/call /call', text: 'call', expected: false },
    { doc: 'see /call', text: 'call', expected: false },
  ])('$doc', ({ doc, text, expected }) => {
    const state = { sliceDoc: (from?: number, to?: number) => doc.slice(from, to) };
    expect(isLeadingTrigger({ state, pos: doc.length, text, trigger: '/' })).toBe(expected);
  });
});

describe('getAuthorName', () => {
  test('an empty display name is no name', () => {
    expect(getAuthorName({ displayName: 'Bob', identityKey: 'abcd' })).toBe('Bob');
    expect(getAuthorName({ displayName: '', identityKey: 'abcd' })).toBeTruthy();
    expect(getAuthorName({ displayName: '' })).toBeUndefined();
  });
});
