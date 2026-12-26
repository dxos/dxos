//
// Copyright 2026 DXOS.org
//

import { EditorState } from '@codemirror/state';
import { describe, test } from 'vitest';

import { type SearchOptions } from './controller.ts';
import {
  createSearchQuery,
  defaultSearchOptions,
  findMatches,
  matchBefore,
  matchFrom,
  selectedMatch,
  selectedSearch,
} from './matches.ts';

const find = (doc: string, options: Partial<SearchOptions>, ranges?: { from: number; to: number }[]) =>
  findMatches(EditorState.create({ doc }), createSearchQuery({ ...defaultSearchOptions, ...options }), ranges);

const texts = (doc: string, options: Partial<SearchOptions>, ranges?: { from: number; to: number }[]) =>
  find(doc, options, ranges).map(({ from, to }) => doc.slice(from, to));

describe('findMatches', () => {
  test('ignores case unless asked', ({ expect }) => {
    expect(texts('One one ONE', { search: 'one' })).toEqual(['One', 'one', 'ONE']);
    expect(texts('One one ONE', { search: 'one', caseSensitive: true })).toEqual(['one']);
  });

  test('whole words', ({ expect }) => {
    expect(find('one bone one.', { search: 'one', wholeWord: true }).map(({ from }) => from)).toEqual([0, 9]);
  });

  test('whole words of an expression, past those that are not', ({ expect }) => {
    const options = { regexp: true, wholeWord: true };
    expect(find('foobar foo', { ...options, search: 'foo\\s*' })).toMatchObject([{ from: 7, to: 10 }]);
    expect(find('foobar foo', { ...options, search: 'foo' })).toMatchObject([{ from: 7, to: 10 }]);
    expect(texts('a one\ntwo bone\ntwo', { ...options, search: 'one\\ntwo' })).toEqual(['one\ntwo']);
  });

  test('regular expressions; a malformed one matches nothing', ({ expect }) => {
    expect(texts('a1 b22', { search: '[a-z]\\d+', regexp: true })).toEqual(['a1', 'b22']);
    expect(texts('a1 b22', { search: '[a-z', regexp: true })).toEqual([]);
  });

  test('an expression that matches the empty string finds only text', ({ expect }) => {
    expect(texts('baab', { search: 'a*', regexp: true })).toEqual(['aa']);
    expect(find('xx aa', { search: '\\s*', regexp: true })).toMatchObject([{ from: 2, to: 3 }]);
  });

  test('an empty search matches nothing', ({ expect }) => {
    expect(find('one', { search: '' })).toEqual([]);
  });

  test('only within the ranges', ({ expect }) => {
    const ranges = [
      { from: 0, to: 5 },
      { from: 6, to: 11 },
    ];
    expect(find('one a one b', { search: 'one' }, ranges).map(({ from }) => from)).toEqual([0, 6]);
    expect(find('one a one b', { search: 'a one' }, ranges)).toEqual([]);
  });

  test('replacements fill in groups of an expression only', ({ expect }) => {
    const options = { search: '(\\w+)@(\\w+)', replace: '$2 at $1 ($&) $$1 $9' };
    expect(find('ada@home', { ...options, regexp: true })[0].replacement).toBe('home at ada (ada@home) $1 $9');
    expect(find('ada', { search: 'ada', replace: '$1' })[0].replacement).toBe('$1');
  });
});

describe('stepping through matches', () => {
  const matches = [
    { from: 2, to: 4 },
    { from: 6, to: 8 },
  ];

  test('forwards and round', ({ expect }) => {
    expect(matchFrom(matches, 0)).toBe(matches[0]);
    expect(matchFrom(matches, 4)).toBe(matches[1]);
    expect(matchFrom(matches, 8)).toBe(matches[0]);
    expect(matchFrom([], 0)).toBeUndefined();
  });

  test('backwards and round', ({ expect }) => {
    expect(matchBefore(matches, 6)).toBe(matches[0]);
    expect(matchBefore(matches, 2)).toBe(matches[1]);
  });

  test('the selected match is the selection exactly', ({ expect }) => {
    expect(selectedMatch(matches, { from: 6, to: 8 })).toBe(1);
    expect(selectedMatch(matches, { from: 6, to: 7 })).toBe(-1);
  });
});

describe('selectedSearch', () => {
  test('short text on one line', ({ expect }) => {
    expect(selectedSearch('one')).toBe('one');
    expect(selectedSearch('')).toBeUndefined();
    expect(selectedSearch('one\ntwo')).toBeUndefined();
    expect(selectedSearch('x'.repeat(101))).toBeUndefined();
  });
});
