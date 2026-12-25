//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Transcript } from '@dxos/types';

import { DEFAULT_STAGE_MODEL } from '../types/pipeline-config.ts';
import { type Stage } from '../types/stage.ts';

export type SummarizationInput = { window: readonly Transcript.Line[] };

/**
 * Stage ④: maintain a cumulative summary. Fires on the silence edge, skips if a summary is already
 * in flight. The deterministic implementation concatenates corrected utterances; the LLM seam
 * (see `run`) replaces it with a cumulative model summary plus referent resolution.
 */
export const makeSummarizationStage = (): Stage<SummarizationInput> => ({
  id: 'summarize',
  trigger: 'on-silence',
  concurrency: 'skip-if-busy',
  model: DEFAULT_STAGE_MODEL,
  run: ({ window }) =>
    Effect.sync(() => {
      const utterances = window.map(({ text }) => text.trim()).filter(Boolean);
      const last = window.at(-1);
      if (!last || utterances.length === 0) {
        return [];
      }
      // TODO(LLM seam): replace with a cumulative LLM summary that resolves deictic referents
      // ("I" → speaker, "there" → prior entity) and adds `referent` annotations.
      return [{ _tag: 'outline', through: last.id, text: utterances.join(' ') }];
    }),
});
