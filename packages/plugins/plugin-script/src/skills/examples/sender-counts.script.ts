//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import GetRange from 'dxn:org.dxos.operation.sheet.getRange' with { type: 'dx-operation' };
import SetRange from 'dxn:org.dxos.operation.sheet.setRange' with { type: 'dx-operation' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import Sheet from 'dxn:org.dxos.type.sheet' with { type: 'dx-type' };
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter, Query, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message } from '@dxos/types';

// Messages per page: the sheet is saved and the Cursor advanced after each one.
const PAGE = 20;

const SenderCounts = Operation.make({
  meta: { key: DXN.make('com.example.operation.senderCounts'), name: 'Sender counts' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    cursor: Schema.optional(Ref.Ref(Cursor.Cursor)),
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
    sheet: Schema.optional(Ref.Ref(Sheet)),
  })),
  output: Schema.Struct({ read: Schema.Number, senders: Schema.Number }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares, and the script writes the Cursor.
  types: [Cursor.Cursor],
});

export default SenderCounts.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      const sheet = input.sheet
        ? yield* Database.load(input.sheet)
        : (yield* Database.query(Filter.type(Sheet)).run).find((sheet) => sheet.name === 'Sender counts');
      if (mailbox === undefined || sheet === undefined) {
        return yield* Effect.die(new Error('This pipeline needs a mailbox and a "Sender counts" sheet.'));
      }
      const spaceId = yield* Database.spaceId;

      // Only the mail past the routine's Cursor, in feed order, so each message is counted once however often it runs.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const range = position?.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(
        yield* Database.load(mailbox.feed),
        Query.select(Filter.and(range, Filter.type(Message.Message))),
      ).run;

      // The totals the last run wrote, which this run adds the new mail to. A read from the start (a first run, a
      // reset, a run by hand) counts every message again, so it starts from nothing and replaces the old table.
      const { values } = yield* Operation.invoke(GetRange, { sheet: Ref.make(sheet) }, { spaceId });
      const counts = position?.max ? InboxStage.parseCounts(values) : {};
      const rows = position?.max ? 0 : values.length;

      yield* Stream.fromIterable(messages).pipe(
        InboxStage.senderCounts({
          counts,
          size: PAGE,
          save: (counts) =>
            Operation.invoke(
              SetRange,
              { sheet: Ref.make(sheet), cells: InboxStage.countCells(counts, { rows }) },
              { spaceId },
            ),
        }),
        Stream.grouped(PAGE),
        // Advance per page, after the page's counts are saved, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: sheet.name ?? 'Sender counts',
          sink: (page) =>
            Effect.gen(function* () {
              if (position) {
                Cursor.advance(position, Feed.getCursor(page[page.length - 1]));
                yield* Database.flush();
              }
            }),
        }),
        Effect.onError((cause) =>
          Effect.gen(function* () {
            if (position && !Cause.hasInterruptsOnly(cause)) {
              Cursor.recordError(position, Cause.pretty(cause).slice(0, 500));
              yield* Database.flush();
            }
          }),
        ),
      );
      // The stages may drop messages, so the last page can end before the last message read; a run with nothing new
      // still records that it ran.
      if (position) {
        Cursor.advance(position, messages.length > 0 ? Feed.getCursor(messages[messages.length - 1]) : undefined);
        yield* Database.flush();
      }

      console.log('counted', messages.length, 'new messages');
      return { read: messages.length, senders: Object.keys(counts).length };
    }),
  ),
);
