//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Ref } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message, Organization, Person } from '@dxos/types';

const InboxContacts = Operation.make({
  meta: { key: DXN.make('com.example.operation.inboxContacts'), name: 'Contacts and organizations' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
  })),
  output: Schema.Struct({ read: Schema.Number, rejected: Schema.Record(Schema.String, Schema.Number) }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares, and the stage makes these.
  types: [Organization.Organization, Person.Person],
});

export default InboxContacts.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      if (mailbox === undefined) {
        return yield* Effect.die(new Error('This pipeline needs a mailbox.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // Who the owner corresponds with, read once from the whole mailbox without a model call.
      const correspondents = yield* InboxStage.correspondents(feed, mailbox.name ? [mailbox.name] : []);
      const rejected: InboxStage.Rejections = {};

      // Only the mail past this pipeline's own position; a sender already a contact is not saved again.
      const { read } = yield* Source.feed(
        feed,
        { name: 'inbox-contacts', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(InboxStage.contacts({ correspondents, rejected }), Pipeline.run({ name: 'Contacts' })),
      );

      console.log('read', read, 'new messages; senders turned down', JSON.stringify(rejected));
      return { read, rejected };
    }),
  ),
);
