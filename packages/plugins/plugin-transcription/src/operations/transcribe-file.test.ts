//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import { expect } from 'vitest';

import { TranscriptionModel, TranscriptionService } from '@dxos/ai';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { Blob, Database, Feed, Filter, Ref } from '@dxos/echo';
import { File, Message, Transcript } from '@dxos/types';

import transcribeFile from './transcribe-file.ts';

const STARTED = '2026-12-24T10:00:00.000Z';

const TestLayer = (transcribe: TranscriptionModel.Service['transcribe']) =>
  Layer.mergeAll(
    TestDatabaseLayer({ types: [File.File, Blob.Blob, Transcript.Transcript, Feed.Feed, Message.Message] }),
    Layer.succeed(TranscriptionService.TranscriptionService, {
      transcriptionModel: () =>
        Layer.succeed(TranscriptionModel.TranscriptionModel, { stream: () => Stream.empty, transcribe }),
    }),
  );

const addRecording = Effect.gen(function* () {
  const file = yield* File.fromBytes(new Uint8Array([1, 2, 3]), { name: 'call.flac', type: 'audio/flac' });
  return Ref.make(yield* Database.add(file));
});

describe('TranscriptOperation.TranscribeFile', () => {
  it.effect(
    'stores what was said at the time it was said',
    Effect.fnUntraced(
      function* (_) {
        const file = yield* addRecording;
        const { transcript: ref } = yield* transcribeFile.handler({ file, started: STARTED });

        const transcript = yield* Database.load(ref);
        expect(transcript.started).toBe(STARTED);
        const feed = yield* Database.load(transcript.feed);
        const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
        expect(messages.map(({ sender, blocks }) => ({ sender, blocks }))).toEqual([
          {
            sender: { name: 'Speaker 0' },
            blocks: [{ _tag: 'transcript', started: '2026-12-24T10:00:01.500Z', text: 'audio/flac 3' }],
          },
          {
            sender: { name: 'Speaker' },
            blocks: [{ _tag: 'transcript', started: '2026-12-24T10:01:00.000Z', text: 'Bye.' }],
          },
        ]);
      },
      Effect.provide(
        TestLayer(({ data, mediaType }) =>
          Effect.succeed([
            // Echoes what it was given, which shows the file arrives whole and in its own format.
            {
              _tag: 'utterance',
              id: 'a',
              final: true,
              text: `${mediaType} ${data.length}`,
              start: 1_500,
              speaker: { id: '0' },
            },
            { _tag: 'utterance', id: 'b', final: true, text: ' ', start: 2_000 },
            { _tag: 'utterance', id: 'c', final: true, text: 'Bye.', start: 60_000 },
          ]),
        ),
      ),
    ),
  );

  it.effect(
    'leaves no transcript when the model fails',
    Effect.fnUntraced(
      function* (_) {
        const file = yield* addRecording;
        const error = yield* Effect.flip(transcribeFile.handler({ file, started: STARTED }));
        expect(AiError.isAiError(error)).toBe(true);
        expect(yield* Database.query(Filter.type(Transcript.Transcript)).run).toEqual([]);
      },
      Effect.provide(
        TestLayer(() =>
          Effect.fail(
            AiError.make({
              module: 'test',
              method: 'transcribe',
              reason: new AiError.InternalProviderError({ description: 'down' }),
            }),
          ),
        ),
      ),
    ),
  );
});
