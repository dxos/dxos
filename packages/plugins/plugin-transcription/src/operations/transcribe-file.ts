//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Model, TranscriptionModel, TranscriptionService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Blob, Database, Feed, Ref } from '@dxos/echo';
import { Transcript } from '@dxos/types';

import { TranscriptOperation } from '#types';

const handler: Operation.WithHandler<typeof TranscriptOperation.TranscribeFile> =
  TranscriptOperation.TranscribeFile.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ file: fileRef, started }) {
        const file = yield* Database.load(fileRef);
        const blob = yield* Database.load(file.data);
        const bytes = yield* Blob.read(blob);
        const utterances = yield* TranscriptionModel.transcribe({
          data: new Uint8Array(bytes),
          mediaType: blob.type ?? 'application/octet-stream',
        }).pipe(Effect.provide(TranscriptionService.model(Model.defaultTranscriptionModels.file.id)));

        // Added once the text is there, so a recording that cannot be transcribed leaves no empty transcript.
        const feed = yield* Database.add(Feed.make());
        const transcript = yield* Database.add(Transcript.make(Ref.make(feed), { started }));
        const entries = utterances
          .filter(({ text }) => text.trim().length > 0)
          .map((utterance) => Transcript.makeUtteranceEntry(transcript, utterance, Date.parse(started)));
        if (entries.length > 0) {
          yield* Feed.append(feed, entries);
        }
        yield* Database.flush();
        return { transcript: Ref.make(transcript) };
      }),
    ),
  );

export default handler;
