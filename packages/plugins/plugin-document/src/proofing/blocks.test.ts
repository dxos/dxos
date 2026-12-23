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

describe('extractWords', () => {
  test('splits hyphenated words', () => {
    expect(extractWords({ text: 'well-known' }).map((word) => word.text)).toEqual(['well', 'known']);
  });
});
