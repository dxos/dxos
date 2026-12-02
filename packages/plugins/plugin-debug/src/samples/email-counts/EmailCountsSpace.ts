//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Database, DXN, Feed, Obj, Ref, Tag, Type } from '@dxos/echo';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Table } from '@dxos/react-ui-table/types';
import { TagIndex, ViewModel } from '@dxos/schema';
import { type Actor, Message } from '@dxos/types';

//
// A small inbox beside a "Contacts" table whose email counts are all zero: the script demo asks the
// assistant for a script that fills them in from the mail. Spec: `CONTENT.md`.
//

const reference = () => (process.env.NOW ? new Date(process.env.NOW) : new Date());

const person = (name: string, email: string): Actor.Actor => ({ role: 'user', name, email });

export const PEOPLE: ReadonlyArray<Actor.Actor> = [
  person('Alice Park', 'alice@example.com'),
  person('Bob Okafor', 'bob@example.com'),
  person('Carol Diaz', 'carol@example.com'),
];

const [alice, bob, carol] = PEOPLE;

/** Six messages: three from Alice, two from Bob, one from Carol. */
export const EMAIL_SEEDS: ReadonlyArray<{ from: Actor.Actor; subject: string; body: string; minutesAgo: number }> = [
  { from: alice, subject: 'Launch checklist', body: 'Here is the checklist for Thursday.', minutesAgo: 20 },
  { from: bob, subject: 'Invoice #1042', body: 'The invoice for October is attached.', minutesAgo: 45 },
  { from: alice, subject: 'Re: Launch checklist', body: 'One more item: the press note.', minutesAgo: 70 },
  { from: carol, subject: 'Coffee next week?', body: 'Free on Tuesday morning?', minutesAgo: 110 },
  { from: bob, subject: 'Re: Invoice #1042', body: 'Paid, thanks!', minutesAgo: 160 },
  { from: alice, subject: 'Slides for the board', body: 'Draft slides are in the shared folder.', minutesAgo: 230 },
];

/**
 * The table's type is stored in the space, as a table made in the app has: an agent finds it the way it finds a
 * user's own type, through the space's types, not a typename it was told.
 */
export const Contact = Type.makeObject(DXN.make('com.example.type.contact', '0.1.0'))(
  Schema.Struct({
    name: Schema.optional(Schema.String).annotate({ title: 'Name' }),
    email: Schema.optional(Schema.String).annotate({ title: 'Email' }),
    emails: Schema.optional(Schema.Number).annotate({ title: 'Emails' }),
  }),
);

export type InboxResult = { mailbox: Mailbox.Mailbox };

export const Inbox: SampleSpace.Partial<InboxResult> = SampleSpace.partial('emailCountsInbox', {
  schemas: [Feed.Feed, Mailbox.Mailbox, Message.Message, Tag.Tag, TagIndex.TagIndex],
  run: () =>
    Effect.gen(function* () {
      const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
      const feed = mailbox.feed.target;
      if (!feed) {
        return yield* Effect.fail(new SampleSpace.SampleSpaceError({ context: { reason: 'mailbox-incomplete' } }));
      }
      const now = (yield* SampleSpace.Clock).now.getTime();
      const messages = EMAIL_SEEDS.map((seed) =>
        Message.make({
          created: new Date(now - seed.minutesAgo * 60_000).toISOString(),
          sender: seed.from,
          blocks: [{ _tag: 'text', text: seed.body }],
          properties: { subject: seed.subject, to: 'me@example.com' },
        }),
      );
      yield* SampleSpace.appendToFeed(feed, messages);
      return { mailbox };
    }),
});

export type ContactsResult = { table: Table.Table };

export const Contacts: SampleSpace.Partial<ContactsResult> = SampleSpace.partial('emailCountsContacts', {
  schemas: [Table.Table],
  run: () =>
    Effect.gen(function* () {
      const type = yield* Database.addType(Contact);
      Type.update(type, (type) => {
        type.name = 'Contact';
      });
      const { db } = yield* Database.Service;
      const { view, jsonSchema } = yield* Effect.promise(() =>
        ViewModel.makeFromDatabase({ db, typename: Type.getTypename(type), fields: ['name', 'email', 'emails'] }),
      );
      const table = yield* Database.add(Table.make({ name: 'Contacts', view, jsonSchema }));
      for (const { name, email } of PEOPLE) {
        yield* Database.add(Obj.make(Type.assertObject(type), { name, email, emails: 0 }));
      }
      // In a collection, so the table is one click away in the navtree.
      yield* SampleSpace.collection('People', [Ref.make(table)]);
      return { table };
    }),
});

const partials = { inbox: Inbox, contacts: Contacts };

/** An inbox and a contacts table with an empty email count per person. */
export const make = (): SampleSpace.Definition<typeof partials, void> =>
  SampleSpace.make({
    space: { name: 'Email counts', icon: 'code', hue: 'sky' },
    reference: reference(),
    partials,
    build: (partials) =>
      Effect.gen(function* () {
        yield* partials.inbox();
        yield* partials.contacts();
      }),
  });

export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({
    id: 'org.dxos.plugin-debug.template.email-counts',
    description: 'An inbox and a Contacts table whose email counts a script fills in.',
    definition: make(),
  });
