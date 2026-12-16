//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Trace from '@dxos/compute/Trace';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { AccessToken, Connection, Cursor } from '@dxos/link';
import * as Binding from '@dxos/plugin-connector/Binding';
import { Organization, Person } from '@dxos/types';

import { type ContactsDataset, JmapContactsApi } from '#services';

import { JMAP_CONTACTS_CONNECTOR_ID, JMAP_DEFAULT_HOST, JMAP_DOMAIN } from '../../../constants.ts';
import { JmapCapabilityMissingError } from '../../../errors.ts';
import { TEST_ADDRESS_BOOK_ID, generateContactsDataset, makeContactCard } from '../../../testing/contacts-fixtures.ts';
import { syncAddressBook } from './sync.ts';

const TYPES = [Person.Person, Organization.Organization, AccessToken.AccessToken, Connection.Connection, Cursor.Cursor];

describe('address book sync against a mock JMAP Contacts API', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('a first run upserts every card in the address book and stores the state', async ({ expect }) => {
    const { db, connection, binding } = await seed(builder);
    const dataset: ContactsDataset = {
      ...generateContactsDataset({ count: 3, state: 's1' }),
      // A card in another address book is not synced.
      cards: [...generateContactsDataset({ count: 3 }).cards, makeContactCard(9, { addressBookIds: { other: true } })],
    };

    const { upserted } = await run(db, connection, dataset);

    expect(upserted).toBe(3);
    const people = await queryPeople(db);
    expect(people.map((person) => person.fullName).sort()).toEqual(['Contact 0', 'Contact 1', 'Contact 2']);
    expect(Cursor.isExternal(binding) && Cursor.readToken(binding)).toBe('s1');
  });

  test('merges a card into the Person mail sync already made for its email', async ({ expect }) => {
    const { db, connection } = await seed(builder);
    const known = db.add(Person.make({ emails: [{ value: 'contact0@example.com' }] }));
    await db.flush({ indexes: true });

    const { upserted } = await run(db, connection, generateContactsDataset({ count: 1, state: 's1' }));

    expect(upserted).toBe(0);
    const people = await queryPeople(db);
    expect(people).toHaveLength(1);
    expect(known.fullName).toBe('Contact 0');
    expect(Obj.getKeys(known, JMAP_DOMAIN).map((key) => key.id)).toEqual(['card-0']);
  });

  test('an incremental run applies created, updated, moved and destroyed cards', async ({ expect }) => {
    const { db, connection, binding } = await seed(builder);
    const initial = generateContactsDataset({ count: 3, state: 's1' });
    await run(db, connection, initial);

    const updated = makeContactCard(0, {
      emails: { e1: { address: 'contact0@example.com' }, e2: { address: 'zero@example.com' } },
    });
    const created = makeContactCard(5);
    const moved = makeContactCard(1, { addressBookIds: { other: true } });
    const dataset: ContactsDataset = {
      ...initial,
      state: 's3',
      cards: [updated, moved, created],
      changeLog: [
        { sinceState: 's1', newState: 's2', created: ['card-5'], updated: ['card-0'] },
        { sinceState: 's2', newState: 's3', updated: ['card-1'], destroyed: ['card-2'] },
      ],
    };

    const { upserted } = await run(db, connection, dataset);

    expect(upserted).toBe(1);
    const people = await queryPeople(db);
    // Removed cards unlink their Person rather than deleting it.
    expect(people).toHaveLength(4);
    const byName = new Map(people.map((person) => [person.fullName, person]));
    // An update merges like the Google sync: new addresses are added, filled scalars are kept.
    expect(byName.get('Contact 0')?.emails?.map((email) => email.value)).toEqual([
      'contact0@example.com',
      'zero@example.com',
    ]);
    expect(byName.has('Contact 5')).toBe(true);
    const keysOf = (name: string) => {
      const person = byName.get(name);
      return person ? Obj.getKeys(person, JMAP_DOMAIN).map((key) => key.id) : undefined;
    };
    expect(keysOf('Contact 0')).toEqual(['card-0']);
    expect(keysOf('Contact 1')).toEqual([]);
    expect(keysOf('Contact 2')).toEqual([]);
    expect(Cursor.isExternal(binding) && Cursor.readToken(binding)).toBe('s3');
  });

  test('a state the server can no longer diff from falls back to the full listing', async ({ expect }) => {
    const { db, connection, binding } = await seed(builder);
    await run(db, connection, generateContactsDataset({ count: 2, state: 'old' }));

    const { upserted } = await run(db, connection, generateContactsDataset({ count: 3, state: 'fresh' }));

    expect(upserted).toBe(1);
    expect(await queryPeople(db)).toHaveLength(3);
    expect(Cursor.isExternal(binding) && Cursor.readToken(binding)).toBe('fresh');
  });

  test('a token without the contacts capability fails with a readable error', async ({ expect }) => {
    const { db, connection } = await seed(builder);
    const error = await run(db, connection, generateContactsDataset({ contacts: false })).then(
      () => undefined,
      (failure: unknown) => failure,
    );
    expect(error).toBeInstanceOf(JmapCapabilityMissingError);
    expect(error instanceof Error && error.message).toContain('contacts');
  });
});

const seed = async (builder: EchoTestBuilder) => {
  const { db } = await builder.createDatabase({ types: TYPES });
  const accessToken = db.add(AccessToken.make({ source: JMAP_DEFAULT_HOST, token: 'token' }));
  const connection = db.add(
    Connection.make({ connectorId: JMAP_CONTACTS_CONNECTOR_ID, accessToken: Ref.make(accessToken) }),
  );
  // Contacts bindings are targetless: the cursor targets the connection, one per address book.
  const binding = db.add(
    Cursor.makeExternal({
      source: Ref.make(accessToken),
      target: Ref.make(connection),
      externalId: TEST_ADDRESS_BOOK_ID,
      label: 'Personal',
    }),
  );
  await db.flush({ indexes: true });
  return { db, connection, binding };
};

const run = (db: Database.Database, connection: Connection.Connection, dataset: ContactsDataset) =>
  EffectEx.runPromise(
    Binding.syncAll({ connection: Ref.make(connection), sync: syncAddressBook }).pipe(
      Effect.map(({ outputs }) => ({ upserted: outputs.reduce((total, output) => total + output.upserted, 0) })),
      Effect.provide(Layer.mergeAll(JmapContactsApi.mock(dataset), Trace.writerLayerNoop, Database.layer(db))),
    ),
  );

const queryPeople = (db: Database.Database) => db.query(Query.select(Filter.type(Person.Person))).run();
