//
// Copyright 2026 DXOS.org
//

import { SearchQuery } from '@codemirror/search';
import { CharCategory, type EditorState, findClusterBreak } from '@codemirror/state';

import { type SearchOptions } from './controller.ts';

export type SearchRange = { from: number; to: number };

export type SearchMatch = SearchRange & {
  /** What the query replaces this match with; none for a match on part of a character, as of `f` in `ﬃ`. */
  replacement?: string;
};

/** Longer selections are text to edit rather than to look for. */
const MAX_SELECTED_QUERY = 100;

export const defaultSearchOptions: SearchOptions = {
  search: '',
  replace: '',
  caseSensitive: false,
  wholeWord: false,
  regexp: false,
};

export const createSearchQuery = (options: SearchOptions): SearchQuery => new SearchQuery(options);

export const getSearchOptions = ({
  search,
  replace,
  caseSensitive,
  wholeWord,
  regexp,
}: SearchQuery): SearchOptions => ({ search, replace, caseSensitive, wholeWord, regexp });

/** The selected text as something to search for; undefined when it is empty or too long to be. */
export const selectedSearch = (text: string): string | undefined =>
  text.length > 0 && text.length <= MAX_SELECTED_QUERY && !text.includes('\n') ? text : undefined;

const unquote = (text: string): string =>
  text.replace(/\\([nrt\\])/g, (_, char: string) =>
    char === 'n' ? '\n' : char === 'r' ? '\r' : char === 't' ? '\t' : '\\',
  );

/** The replacement with its escapes and, for a regular expression, its group references filled in, as CodeMirror does. */
const getReplacement = (query: SearchQuery, value: SearchRange): string => {
  const text = unquote(query.replace);
  const groups = query.regexp && 'match' in value && Array.isArray(value.match) ? value.match : undefined;
  if (!groups) {
    return text;
  }
  return text.replace(/\$([$&]|\d+)/g, (reference: string, name: string) => {
    if (name === '$') {
      return '$';
    }
    if (name === '&') {
      return groups[0];
    }
    // `$12` is group 12, or group 1 and a `2` where there are fewer.
    for (let length = name.length; length > 0; length--) {
      const group = Number(name.slice(0, length));
      if (group > 0 && group < groups.length) {
        return (groups[group] ?? '') + name.slice(length);
      }
    }
    return reference;
  });
};

/** Whether neither end of a match cuts a word in two. */
const isWholeWord = (state: EditorState, { from, to }: SearchRange): boolean => {
  const categorize = state.charCategorizer(state.selection.main.head);
  return [from, to].every((pos) => {
    const { from: start, text } = state.doc.lineAt(pos);
    const offset = pos - start;
    const before = text.slice(findClusterBreak(text, offset, false), offset);
    const after = text.slice(offset, findClusterBreak(text, offset));
    return categorize(before) !== CharCategory.Word || categorize(after) !== CharCategory.Word;
  });
};

/** The matches in the document, in order; with `ranges`, those that lie within one of them. */
export const findMatches = (
  state: EditorState,
  query: SearchQuery,
  ranges: readonly SearchRange[] = [{ from: 0, to: state.doc.length }],
): SearchMatch[] => {
  if (!query.valid) {
    return [];
  }
  // Words are checked here for an expression, since CodeMirror's cursor over several lines ends at the first match that
  // is not a whole one.
  const checked = query.regexp && query.wholeWord;
  const source = checked ? createSearchQuery({ ...getSearchOptions(query), wholeWord: false }) : query;
  const matches: SearchMatch[] = [];
  for (const range of ranges) {
    const cursor = source.getCursor(state, range.from, range.to);
    for (let result = cursor.next(); !result.done; result = cursor.next()) {
      const { from, to } = result.value;
      // An expression such as `a*` also matches between characters, where there is nothing to select. Skipped here, since
      // CodeMirror's cursor over several lines ends at a match that the query's own `test` rejects.
      if (from < to && (!checked || isWholeWord(state, result.value))) {
        const partial = 'precise' in result.value && !result.value.precise;
        matches.push({ from, to, replacement: partial ? undefined : getReplacement(query, result.value) });
      }
    }
  }
  return matches;
};

/** The first match from a position on, going round to the first. */
export const matchFrom = <Match extends SearchRange>(matches: readonly Match[], pos: number): Match | undefined =>
  matches.find((match) => match.from >= pos) ?? matches[0];

/** The last match that ends by a position, going round to the last. */
export const matchBefore = <Match extends SearchRange>(matches: readonly Match[], pos: number): Match | undefined =>
  matches.findLast((match) => match.to <= pos) ?? matches.at(-1);

/** The index of the match that is exactly the selection, or -1. */
export const selectedMatch = (matches: readonly SearchRange[], { from, to }: SearchRange): number =>
  matches.findIndex((match) => match.from === from && match.to === to);
