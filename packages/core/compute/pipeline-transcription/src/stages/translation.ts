//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Transcript } from '@dxos/types';

import { DEFAULT_STAGE_MODEL } from '../types/pipeline-config.ts';
import { type Stage } from '../types/stage.ts';

export type TranslationInput = { window: readonly Transcript.Line[] };

/**
 * Stage ③ (interface only / deferred): translate the newest utterance into `targetLanguage`.
 * Conforms to the `Stage` contract and is inert until a translation backend is wired.
 */
export const makeTranslationStage = (_targetLanguage = 'en'): Stage<TranslationInput> => ({
  id: 'translate',
  trigger: 'per-utterance',
  window: { blocks: 1 },
  concurrency: 'latest-wins',
  model: DEFAULT_STAGE_MODEL,
  // TODO: implement translation (a `translation` annotation, via a model call).
  run: () => Effect.succeed([]),
});
