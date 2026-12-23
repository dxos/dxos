//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { trim } from '@dxos/util';

import { extractBlocks, extractWords } from './blocks.ts';

const words = (markdown: string) =>
  extractBlocks(markdown).flatMap((block) =>
    extractWords(block).map((word) => ({ ...word, from: block.from + word.from, to: block.from + word.to })),
  );

describe('extractBlocks', () => {
  test('skips fenced code and front matter', ({ expect }) => {
    const markdown = trim`
      ---
      title: Notte
      ---
      # Heading

      Some prose.
      \`\`\`ts
      const speling = 1;
      \`\`\`
      After.
    `;
    expect(extractBlocks(markdown).map((block) => block.text.trim())).toEqual(['# Heading', 'Some prose.', 'After.']);
  });

  test('masks code spans, links, URLs, emails and HTML', ({ expect }) => {
    const markdown =
      'See `cnst x` and [Alise](echo:///abc) or ![imgg](a.png) at https://exmple.com, bob@exmple.com <spanx>ok</spanx>.';
    expect(words(markdown).map((word) => word.text)).toEqual(['See', 'and', 'or', 'at', 'ok']);
  });

  test('word offsets are document offsets', ({ expect }) => {
    const markdown = 'First line.\n\nThe `code` recieve here.';
    const word = words(markdown).find((word) => word.text === 'recieve');
    expect(word && markdown.slice(word.from, word.to)).toBe('recieve');
  });

  test('keeps inner apostrophes and drops trailing ones', ({ expect }) => {
    expect(words("don't the dogs' bowl").map((word) => word.text)).toEqual(["don't", 'the', 'dogs', 'bowl']);
  });
});

describe('masking', () => {
  test('a code span closes only on a run of its own length, across a line break', ({ expect }) => {
    expect(words('A ``recieve ` x`` and `multi\nline wrd` end.').map((word) => word.text)).toEqual(['A', 'and', 'end']);
  });

  test('a shortcut reference is masked when the document defines it', ({ expect }) => {
    const markdown = 'See [Alice] and [Bobb].\n\n[Alice]: echo:///alice';
    expect(words(markdown).map((word) => word.text)).toEqual(['See', 'and', 'Bobb']);
  });

  test('an indented block is code, but a list continuation is prose', ({ expect }) => {
    const markdown = 'Para.\n\n    recieve code\n\n- item\n\n    continued prose';
    expect(words(markdown).map((word) => word.text)).toEqual(['Para', 'item', 'continued', 'prose']);
  });

  test('a list item holds indented code four columns past its text', ({ expect }) => {
    expect(words('- item\n\n        recieve\n\n  continued').map((word) => word.text)).toEqual(['item', 'continued']);
  });

  test("a list item's text column counts a tab as four", ({ expect }) => {
    expect(words('-\titem\n\n      recieve').map((word) => word.text)).toEqual(['item', 'recieve']);
  });

  test('a dedent after a nested item returns to the enclosing item', ({ expect }) => {
    const markdown = '- parent\n  - child\n\n  continued\n\n    recieve';
    expect(words(markdown).map((word) => word.text)).toEqual(['parent', 'child', 'continued', 'recieve']);
  });

  test('an indented line straight after a closing fence is code', ({ expect }) => {
    expect(words('```\nx\n```\n    recieve\n\ndone').map((word) => word.text)).toEqual(['done']);
  });

  test('a heading ends a list without a blank line before it', ({ expect }) => {
    expect(words('- item\n# Heading\n\n    recieve').map((word) => word.text)).toEqual(['item', 'Heading']);
  });

  test('a lazy line stays in its list item', ({ expect }) => {
    expect(words('- item\nlazy\n\n    more').map((word) => word.text)).toEqual(['item', 'lazy', 'more']);
  });

  test('records the masked ranges of a block', ({ expect }) => {
    expect(extractBlocks('They `x` was.')[0].masks).toEqual([{ from: 5, to: 8 }]);
  });

  test('blocks with the same text but different masks have different keys', ({ expect }) => {
    const [masked, plain] = extractBlocks('They `x` was here.\n\nThey     was here.');
    expect(masked.text).toBe(plain.text);
    expect(masked.key).not.toBe(plain.key);
  });

  test('a definition inside a code example does not mask a reference', ({ expect }) => {
    const markdown = 'Ask [Alice].\n\n```\n[Alice]: echo:///alice\n```';
    expect(extractBlocks(markdown)[0].text).toBe('Ask [Alice].');
  });
});

describe('extractWords', () => {
  test('leaves out tokens with digits whole', () => {
    expect(extractWords({ text: 'recieve2 v2 2nd ok' }).map((word) => word.text)).toEqual(['ok']);
  });

  test('splits hyphenated words', () => {
    expect(extractWords({ text: 'well-known' }).map((word) => word.text)).toEqual(['well', 'known']);
  });
});
