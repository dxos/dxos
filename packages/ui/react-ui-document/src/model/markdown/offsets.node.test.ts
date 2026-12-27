// @vitest-environment node

//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { getRangeText } from '../positions.ts';
import { accessorOf, createHandle } from '../testing.ts';
import { updateDoc } from '../update.ts';
import { viewRangeToCursorRange } from './offsets.ts';
import { fromMarkdown } from './parse.ts';
import { toMarkdown } from './serialize.ts';

/** A rich text holding `markdown`, and the cursor range for the first `words` in its markdown view. */
const anchor = (markdown: string, words: string) => {
  const accessor = accessorOf(createHandle());
  updateDoc(accessor, fromMarkdown(markdown));
  const view = toMarkdown(fromMarkdown(markdown)).markdown;
  const from = view.indexOf(words);
  const cursor = viewRangeToCursorRange(accessor, { from, to: from + words.length });
  return cursor && getRangeText(accessor, cursor);
};

describe('viewRangeToCursorRange', () => {
  test('anchors to the same words after bold text and a link', ({ expect }) => {
    const markdown = 'Plain **bold** and [a link](https://dxos.org) then the end.';
    expect(anchor(markdown, 'the end')).toBe('the end');
    expect(anchor(markdown, 'bold')).toBe('bold');
  });

  test('a range across blocks reads its block break as a space', ({ expect }) => {
    expect(anchor('# Title\n\nFirst paragraph.\n\nSecond one.', 'paragraph.\n\nSecond')).toBe('paragraph. Second');
  });

  test('a range outside the view has no anchor', ({ expect }) => {
    const accessor = accessorOf(createHandle());
    updateDoc(accessor, fromMarkdown('Short.'));
    expect(viewRangeToCursorRange(accessor, { from: 2, to: 99 })).toBeUndefined();
    expect(viewRangeToCursorRange(accessor, { from: 3, to: 1 })).toBeUndefined();
  });
});
