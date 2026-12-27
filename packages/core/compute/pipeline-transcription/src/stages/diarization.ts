//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Transcript } from '@dxos/types';

import { type Stage } from '../types/stage.ts';

export type DiarizationInput = { window: readonly Transcript.Line[] };

/**
 * Stage ◆ (interface only / deferred): label the speaker of the newest utterance.
 * Conforms to the `Stage` contract and is inert until a diarization backend is wired.
 */
export const makeDiarizationStage = (): Stage<DiarizationInput> => ({
  id: 'diarize',
  trigger: 'per-utterance',
  window: { blocks: 1 },
  concurrency: 'latest-wins',
  // TODO: implement diarization (a `speaker` annotation).
  run: () => Effect.succeed([]),
});
