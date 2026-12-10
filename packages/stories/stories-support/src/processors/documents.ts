//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Database, Filter, Obj } from '@dxos/echo';
import { Documents, StageError, type SupportStage } from '@dxos/pipeline-support';
import * as Markdown from '@dxos/plugin-markdown/Markdown';

import { topicsOf } from '../generators/topics.ts';

const failure = (message: string, cause?: unknown) => new StageError({ message, cause });

/**
 * Records lines in the space's document about a topic: the first document whose title names the topic, or a new one
 * named after the topic when there is none.
 */
export const makeRecorder =
  (db: Database.Database): SupportStage.UpdateOptions['record'] =>
  ({ topic, lines }) =>
    Effect.gen(function* () {
      const documents = yield* Effect.tryPromise({
        try: () => db.query(Filter.type(Markdown.Document)).run(),
        catch: (cause) => failure('Could not list the documents.', cause),
      });
      const document = documents.find((candidate) => topicsOf(candidate.name ?? '').includes(topic));
      if (!document) {
        const content = Documents.withNotes(`# ${topic}`, lines) ?? `# ${topic}`;
        const created = yield* Effect.try({
          try: () => db.add(Markdown.make({ name: topic, content })),
          catch: (cause) => failure('The document could not be created.', cause),
        });
        return Obj.getURI(created);
      }

      const text = yield* Effect.tryPromise({
        try: () => document.content.load(),
        catch: (cause) => failure('Could not read a document.', cause),
      });
      const content = Documents.withNotes(text.content, lines);
      if (content === undefined) {
        return undefined;
      }
      yield* Effect.try({
        try: () =>
          Obj.update(text, (text) => {
            text.content = content;
          }),
        catch: (cause) => failure('The document could not be updated.', cause),
      });
      return Obj.getURI(document);
    });
