//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { type Database, DXN, type Feed, Filter, Query, Ref, Type } from '@dxos/echo';
import { Table } from '@dxos/react-ui-table/types';
import { ViewModel } from '@dxos/schema';
import { Message } from '@dxos/types';

export const SENDER_TYPENAME = 'com.example.type.sender';

/**
 * One row per person who has written in. Stored in the space, as a table made in the app is, so the script finds it the
 * way it would find a user's own type: through the space's types.
 */
export const Sender = Type.makeObject(DXN.make(SENDER_TYPENAME, '0.1.0'))(
  Schema.Struct({
    name: Schema.optional(Schema.String).annotate({ title: 'Name' }),
    email: Schema.optional(Schema.String).annotate({ title: 'Email' }),
    messages: Schema.optional(Schema.Number).annotate({ title: 'Messages' }),
  }),
);

/**
 * Recounts every sender's messages in the Support mailbox into the Senders table. It recounts rather than adding the
 * one new message, so a run is correct however many messages arrived since the last.
 */
export const TALLY_SCRIPT = `import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { DXN, Database, Filter, Obj, Query, Type } from '@dxos/echo';

const TallySenders = Operation.make({
  meta: { key: DXN.make('com.example.operation.tallySenders'), name: 'Tally senders' },
  input: Schema.Any,
  output: Schema.Struct({ senders: Schema.Number, messages: Schema.Number }),
  services: [Database.Service],
});

export default TallySenders.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const mailboxes = yield* Database.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run;
      const mailbox = mailboxes.find((mailbox) => mailbox.name === 'Support');
      const feed = yield* Database.load(mailbox.feed);
      const messages = yield* Database.query(
        Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed),
      ).run;

      const counts = new Map();
      for (const message of messages) {
        const email = message.sender.email;
        const entry = counts.get(email) ?? { name: message.sender.name ?? email, count: 0 };
        entry.count += 1;
        counts.set(email, entry);
      }

      const types = yield* Database.query(Filter.type(Type.Type)).run;
      const senderType = types.find((type) => Type.getTypename(type) === '${SENDER_TYPENAME}');
      const rows = yield* Database.query(Filter.type(senderType)).run;
      for (const [email, { name, count }] of counts) {
        const row = rows.find((row) => row.email === email);
        if (row) {
          Obj.update(row, (row) => {
            row.messages = count;
          });
        } else {
          yield* Database.add(Obj.make(Type.assertObject(senderType), { name, email, messages: count }));
        }
      }

      console.log('tallied', messages.length, 'messages from', counts.size, 'senders');
      return { senders: counts.size, messages: messages.length };
    }),
  ),
);
`;

export type Tally = {
  readonly table: Table.Table;
  readonly script: Script.Script;
  /** Absent when the story leaves automating the script to the viewer. */
  readonly routine?: Routine.Routine;
};

export type SeedTallyOptions = {
  /** Whether to add the routine that runs the script on new mail; without it, the viewer adds it. */
  readonly routine?: boolean;
};

/**
 * Seeds the routine stories: the Senders table, the script that fills it, and (unless left out) a routine whose trigger
 * fires the script — the `Script` itself, with no registry record between — on every message the mailbox's feed
 * receives.
 */
export const seedTally = async (
  db: Database.Database,
  feed: Feed.Feed,
  { routine: withRoutine = true }: SeedTallyOptions = {},
): Promise<Tally> => {
  const type = await db.addType(Sender);
  Type.update(type, (type) => {
    type.name = 'Sender';
  });
  const { view, jsonSchema } = await ViewModel.makeFromDatabase({
    db,
    typename: SENDER_TYPENAME,
    fields: ['name', 'messages'],
  });
  const table = db.add(Table.make({ name: 'Senders', view, jsonSchema }));
  const script = db.add(Script.make({ name: 'Tally senders', source: TALLY_SCRIPT }));
  if (!withRoutine) {
    await db.flush({ indexes: true });
    return { table, script };
  }
  // A subscription on the feed's messages rather than a feed trigger: a feed trigger reads items by the position sync
  // assigns them, and the story's client has no EDGE to sequence its feed.
  const trigger = Trigger.make({
    runnable: Ref.make(script),
    spec: Trigger.specSubscription(Query.select(Filter.type(Message.Message)).from(feed)),
    enabled: true,
  });
  const routine = db.add(
    Routine.make({
      name: 'Tally senders on new mail',
      spec: { kind: 'runnable', runnable: Ref.make(script) },
      triggers: [Ref.make(trigger)],
    }),
  );
  await db.flush({ indexes: true });
  return { table, script, routine };
};
