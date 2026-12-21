//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { GardState } from 'wordgard/state';

import { createBasicExtensions } from './basic.ts';
import { matchLineHint } from './hint.ts';

const createState = (html: string, anchor: number) =>
  GardState.create({ doc: html, selection: { anchor }, config: [createBasicExtensions()] });

/** The position inside the paragraph at `index` (each empty paragraph is two positions: its start and end). */
const start = (state: GardState, index: number) => {
  let pos: number | undefined;
  let count = 0;
  state.doc.iterate(0, state.doc.length, (node, nodePos) => {
    if (node.isPlot && node.isTextblock) {
      if (count === index) {
        pos ??= nodePos + 1;
      }
      count++;
    }
  });
  return pos ?? 0;
};

describe('matchLineHint', () => {
  test('an empty paragraph below an empty paragraph', ({ expect }) => {
    const html = '<p>Text</p><p></p><p></p>';
    const state = createState(html, 0);
    const pos = start(state, 2);
    expect(matchLineHint(createState(html, pos))).toBe(pos);
  });

  test('not directly below text', ({ expect }) => {
    const html = '<p>Text</p><p></p>';
    const pos = start(createState(html, 0), 1);
    expect(matchLineHint(createState(html, pos))).toBeUndefined();
    expect(matchLineHint(createState(html, pos), { blankLineAbove: false })).toBe(pos);
  });

  test('not in a paragraph with text, nor in the first block', ({ expect }) => {
    const html = '<p></p><p>Text</p>';
    expect(matchLineHint(createState(html, start(createState(html, 0), 0)))).toBeUndefined();
    expect(matchLineHint(createState(html, start(createState(html, 0), 1) + 2))).toBeUndefined();
  });

  test('not in a code block', ({ expect }) => {
    const html = '<p></p><pre><code></code></pre>';
    expect(matchLineHint(createState(html, start(createState(html, 0), 1)), { blankLineAbove: false })).toBeUndefined();
  });
});
