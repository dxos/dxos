//
// Copyright 2026 DXOS.org
//

import * as Stream from 'effect/Stream';

import { TranscriptEvent } from '../types/index.ts';

export type ScriptedUtterance = { text: string; started?: string };

export type ScriptedSourceOptions = {
  /** Append a trailing silence event (drives on-silence stages). Default: true. */
  readonly silence?: boolean;
};

/**
 * Build a deterministic {@link TranscriptEvent} stream from a fixture. Emits an `utterance`
 * event per entry, then (by default) a trailing `silence`. No audio or network — for testbench and CI.
 */
export const scriptedSource = (
  utterances: readonly ScriptedUtterance[],
  options: ScriptedSourceOptions = {},
): Stream.Stream<TranscriptEvent> => {
  const events: TranscriptEvent[] = utterances.map(({ started, text }, index) =>
    TranscriptEvent.utterance({
      _tag: 'utterance',
      id: `scripted-${index}`,
      final: true,
      text,
      start: started ? Date.parse(started) : index * 1_000,
    }),
  );
  if (options.silence !== false) {
    events.push(TranscriptEvent.silence(5000));
  }
  return Stream.fromIterable(events);
};
