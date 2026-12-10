//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import DraftEmail from 'dxn:org.dxos.operation.inbox.draftEmail' with { type: 'dx-operation' };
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
import { Message } from '@dxos/types';

// Messages per page: the Cursor advances after each one.
const PAGE = 20;

const DraftReplies = Operation.make({
  meta: { key: DXN.make('com.example.operation.draftReplies'), name: 'Draft replies' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    cursor: Schema.optional(Ref.Ref(Cursor.Cursor)),
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
  })),
  output: Schema.Struct({ read: Schema.Number }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the script writes the Cursor.
  types: [Cursor.Cursor],
});

export default DraftReplies.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      if (mailbox === undefined) {
        return yield* Effect.die(new Error('This pipeline needs a mailbox.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // Read once without a model call: the owner's own addresses, each thread's earlier messages, and the messages
      // that already have a reply draft.
      const owner = yield* InboxStage.ownerAddresses(feed, mailbox.name ? [mailbox.name] : []);
      const threadOf = yield* InboxStage.threads(feed);
      const drafted = yield* InboxStage.draftedMessages();
      const spaceId = yield* Database.spaceId;

      // Only the mail past the routine's Cursor, in feed order, so each message reaches each stage once however often
      // the pipeline runs; a run by hand has no Cursor, reads the whole feed and advances nothing.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const range = position?.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(feed, Query.select(Filter.and(range, Filter.type(Message.Message)))).run;

      yield* Stream.fromIterable(messages).pipe(
        InboxStage.drafts({
          threadOf,
          owner,
          drafted,
          save: (message, reply) =>
            Operation.invoke(
              DraftEmail,
              { mailbox: Ref.make(mailbox), replyTo: Ref.make(message), to: '', subject: '', body: reply },
              { spaceId },
            ).pipe(Effect.as(true)),
        }),
        Stream.grouped(PAGE),
        // Advance per page, once the stages have saved the page's work, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: 'Draft replies',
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
