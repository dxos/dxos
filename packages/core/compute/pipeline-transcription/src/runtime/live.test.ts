//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Transcript } from '@dxos/types';

import { makeCorrectionStage } from '../stages/index.ts';
import { captureCommit } from './dispatch.ts';
import { runLivePipeline } from './live.ts';

const utterance = (id: string, text: string): Transcript.Utterance => ({
  _tag: 'utterance',
  id,
  final: true,
  text,
  start: 0,
});

const correctedText = (annotations: readonly Transcript.Annotation[]) =>
  annotations.flatMap((annotation) => (annotation._tag === 'correction' ? [annotation.text] : []));

describe('runLivePipeline', () => {
  test('drives per-utterance stages from pushed utterances and drains on end', async ({ expect }) => {
    const { commit, annotations } = captureCommit();
    const live = runLivePipeline({ stages: [makeCorrectionStage()], commit });
    live.utterance(utterance('u0', 'so i think we should ship munich on friday'));
    live.utterance(utterance('u1', 'and review the docs next week'));
    await live.end();

    // Each once: a later run over the same window sees that an utterance is corrected already.
    expect(correctedText(annotations)).toEqual([
      'So i think we should ship munich on friday.',
      'And review the docs next week.',
    ]);
  });

  test('end resolves with no events pushed', async ({ expect }) => {
    const { commit, annotations } = captureCommit();
    const live = runLivePipeline({ stages: [makeCorrectionStage()], commit });
    await live.end();
    expect(annotations).toHaveLength(0);
  });

  // Headless equivalent of the file-transcription story: Whisper-style fragments (cut mid-sentence
  // across chunk windows) streamed through correction. Guards the deterministic correction output —
  // notably that a fragment ending in a comma does not become "Years,.".
  test('corrects a fragmented transcript without punctuation artifacts', async ({ expect }) => {
    const { commit, annotations } = captureCommit();
    const live = runLivePipeline({ stages: [makeCorrectionStage()], commit });
    const fragments = [
      "I've been living in London for about",
      'Years,',
      'maybe a bit longer',
      "I've lived kind of mostly in",
      'and east London, so I moved to Camden originally',
      'and now I live in Hackney, which is probably',
      'the kind of trendiest area of London',
    ];
    fragments.forEach((text, index) => live.utterance(utterance(`u${index}`, text)));
    await live.end();

    const corrected = correctedText(annotations);

    expect(corrected.length).toBeGreaterThan(0);
    for (const text of corrected) {
      // Every correction ends with terminal punctuation and never a "comma + period" artifact.
      expect(text).toMatch(/[.!?]$/);
      expect(text).not.toMatch(/[,;:]\.$/);
    }
    expect(corrected).toContain('Years.');
  });
});
