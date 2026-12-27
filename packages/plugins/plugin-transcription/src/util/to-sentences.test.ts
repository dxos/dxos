//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Transcript } from '@dxos/types';

import { toSentences } from './to-sentences.ts';

const utterance = (id: string, start: number, text: string, speaker = 'sam'): Transcript.Utterance => ({
  _tag: 'utterance',
  id,
  final: true,
  text,
  start,
  speaker: { id: speaker },
});

const noun = ({ id, text }: Transcript.Utterance, quote: string): Transcript.EntityAnnotation => ({
  _tag: 'entity',
  utterance: id,
  start: text.indexOf(quote),
  end: text.indexOf(quote) + quote.length,
  quote,
  kind: 'noun',
});

describe('toSentences', () => {
  test('joins the fragments of one sentence, keeping each name at its place', ({ expect }) => {
    const middle = utterance('b', 5_000, 'architecture of Composer down to edge');
    const last = utterance('c', 6_000, 'services.');
    const [sentence, ...rest] = toSentences([
      utterance('a', 0, 'Kai, draw me a diagram of'),
      middle,
      last,
      noun(middle, 'edge'),
      noun(last, 'services'),
    ]);
    expect(rest).toEqual([]);
    expect(sentence).toMatchObject({
      id: 'a',
      start: 0,
      text: 'Kai, draw me a diagram of architecture of Composer down to edge services.',
      entities: [
        { quote: 'edge', start: 59, end: 63 },
        { quote: 'services', start: 64, end: 72 },
      ],
    });
  });

  test('starts a line at a new sentence, a new speaker, a gap and a long pause', ({ expect }) => {
    const ids = toSentences([
      utterance('a', 0, 'Is it in the index?'),
      utterance('b', 2_000, 'It should be'),
      utterance('c', 4_000, 'Yes, it is', 'kofi'),
      { _tag: 'gap', id: 'd', start: 5_000, end: 6_000 },
      utterance('e', 7_000, 'So anyway', 'kofi'),
      utterance('f', 240_000, 'Back again.', 'kofi'),
    ]).map(({ id }) => id);
    expect(ids).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
});
