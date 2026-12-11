//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { localParser, parseTextLocal } from './parse-local.ts';

/** Each token as `text/UPOS`, sentence by sentence. */
const tags = (text: string) =>
  parseTextLocal(text).sentences.map(({ tokens }) => tokens.map(({ text, upos }) => `${text}/${upos}`).join(' '));

describe('parseTextLocal', () => {
  test('a greeting is an interjection, not a name', ({ expect }) => {
    expect(tags('Hello. Hello everyone.')).toEqual(['Hello/INTJ ./PUNCT', 'Hello/INTJ everyone/PRON ./PUNCT']);
  });

  test('names are proper nouns, and a possessive is a particle of its own', ({ expect }) => {
    const [first, second] = tags("Omar, can you send the deck to Aisha Bello? Lucía's numbers look good.");
    expect(first).toContain('Omar/PROPN');
    expect(first).toContain('Aisha/PROPN Bello/PROPN');
    expect(second).toContain("Lucía/PROPN 's/PART");
  });

  test('offsets index the source text', ({ expect }) => {
    const text = 'Hello Omar.  Bello said MHD signed.';
    const document = parseTextLocal(text);
    expect(document.sentences).toHaveLength(2);
    for (const { tokens } of document.sentences) {
      for (const { text: surface, start, end } of tokens) {
        expect(text.slice(start, end)).toEqual(surface);
      }
    }
  });

  test('an empty text has no sentences', ({ expect }) => {
    expect(parseTextLocal('').sentences).toEqual([]);
  });

  test('the Parser form resolves the same document', async ({ expect }) => {
    expect(await localParser('Hello Omar.')).toEqual(parseTextLocal('Hello Omar.'));
  });
});
