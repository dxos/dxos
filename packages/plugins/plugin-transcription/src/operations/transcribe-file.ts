//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Model, TranscriptionModel, TranscriptionService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Blob, Database, Feed, Obj, Ref } from '@dxos/echo';
import { Message, Transcript } from '@dxos/types';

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
        const transcript = yield* Database.add(Obj.make(Transcript.Transcript, { started, feed: Ref.make(feed) }));
        const zero = Date.parse(started);
        const messages = utterances
          .filter(({ text }) => text.trim().length > 0)
          .map(({ text, start, speaker }) => {
            const spoken = new Date(zero + start).toISOString();
            return Obj.make(Message.Message, {
              created: spoken,
              sender: { name: speaker ? `Speaker ${speaker.id}` : 'Speaker' },
              blocks: [{ _tag: 'transcript', started: spoken, text }],
            });
          });
        if (messages.length > 0) {
          yield* Feed.append(feed, messages);
        }
        yield* Database.flush();
        return { transcript: Ref.make(transcript) };
      }),
    ),
  );

export default handler;
