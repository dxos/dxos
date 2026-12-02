//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import * as Array from 'effect/Array';
import * as Effect from 'effect/Effect';
import { pipe } from 'effect/Function';
import * as Option from 'effect/Option';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Annotation, Database, DXN, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { URI } from '@dxos/keys';
import { Pipeline } from '@dxos/pipeline';
import { EmailPipelineCtx, emptyStats, statsStage } from '@dxos/pipeline-email';

const CountEmails = Operation.make({
  meta: { key: DXN.make('com.example.operation.countEmails'), name: 'Count emails' },
  input: Schema.Any,
  output: Schema.Struct({ added: Schema.Number, senders: Schema.Number }),
  services: [Database.Service],
});

// An app operation, found by its key among the operations this app can run.
const resolveOperation = (key: string) =>
  Effect.gen(function* () {
    const operation = yield* Database.resolve(URI.make(`dxn:${key}`));
    if (!Operation.isOperationDefinition(operation)) {
      return yield* Effect.die(new Error(`No operation ${key}.`));
    }
    return operation;
  });

// The cells the sheet's getRange returns.
const Range = Schema.Struct({ values: Schema.Array(Schema.Array(Schema.Unknown)) });

// The mailbox field this script reads, since the mailbox type lives in its plugin.
const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });

export default CountEmails.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      // Read as unknown, so the check below gives the mailbox the type of the field this script reads.
      const [mailbox]: unknown[] = yield* Database.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run;
      const sheets = yield* Database.query(Filter.type(DXN.make('org.dxos.type.sheet'))).run;
      const sheet = sheets.find((sheet) => sheet.name === 'Email counts');
      if (!Schema.is(Mailbox)(mailbox) || sheet === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox and an "Email counts" sheet.'));
      }
      const feed = yield* Database.load(mailbox.feed);
      const GetRange = yield* resolveOperation('org.dxos.operation.sheet.getRange');
      const SetRange = yield* resolveOperation('org.dxos.operation.sheet.setRange');
      const spaceId = yield* Database.spaceId;

      // Only the mail after the last message counted, read off the sheet where the last run left its cursor.
      const begin = Annotation.get(sheet, Feed.CursorAnnotation).pipe(Option.getOrElse(() => Feed.START));
      const messages = yield* Feed.query(
        feed,
        Filter.and(Filter.type(DXN.make('org.dxos.type.message')), Filter.feedCursor({ begin })),
      ).run;
      if (messages.length === 0) {
        return { added: 0, senders: 0 };
      }

      // Add the new counts to the ones the sheet holds (row 1 is the header).
      const range = yield* Operation.invoke(GetRange, { sheet: Ref.make(sheet) }, { spaceId });
      const rows: ReadonlyArray<ReadonlyArray<unknown>> = Schema.is(Range)(range) ? range.values.slice(1) : [];
      const counted = pipe(
        rows,
        Array.flatMap(([email, count]) =>
          typeof email === 'string' && email !== '' ? [[email, Number(count)] as const] : [],
        ),
        Record.fromEntries,
      );

      // Run the new mail through the email pipeline's stats stage, which tallies each sender.
      const { db } = yield* Database.Service;
      const stats = emptyStats();
      yield* Stream.fromIterable(messages).pipe(
        statsStage,
        Pipeline.run({ sink: () => Effect.void }),
        Effect.provideService(EmailPipelineCtx, { db, stats, summaries: [] }),
      );
      const added = Record.fromEntries(stats.from);
      const totals = Record.union(counted, added, (before, after) => before + after);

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
        { spaceId },
      );
      const cursor = Feed.getCursor(messages.at(-1));
      if (cursor) {
        Obj.update(sheet, (sheet) => {
          Annotation.set(sheet, Feed.CursorAnnotation, cursor);
        });
      }

      console.log('counted', messages.length, 'new messages');
      return { added: messages.length, senders: Object.keys(totals).length };
    }),
  ),
);
