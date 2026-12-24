//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { GardState } from 'wordgard/state';

import { createBasicExtensions } from './basic.ts';
import { matchLineHint } from './hint.ts';

const createState = (html: string, anchor = 0) =>
  GardState.create({ doc: html, selection: { anchor }, config: [createBasicExtensions()] });

/** The start of each textblock's content, in document order. */
const textblockStarts = (state: GardState): number[] => {
  const starts: number[] = [];
  state.doc.iterate(0, state.doc.length, (node, pos) => {
    if (node.isPlot && node.isTextblock) {
      starts.push(pos + 1);
    }
  });
  return starts;
};

describe('matchLineHint', () => {
  test('an empty paragraph, wherever it is', ({ expect }) => {
    const html = '<p></p><p>Text</p><p></p>';
    const [first, , last] = textblockStarts(createState(html));
    expect(matchLineHint(createState(html, first))).toBe(first);
    expect(matchLineHint(createState(html, last))).toBe(last);
  });

  test('not in a paragraph with text', ({ expect }) => {
    const html = '<p>Text</p>';
    const [start] = textblockStarts(createState(html));
    expect(matchLineHint(createState(html, start))).toBeUndefined();
    expect(matchLineHint(createState(html, start + 4))).toBeUndefined();
  });

  test('not in a code block', ({ expect }) => {
    const html = '<p>Text</p><pre><code></code></pre>';
    const [, code] = textblockStarts(createState(html));
    expect(matchLineHint(createState(html, code))).toBeUndefined();
  });
});
