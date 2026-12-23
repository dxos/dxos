//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Pipeline, Source } from '@dxos/pipeline';
import { EntityStage, TranscriptFeed, Workspace } from '@dxos/pipeline-transcription/meeting';

const AnnotateNouns = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.annotateNouns'),
    name: 'Annotate nouns',
    description: 'Links the names each new transcript line says.',
  },
  // The routine binds its position Cursor as `cursor`; its trigger binds the rest.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    cursor: Schema.optional(Ref.Ref(Cursor.Cursor)),
    feed: Ref.Ref(Feed.Feed),
    // Opt-in, since each new transcript line then costs a model request.
    facts: Schema.optional(Schema.Boolean),
  })),
  output: Schema.Struct({ read: Schema.Number, annotated: Schema.Number, extracted: Schema.Number }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares.
  types: [Cursor.Cursor],
});

export default AnnotateNouns.pipe(
  Operation.withHandler((input) =>
    Effect.gen(function* () {
      const transcript = yield* TranscriptFeed.open(input);
      const workspace = yield* Workspace.load();

      return yield* TranscriptFeed.lines(transcript).pipe(
        EntityStage.facts({ transcript, workspace, enabled: input.facts }),
        EntityStage.annotate({ transcript, workspace }),
        Pipeline.run(),
        TranscriptFeed.commit(transcript),
      );
    }).pipe(Effect.scoped),
  ),
);
