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
import { SummaryStage, TranscriptFeed, Workspace } from '@dxos/pipeline-transcription/meeting';
import { Outline } from '@dxos/types';

const SummarizeMeeting = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.summarizeMeeting'),
    name: 'Summarize meeting',
    description: 'Keeps an outline of a meeting up to date with its transcript.',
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
  })),
  output: Schema.Struct({ read: Schema.Number, summarized: Schema.Number }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares.
  types: [Cursor.Cursor, ...SummaryStage.TYPES],
});

export default SummarizeMeeting.pipe(
  Operation.withHandler((input) =>
    Effect.gen(function* () {
      const transcript = yield* TranscriptFeed.open(input);
      const workspace = yield* Workspace.load();
      const outline = yield* Database.load(input.outline);
      const summarize = input.strategy === 'edit' ? SummaryStage.edit : SummaryStage.rewrite;

      return yield* TranscriptFeed.lines(transcript).pipe(
        summarize({ transcript, workspace, outline }),
        Pipeline.run(),
        TranscriptFeed.commit(transcript),
      );
    }).pipe(Effect.scoped),
  ),
);
