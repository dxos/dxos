//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import Kanban from 'dxn:org.dxos.type.kanban' with { type: 'dx-type' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter, Query, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message, Organization, Person } from '@dxos/types';

// Messages per page: the Cursor advances after each one.
const PAGE = 20;

const SalesFunnel = Operation.make({
  meta: { key: DXN.make('com.example.operation.salesFunnel'), name: 'Sales funnel' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    cursor: Schema.optional(Ref.Ref(Cursor.Cursor)),
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
    board: Schema.optional(Ref.Ref(Kanban)),
  })),
  output: Schema.Struct({ read: Schema.Number }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the contacts stage makes these.
  types: [Cursor.Cursor, Organization.Organization, Person.Person],
});

export default SalesFunnel.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      const board = input.board
        ? yield* Database.load(input.board)
        : (yield* Database.query(Filter.type(Kanban)).run).find((board) => board.name === 'Sales funnel');
      if (mailbox === undefined || board === undefined) {
        return yield* Effect.die(new Error('This pipeline needs a mailbox and a "Sales funnel" board.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // Read once without a model call: who the owner corresponds with, and each organization's mail.
      const correspondents = yield* InboxStage.correspondents(feed, mailbox.name ? [mailbox.name] : []);
      const mailOf = yield* InboxStage.correspondence(feed);

      // Only the mail past the routine's Cursor, in feed order, so each message reaches each stage once however often
      // the pipeline runs; a run by hand has no Cursor, reads the whole feed and advances nothing.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const range = position?.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(feed, Query.select(Filter.and(range, Filter.type(Message.Message)))).run;

      yield* Stream.fromIterable(messages).pipe(
        InboxStage.contacts({ correspondents }),
        InboxStage.funnel({ board, mailOf }),
        Stream.grouped(PAGE),
        // Advance per page, once the stages have saved the page's work, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: board.name ?? 'Sales funnel',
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

      console.log('read', messages.length, 'new messages');
      return { read: messages.length };
    }),
  ),
);
