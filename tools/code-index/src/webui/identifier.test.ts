//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { identifierAt } from './identifier.ts';

describe('identifierAt', () => {
  const line = 'return Tree.make(store) + this.cache?.size + 42;';

  test('a member resolves as the chain it ends, and underlines only itself', ({ expect }) => {
    const offset = line.indexOf('make') + 2;
    expect(identifierAt(line, offset)).toEqual({
      start: line.indexOf('make'),
      end: line.indexOf('make') + 4,
      path: ['Tree', 'make'],
    });
    expect(identifierAt(line, line.indexOf('Tree'))?.path).toEqual(['Tree']);
  });

  test('the caret just past a word still names it', ({ expect }) => {
    expect(identifierAt(line, line.indexOf('store') + 'store'.length)?.path).toEqual(['store']);
  });

  test('a chain is cut at a keyword and follows optional chaining', ({ expect }) => {
    expect(identifierAt(line, line.indexOf('size'))?.path).toEqual(['cache', 'size']);
  });

  test('keywords, numbers and punctuation are not identifiers', ({ expect }) => {
    expect(identifierAt(line, 1)).toBeUndefined();
    expect(identifierAt(line, line.indexOf('42'))).toBeUndefined();
    expect(identifierAt(line, line.indexOf('+ 42') + 1)).toBeUndefined();
  });
});
