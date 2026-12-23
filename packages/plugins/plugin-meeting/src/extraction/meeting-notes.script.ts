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
import { EntityStage, SummaryStage, TranscriptFeed, Workspace } from '@dxos/pipeline-transcription/meeting';
import { Outline } from '@dxos/types';

const MeetingNotes = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.meetingNotes'),
    name: 'Meeting notes',
    description: 'Links the names in a transcript, and keeps an outline of the meeting up to date with it.',
  },
  // The routine binds its position Cursor as `cursor`; its trigger binds the rest.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    cursor: Schema.optional(Ref.Ref(Cursor.Cursor)),
    feed: Ref.Ref(Feed.Feed),
    // The outline the summary is kept in.
    outline: Ref.Ref(Outline.Outline),
    // How the model keeps it: `rewrite` writes the whole outline each time, `edit` changes it in place with a tool.
    strategy: Schema.optional(Schema.Literals(['rewrite', 'edit'])),
    // Opt-in, since each new transcript line then costs a model request.
    facts: Schema.optional(Schema.Boolean),
  })),
  output: Schema.Struct({
    read: Schema.Number,
    annotated: Schema.Number,
    extracted: Schema.Number,
    summarized: Schema.Number,
  }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares.
  types: [Cursor.Cursor, ...SummaryStage.TYPES],
});

export default MeetingNotes.pipe(
  Operation.withHandler((input) =>
    Effect.gen(function* () {
      const transcript = yield* TranscriptFeed.open(input);
      const workspace = yield* Workspace.load();
      const outline = yield* Database.load(input.outline);
      const summarize = input.strategy === 'edit' ? SummaryStage.edit : SummaryStage.rewrite;

      return yield* TranscriptFeed.lines(transcript).pipe(
        EntityStage.facts({ transcript, workspace, enabled: input.facts }),
        EntityStage.annotate({ transcript, workspace }),
        summarize({ transcript, workspace, outline }),
        Pipeline.run(),
        TranscriptFeed.commit(transcript),
      );
    }).pipe(Effect.scoped),
  ),
);
