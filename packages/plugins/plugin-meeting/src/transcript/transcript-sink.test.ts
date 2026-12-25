//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { Database, Feed, Filter, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Transcript } from '@dxos/types';

import { TranscriptSink } from './transcript-sink.ts';

const SPEAKER = { id: 'Astrid Holm', actor: { name: 'Astrid Holm' } };

describe('TranscriptSink', () => {
  it.effect(
    'appends in spoken order, at the time of speaking, however long the transcript takes to resolve',
    Effect.fnUntraced(
      function* () {
        const { db } = yield* Database.Service;
        const feed = db.add(Feed.make());
        const transcript = db.add(Transcript.make(Ref.make(feed)));
        const found = Promise.withResolvers<void>();
        let first = true;
        const sink = new TranscriptSink({
          resolveTranscript: async () => {
            // Only the first line has to wait for its transcript, so the others could overtake it.
            if (first) {
              first = false;
              await found.promise;
            }
            return transcript;
          },
        });

        void sink.write('one', SPEAKER);
        void sink.write('two', SPEAKER);
        void sink.write('three', SPEAKER);
        const said = Date.now() - Transcript.startedAt(transcript);
        found.resolve();
        yield* Effect.promise(() => sink.flush());

        const entries = yield* Feed.query(feed, Filter.type(Transcript.TranscriptEntry)).run;
        const lines = Transcript.toLines(entries.map(({ content }) => content));
        expect(lines).toMatchObject(['one', 'two', 'three'].map((text) => ({ text, speaker: SPEAKER })));
        expect(lines.every(({ start }) => start >= 0 && start <= said)).toBe(true);
      },
      Effect.provide(TestDatabaseLayer({ types: [Feed.Feed, Transcript.Transcript, Transcript.TranscriptEntry] })),
    ),
  );

  it.effect(
    'drops what is said when there is no meeting to write it to',
    Effect.fnUntraced(function* () {
      const sink = new TranscriptSink({ resolveTranscript: async () => undefined });
      yield* Effect.promise(() => sink.write('lost', SPEAKER));
    }),
  );
});
