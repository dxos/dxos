//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

// An aggregate, recomputed on every run: it reads the WHOLE feed with `Feed.query` to recount each company's email and
// rewrites the table. Never copy this read for per-message work (a contact, a task, a summary, any model call):
// that reads only the items past the routine's Cursor and advances it, so each message is processed once.
// The recount still advances the Cursor when it is done, which is how the routine shows what it has read.

import SetRange from 'dxn:org.dxos.operation.sheet.setRange' with { type: 'dx-operation' };
import * as Array from 'effect/Array';
import * as Effect from 'effect/Effect';
import { pipe } from 'effect/Function';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Pipeline, Source, Stage } from '@dxos/pipeline';
import { Message } from '@dxos/types';

const CountCompanies = Operation.make({
  meta: { key: DXN.make('com.example.operation.countCompanies'), name: 'Email counts by company' },
  // The routine binds its position Cursor as `cursor`; a run outside a routine has none.
  input: Source.Input.mapFields((fields) => ({ ...fields, cursor: Schema.optional(Ref.Ref(Cursor.Cursor)) })),
  output: Schema.Struct({ counted: Schema.Number, companies: Schema.Number }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares, and the script writes the Cursor.
  types: [Cursor.Cursor],
});

// Addresses anyone can have, which say nothing about the company a message came from.
const FREE_MAIL = ['gmail.com', 'outlook.com', 'yahoo.com', 'hotmail.com', 'icloud.com'];

// The mailbox field this script reads, since the mailbox type lives in its plugin.
const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });

export default CountCompanies.pipe(
  Operation.withHandler(({ cursor }) =>
    Effect.gen(function* () {
      const [mailbox]: unknown[] = yield* Database.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run;
      const sheets = yield* Database.query(Filter.type(DXN.make('org.dxos.type.sheet'))).run;
      const sheet = sheets.find((sheet) => sheet.name === 'Email counts');
      if (!Schema.is(Mailbox)(mailbox) || sheet === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox and an "Email counts" sheet.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // 1. Read the feed.
      const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;

      // 2. One stage per step; the sink is the one place that counts.
      const totals: { [company: string]: number } = {};
      yield* Stream.fromIterable(messages).pipe(
        Stage.map('company', (message: Message.Message) => Effect.succeed(message.sender.email?.split('@')[1])),
        Stage.filter('skip-free-mail', (company: string) => !FREE_MAIL.includes(company)),
        Pipeline.run({
          sink: (company) =>
            Effect.sync(() => {
              totals[company] = (totals[company] ?? 0) + 1;
            }),
        }),
      );

      // 3. Write the whole table, so a run replaces the counts the last one wrote.
      const cells = pipe(
        Object.entries(totals),
        Array.flatMap(([company, count], index) => [
          [`A${index + 2}`, company] as const,
          [`B${index + 2}`, count] as const,
        ]),
        Record.fromEntries,
      );
      yield* Operation.invoke(
        SetRange,
        { sheet: Ref.make(sheet), cells: { A1: 'Company', B1: 'Count', ...cells } },
        { spaceId: yield* Database.spaceId },
      );

      // Every message is in the table now, so the routine's position is the last one read.
      if (cursor) {
        const position = yield* Database.load(cursor);
        Cursor.advance(position, messages.length > 0 ? Feed.getCursor(messages[messages.length - 1]) : undefined);
        yield* Database.flush();
      }

      console.log('counted', messages.length, 'messages from', Object.keys(totals).length, 'companies');
      return { counted: messages.length, companies: Object.keys(totals).length };
    }),
  ),
);
