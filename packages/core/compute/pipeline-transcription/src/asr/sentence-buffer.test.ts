//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Transcript } from '@dxos/types';

import { SentenceBuffer, splitSentences } from './sentence-buffer.ts';

const fragment = (text: string, start = 0): Transcript.Utterance => ({
  _tag: 'utterance',
  id: `f${start}`,
  final: true,
  text,
  start,
  end: start + 1_000,
});

describe('splitSentences', () => {
  test('splits on terminal punctuation, keeps the remainder', ({ expect }) => {
    expect(splitSentences('Hello there. How are')).toEqual({ sentences: ['Hello there.'], rest: 'How are' });
  });

  test('treats an ellipsis as non-terminal', ({ expect }) => {
    expect(splitSentences('I was thinking... maybe later')).toEqual({
      sentences: [],
      rest: 'I was thinking... maybe later',
    });
  });

  test('handles multiple sentences', ({ expect }) => {
    expect(splitSentences('One. Two! Three?')).toEqual({ sentences: ['One.', 'Two!', 'Three?'], rest: '' });
  });
});

describe('SentenceBuffer', () => {
  test('merges mid-sentence fragments into a single sentence', ({ expect }) => {
    const buffer = new SentenceBuffer();
    // Mirrors the file-transcription story's fragmented Whisper output.
    expect(buffer.push(fragment("I've been living in London for about..."))).toEqual([]);
    expect(buffer.push(fragment('Years,'))).toEqual([]);
    const emitted = buffer.push(fragment('maybe a bit longer.'));
    expect(emitted.map((entry) => entry.text)).toEqual([
      "I've been living in London for about... Years, maybe a bit longer.",
    ]);
  });

  test('emits a completed sentence and buffers the next', ({ expect }) => {
    const buffer = new SentenceBuffer();
    const emitted = buffer.push(fragment('I moved to Camden originally. And now I'));
    expect(emitted.map((entry) => entry.text)).toEqual(['I moved to Camden originally.']);
    expect(buffer.flush().map((entry) => entry.text)).toEqual(['And now I']);
  });

  test('a sentence runs from the start of its first fragment to the end of its last', ({ expect }) => {
    const buffer = new SentenceBuffer();
    buffer.push(fragment('Hello', 0));
    const [emitted] = buffer.push(fragment('world.', 3_000));
    expect(emitted).toMatchObject({ start: 0, end: 4_000 });
  });

  test('sentences that share a fragment have ids of their own', ({ expect }) => {
    const buffer = new SentenceBuffer();
    const emitted = [
      ...buffer.push(fragment('One. Two. Th', 0)),
      ...buffer.push(fragment('ree. Fo', 1_000)),
      ...buffer.flush(),
    ];
    expect(emitted.map(({ start }) => start)).toEqual([0, 0, 0, 1_000]);
    expect(new Set(emitted.map(({ id }) => id)).size).toBe(4);
  });
});
