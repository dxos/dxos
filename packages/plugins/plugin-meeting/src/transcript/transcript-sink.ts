//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Feed, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EntityId } from '@dxos/keys';
import { log } from '@dxos/log';
import { Transcript } from '@dxos/types';

export type TranscriptSinkOptions = {
  /** Resolves the transcript at write time, so what is said before the meeting was selected still finds it. */
  resolveTranscript: () => Promise<Transcript.Transcript | undefined>;
};

/** Writes what is said, as it is said, into a meeting's transcript, in the order it was said. */
export class TranscriptSink {
  #queue: Promise<void> = Promise.resolve();

  constructor(private readonly _options: TranscriptSinkOptions) {}

  /** Queues what a speaker just said; resolves once it is appended, or dropped for want of a transcript. */
  write(text: string, speaker: Transcript.Speaker): Promise<void> {
    const said = Date.now();
    const written = this.#queue.then(() => this.#append(text, speaker, said));
    this.#queue = written.catch((error) => log.catch(error));
    return written;
  }

  /** Resolves once everything queued so far is written. */
  async flush(): Promise<void> {
    await this.#queue;
  }

  async #append(text: string, speaker: Transcript.Speaker, said: number): Promise<void> {
    const transcript = await this._options.resolveTranscript();
    const db = transcript && Obj.getDatabase(transcript);
    if (!transcript || !db) {
      log.info('transcript line dropped: no meeting to write it to');
      return;
    }

    const utterance = { _tag: 'utterance' as const, id: EntityId.random(), final: true, text, start: 0, speaker };
    await Feed.append(await transcript.feed.load(), [Transcript.makeUtteranceEntry(transcript, utterance, said)]).pipe(
      Effect.provide(Database.layer(db)),
      EffectEx.runAndForwardErrors,
    );
  }
}
