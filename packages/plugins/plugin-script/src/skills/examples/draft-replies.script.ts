//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import DraftEmail from 'dxn:org.dxos.operation.inbox.draftEmail' with { type: 'dx-operation' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Ref } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message } from '@dxos/types';

const DraftReplies = Operation.make({
  meta: { key: DXN.make('com.example.operation.draftReplies'), name: 'Draft replies' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
  })),
  output: Schema.Struct({ read: Schema.Number }),
  services: [Database.Service, AiService.AiService],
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

      // Only the mail past this pipeline's own position; a draft joins its thread through the inbox's Draft email.
      const { read } = yield* Source.feed(
        feed,
        { name: 'draft-replies', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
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
            Pipeline.run({ name: 'Draft replies' }),
          ),
      );

      console.log('read', read, 'new messages');
      return { read };
    }),
  ),
);
