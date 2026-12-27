//
// Copyright 2026 DXOS.org
//

import { type Transcript } from '@dxos/types';

/**
 * Events flowing through the pipeline stream. The runtime owns this continuous stream and slices
 * it into bounded windows that drive discrete stage invocations.
 */
export type TranscriptEvent =
  | { kind: 'utterance'; utterance: Transcript.Utterance }
  | { kind: 'silence'; sinceMs: number }
  | { kind: 'tick' };

export const TranscriptEvent = Object.freeze({
  /** The ASR source finished an utterance. */
  utterance: (utterance: Transcript.Utterance): TranscriptEvent => ({ kind: 'utterance', utterance }),
  /** The speaker has been silent for `sinceMs` milliseconds. */
  silence: (sinceMs: number): TranscriptEvent => ({ kind: 'silence', sinceMs }),
  /** Periodic timer tick (drives periodic-trigger stages). */
  tick: (): TranscriptEvent => ({ kind: 'tick' }),
});
