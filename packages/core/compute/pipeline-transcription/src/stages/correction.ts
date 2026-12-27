//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Transcript } from '@dxos/types';

import { DEFAULT_STAGE_MODEL } from '../types/pipeline-config.ts';
import { type Stage } from '../types/stage.ts';

export type CorrectionInput = { window: readonly Transcript.Line[] };

/**
 * Corrects a window of utterances, returning a correction for each one it changes. The deterministic default is used unless an LLM-backed corrector is injected (see
 * `correctWithLanguageModel`); the consumer binds the AI service and adapts it to this Promise shape.
 */
export type CorrectFn = (lines: readonly Transcript.Line[]) => Promise<readonly Transcript.CorrectionAnnotation[]>;

export type CorrectionOptions = {
  /** Inject an LLM-backed corrector; omit for the deterministic per-utterance correction. */
  correct?: CorrectFn;
};

/**
 * Deterministic correction: trim, capitalize the first letter, ensure terminal punctuation.
 * The LLM seam (see `run`) replaces this with cross-batch repair over the window.
 */
export const correctText = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  if (/[.!?]$/.test(capitalized)) {
    return capitalized;
  }
  // Replace a trailing non-terminal mark (comma/semicolon/colon) with the period rather than
  // appending — a Whisper fragment like "Years," would otherwise become "Years,.".
  return `${capitalized.replace(/[,;:]+$/, '')}.`;
};

/**
 * Stage ①: clean up the most recent utterance (punctuation, capitalization).
 * Windowed for cross-batch context; emits a correction for the newest utterance.
 */
export const makeCorrectionStage = ({ correct }: CorrectionOptions = {}): Stage<CorrectionInput> => ({
  id: 'correct',
  trigger: 'per-utterance',
  window: { blocks: 8 },
  concurrency: 'latest-wins',
  model: DEFAULT_STAGE_MODEL,
  run: ({ window }) =>
    correct
      ? // LLM seam: the injected corrector repairs the window (cross-batch word/punctuation fixes).
        Effect.promise(() => correct(window))
      : // The whole window, since under latest-wins the runs for earlier utterances may have been dropped; one that is
        // already correct yields nothing.
        Effect.sync(() =>
          window.flatMap(({ id, text }): Transcript.CorrectionAnnotation[] => {
            const corrected = correctText(text);
            return corrected === text ? [] : [{ _tag: 'correction', utterance: id, text: corrected }];
          }),
        ),
});
