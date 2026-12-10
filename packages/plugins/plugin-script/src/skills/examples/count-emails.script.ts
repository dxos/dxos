//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

// An aggregate, recomputed on every run: it reads the WHOLE feed with `Feed.query` to recount each sender's email and
// rewrites the table. Never copy this read for per-message work (a contact, a task, a summary, any model call):
// that reads only the items past the routine's Cursor and advances it, so each message is processed once.

import SetRange from 'dxn:org.dxos.operation.sheet.setRange' with { type: 'dx-operation' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import Message from 'dxn:org.dxos.type.message' with { type: 'dx-type' };
import Sheet from 'dxn:org.dxos.type.sheet' with { type: 'dx-type' };
import * as Array from 'effect/Array';
import * as Effect from 'effect/Effect';
import { pipe } from 'effect/Function';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter, Ref } from '@dxos/echo';
import { Pipeline } from '@dxos/pipeline';
import { EmailPipelineCtx, emptyStats, statsStage } from '@dxos/pipeline-email';

const CountEmails = Operation.make({
  meta: { key: DXN.make('com.example.operation.countEmails'), name: 'Count emails' },
  input: Schema.Any,
  output: Schema.Struct({ counted: Schema.Number, senders: Schema.Number }),
  services: [Database.Service],
});

export default CountEmails.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const [mailbox] = yield* Database.query(Filter.type(Mailbox)).run;
      const sheets = yield* Database.query(Filter.type(Sheet)).run;
      const sheet = sheets.find((sheet) => sheet.name === 'Email counts');
      if (mailbox === undefined || sheet === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox and an "Email counts" sheet.'));
      }
      const feed = yield* Database.load(mailbox.feed);
      const messages = yield* Feed.query(feed, Filter.type(Message)).run;

      // Run the mail through the email pipeline's stats stage, which tallies each sender.
      const { db } = yield* Database.Service;
      const stats = emptyStats();
      yield* Stream.fromIterable(messages).pipe(
        statsStage,
        Pipeline.run({ sink: () => Effect.void }),
        Effect.provideService(EmailPipelineCtx, { db, stats, summaries: [] }),
      );
      const totals = Record.fromEntries(stats.from);

      // Write the whole table, so a run replaces the counts the last one wrote.
      const cells = pipe(
        Object.entries(totals),
        Array.flatMap(([email, count], index) => [
          [`A${index + 2}`, email] as const,
          [`B${index + 2}`, count] as const,
        ]),
        Record.fromEntries,
      );
      yield* Operation.invoke(
        SetRange,
        { sheet: Ref.make(sheet), cells: { A1: 'Email', B1: 'Count', ...cells } },
        { spaceId: yield* Database.spaceId },
      );

      console.log('counted', messages.length, 'messages');
      return { counted: messages.length, senders: Object.keys(totals).length };
    }),
  ),
);
