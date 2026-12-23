// @vitest-environment node

//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { docToSpans } from '../spans.ts';
import { viewToStored } from './offsets.ts';
import { fromMarkdown } from './parse.ts';
import { toMarkdown } from './serialize.ts';

const MARKER = '\uFFFC';

/** The markdown view of `source` and its Automerge string, in which every block and non-text leaf is one marker. */
const setup = (source: string) => {
  const doc = fromMarkdown(source);
  const stored = docToSpans(doc)
    .map((span) => (span.type === 'text' ? span.value : MARKER))
    .join('');
  const view = toMarkdown(doc);
  /** The stored text a view range maps to. */
  const map = (from: number, to: number) => {
    const range = viewToStored(view, { from, to });
    return stored.slice(range.from, range.to);
  };
  /** The view range of the `nth` occurrence of `text`. */
  const find = (text: string, nth = 0) => {
    let from = -1;
    for (let count = 0; count <= nth; count++) {
      from = view.markdown.indexOf(text, from + 1);
    }
    return { from, to: from + text.length };
  };
  return { stored, view, map, find };
};

describe('viewToStored', () => {
  test('marked text and link text map to their stored text', ({ expect }) => {
    const { map, find } = setup('**bold** and [link](https://x.org)\n');
    const bold = find('bold');
    expect(map(bold.from, bold.to)).toBe('bold');
    const link = find('link');
    expect(map(link.from, link.to)).toBe('link');
  });

  test('an object link is one marker', ({ expect }) => {
    const { stored, view, find } = setup('see [Ada](echo:/a) now\n');
    const index = stored.indexOf(MARKER, 1);
    const ada = find('Ada');
    expect(viewToStored(view, ada)).toEqual({ from: index, to: index + 1 });
    const whole = find('[Ada](echo:/a)');
    expect(viewToStored(view, whole)).toEqual({ from: index, to: index + 1 });
  });

  test('text either side of an object link maps to its own text', ({ expect }) => {
    const { map, find } = setup('see [Ada](echo:/a) now\n');
    const see = find('see ');
    expect(map(see.from, see.to)).toBe('see ');
    const now = find(' now');
    expect(map(now.from, now.to)).toBe(' now');
  });

  test('an endpoint in syntax moves to the nearest text', ({ expect }) => {
    const { map, view } = setup('**bold** text\n');
    expect(map(0, view.markdown.indexOf(' text'))).toBe('bold');
    expect(map(1, 4)).toBe('bo');
  });

  test('a range across two paragraphs crosses the block marker', ({ expect }) => {
    const { map, find } = setup('one two\n\nthree four\n');
    expect(map(find('two').from, find('three').to)).toBe(`two${MARKER}three`);
  });

  test('text after an escape maps to its text', ({ expect }) => {
    const { map, find } = setup('\\*word\n');
    const word = find('word');
    expect(map(word.from, word.to)).toBe('word');
    expect(map(0, word.to)).toBe('*word');
  });

  test('a range inside syntax only is empty', ({ expect }) => {
    const { view, map } = setup('a\n\n---\n\nb\n');
    const rule = view.markdown.indexOf('---');
    expect(map(rule, rule + 3)).toBe('');
  });
});
