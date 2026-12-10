//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import GetRange from 'dxn:org.dxos.operation.sheet.getRange' with { type: 'dx-operation' };
import SetRange from 'dxn:org.dxos.operation.sheet.setRange' with { type: 'dx-operation' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import Sheet from 'dxn:org.dxos.type.sheet' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Ref } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message } from '@dxos/types';

const SenderCounts = Operation.make({
  meta: { key: DXN.make('com.example.operation.senderCounts'), name: 'Sender counts' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
    sheet: Schema.optional(Ref.Ref(Sheet)),
  })),
  output: Schema.Struct({ read: Schema.Number, senders: Schema.Number }),
  services: [Database.Service],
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

      // The totals the last run wrote, which this run adds the new mail to.
      const { values } = yield* Operation.invoke(GetRange, { sheet: Ref.make(sheet) }, { spaceId });
      const counts = InboxStage.parseCounts(values);

      // Only the mail past this pipeline's own position, so each message is counted once however often it runs.
      const { read } = yield* Source.feed(
        yield* Database.load(mailbox.feed),
        { name: 'sender-counts', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
            InboxStage.senderCounts({
              counts,
              save: (counts) =>
                Operation.invoke(
                  SetRange,
                  { sheet: Ref.make(sheet), cells: InboxStage.countCells(counts) },
                  { spaceId },
                ),
            }),
            Pipeline.run({ name: sheet.name ?? 'Sender counts' }),
          ),
      );

      console.log('counted', read, 'new messages');
      return { read, senders: Object.keys(counts).length };
    }),
  ),
);
