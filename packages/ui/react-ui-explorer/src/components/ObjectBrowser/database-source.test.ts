//
// Copyright 2026 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test, vi } from 'vitest';

import { DXN, Entity, Format, Obj, Ref, Relation, Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { Employer, Organization, Person } from '@dxos/types';

import { SOURCE_PATH } from '../SchemaBrowser/index.ts';
import { type BrowserPage, type BrowserSource } from './browser-source.ts';
import { createDatabaseSource } from './database-source.ts';

/** Holds refs in a list, in a list of structs and in a map. */
class Production extends Type.makeObject<Production>(DXN.make('com.example.type.production', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    cast: Schema.Array(Ref.Ref(Person.Person)),
    crew: Schema.Array(Schema.Struct({ job: Schema.String, person: Ref.Ref(Person.Person) })),
    understudies: Schema.Record(Schema.String, Ref.Ref(Person.Person)),
  }),
) {}

class Account extends Type.makeObject<Account>(DXN.make('com.example.type.account', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    password: Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password)),
  }),
) {}

const TYPES = [Organization.Organization, Person.Person, Production, Employer.Employer, Account];
const ACCOUNT = Type.getTypename(Account);
const ORGANIZATION = Type.getTypename(Organization.Organization);
const PERSON = Type.getTypename(Person.Person);
const PRODUCTION = Type.getTypename(Production);
const EMPLOYER = Type.getTypename(Employer.Employer);

const ALL = { filter: '', limit: 100 };

describe('createDatabaseSource', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let source: BrowserSource;
  let registry: AtomRegistry.AtomRegistry;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    const peer = await builder.createPeer({ types: TYPES });
    db = await peer.createDatabase();
    source = createDatabaseSource(db, TYPES);
    registry = AtomRegistry.make();
  });

  afterEach(async () => {
    registry.dispose();
    await builder.close();
  });

  const watch = <T>(atom: Atom.Atom<T>) => {
    registry.mount(atom);
    return () => registry.get(atom);
  };

  const seed = async () => {
    const cyberdyne = db.add(Organization.make({ name: 'Cyberdyne Systems' }));
    const initech = db.add(Organization.make({ name: 'Initech' }));
    const ada = db.add(Person.make({ fullName: 'Ada Lovelace', organization: Ref.make(cyberdyne) }));
    const grace = db.add(Person.make({ fullName: 'Grace Hopper', organization: Ref.make(cyberdyne) }));
    const alan = db.add(Person.make({ fullName: 'Alan Turing', organization: Ref.make(initech) }));
    const play = db.add(
      Obj.make(Production, {
        name: 'Hamlet',
        cast: [Ref.make(grace), Ref.make(ada), Ref.make(grace)],
        crew: [{ job: 'Lights', person: Ref.make(alan) }],
        understudies: { ophelia: Ref.make(alan) },
      }),
    );
    const job = db.add(Employer.make({ [Relation.Source]: ada, [Relation.Target]: initech, role: 'Engineer' }));
    await db.flush({ indexes: true, secondaryIndexes: true });
    return { cyberdyne, initech, ada, grace, alan, play, job };
  };

  const anchorOf = (entity: Entity.Unknown) => ({ id: entity.id, uri: Entity.getURI(entity) });
  const idsOf = (page: BrowserPage | undefined) => page?.entities.map(({ id }) => id);
  const sorted = (page: BrowserPage | undefined) => idsOf(page)?.toSorted();

  test('counts objects by type', async ({ expect }) => {
    await seed();
    const counts = watch(source.counts);
    await vi.waitFor(() => expect(counts()).toMatchObject({ [ORGANIZATION]: 2, [PERSON]: 3, [PRODUCTION]: 1 }));
  });

  test('lists a type up to the limit, and says when there are more', async ({ expect }) => {
    await seed();
    const some = watch(source.query(PERSON, { filter: '', limit: 2 }));
    const all = watch(source.query(PERSON, { filter: '', limit: 3 }));
    await vi.waitFor(() => expect(some()).toMatchObject({ entities: { length: 2 }, truncated: true }));
    await vi.waitFor(() => expect(all()).toMatchObject({ entities: { length: 3 }, truncated: false }));
  });

  test('tells a type that has no objects from one still being read', async ({ expect }) => {
    const none = watch(source.query(PERSON, ALL));
    const noMatch = watch(source.query(PERSON, { ...ALL, filter: 'nobody' }));
    expect(noMatch()).toBeUndefined();
    await vi.waitFor(() => expect(none()).toEqual({ entities: [], truncated: false }));
    await vi.waitFor(() => expect(noMatch()).toEqual({ entities: [], truncated: false }));
  });

  test('finds an object by its name and not by its password', async ({ expect }) => {
    const account = db.add(Obj.make(Account, { name: 'Acme mail', password: 'hunter2' }));
    await db.flush({ indexes: true, secondaryIndexes: true });
    const byName = watch(source.query(ACCOUNT, { ...ALL, filter: 'acme' }));
    const byPassword = watch(source.query(ACCOUNT, { ...ALL, filter: 'hunter2' }));
    await vi.waitFor(() => expect(idsOf(byName())).toEqual([account.id]));
    await vi.waitFor(() => expect(idsOf(byPassword())).toEqual([]));
  });

  test('fills a page past the objects found only by their password', async ({ expect }) => {
    db.add(Obj.make(Account, { name: 'First', password: 'hunter2' }));
    db.add(Obj.make(Account, { name: 'Second', password: 'hunter2' }));
    const named = db.add(Obj.make(Account, { name: 'Hunter2 mail', password: 'other' }));
    await db.flush({ indexes: true, secondaryIndexes: true });
    const page = watch(source.query(ACCOUNT, { filter: 'hunter2', limit: 1 }));
    await vi.waitFor(() => expect(page()).toEqual({ entities: [named], truncated: false }));
  });

  test('finds objects of a type by parts of their words', async ({ expect }) => {
    const { ada, cyberdyne } = await seed();
    const people = watch(source.query(PERSON, { ...ALL, filter: 'LOVE' }));
    const both = watch(source.query(ORGANIZATION, { ...ALL, filter: 'cyber st' }));
    await vi.waitFor(() => expect(idsOf(people())).toEqual([ada.id]));
    await vi.waitFor(() => expect(idsOf(both())).toEqual([cyberdyne.id]));
  });

  test('finds an object once the index has caught up with it', async ({ expect }) => {
    await seed();
    const people = watch(source.query(PERSON, { ...ALL, filter: 'clarke' }));
    const joan = db.add(Person.make({ fullName: 'Joan Clarke' }));
    await vi.waitFor(() => expect(idsOf(people())).toEqual([joan.id]), { timeout: 4_000 });
  });

  test('follows refs in every collection, each target once, in the order of the refs', async ({ expect }) => {
    const { ada, grace, alan, play, cyberdyne, initech } = await seed();
    const cast = watch(source.targets([anchorOf(play)], 'cast', ALL));
    const crew = watch(source.targets([anchorOf(play)], 'crew.person', ALL));
    const understudies = watch(source.targets([anchorOf(play)], 'understudies', ALL));
    const employers = watch(source.targets([anchorOf(alan), anchorOf(ada), anchorOf(grace)], 'organization', ALL));
    await vi.waitFor(() => expect(idsOf(cast())).toEqual([grace.id, ada.id]));
    await vi.waitFor(() => expect(idsOf(crew())).toEqual([alan.id]));
    await vi.waitFor(() => expect(idsOf(understudies())).toEqual([alan.id]));
    await vi.waitFor(() => expect(idsOf(employers())).toEqual([initech.id, cyberdyne.id]));
  });

  test('follows a ref that changes', async ({ expect }) => {
    const { ada, cyberdyne, initech } = await seed();
    const employer = watch(source.targets([anchorOf(ada)], 'organization', ALL));
    await vi.waitFor(() => expect(idsOf(employer())).toEqual([cyberdyne.id]));
    Obj.update(ada, (ada) => {
      ada.organization = Ref.make(initech);
    });
    await vi.waitFor(() => expect(idsOf(employer())).toEqual([initech.id]));
  });

  test('finds what refers to any of the objects, through every collection', async ({ expect }) => {
    const { cyberdyne, initech, ada, grace, alan, play } = await seed();
    const people = watch(source.incoming([anchorOf(cyberdyne)], PERSON, 'organization', ALL));
    const either = watch(source.incoming([anchorOf(cyberdyne), anchorOf(initech)], PERSON, 'organization', ALL));
    const cast = watch(source.incoming([anchorOf(ada), anchorOf(grace)], PRODUCTION, 'cast', ALL));
    const crew = watch(source.incoming([anchorOf(alan)], PRODUCTION, 'crew.person', ALL));
    const understudies = watch(source.incoming([anchorOf(alan)], PRODUCTION, 'understudies', ALL));
    const none = watch(source.incoming([anchorOf(ada)], PRODUCTION, 'understudies', ALL));
    await vi.waitFor(() => expect(sorted(people())).toEqual([ada.id, grace.id].toSorted()));
    await vi.waitFor(() => expect(sorted(either())).toEqual([ada.id, grace.id, alan.id].toSorted()));
    await vi.waitFor(() => expect(idsOf(cast())).toEqual([play.id]));
    await vi.waitFor(() => expect(idsOf(crew())).toEqual([play.id]));
    await vi.waitFor(() => expect(idsOf(understudies())).toEqual([play.id]));
    await vi.waitFor(() => expect(none()).toEqual({ entities: [], truncated: false }));
  });

  test('finds a new object that refers to the selection', async ({ expect }) => {
    const { initech, alan } = await seed();
    const people = watch(source.incoming([anchorOf(initech)], PERSON, 'organization', ALL));
    await vi.waitFor(() => expect(idsOf(people())).toEqual([alan.id]));
    const joan = db.add(Person.make({ fullName: 'Joan Clarke', organization: Ref.make(initech) }));
    await db.flush({ indexes: true, secondaryIndexes: true });
    await vi.waitFor(() => expect(sorted(people())).toEqual([alan.id, joan.id].toSorted()));
  });

  test('narrows what refers to the selection, and says when there are more', async ({ expect }) => {
    const { cyberdyne, ada } = await seed();
    const filtered = watch(
      source.incoming([anchorOf(cyberdyne)], PERSON, 'organization', { filter: 'ADA ve', limit: 1 }),
    );
    const some = watch(source.incoming([anchorOf(cyberdyne)], PERSON, 'organization', { filter: '', limit: 1 }));
    await vi.waitFor(() => expect(filtered()).toMatchObject({ entities: [{ id: ada.id }], truncated: false }));
    await vi.waitFor(() => expect(some()).toMatchObject({ entities: { length: 1 }, truncated: true }));
  });

  test('finds relations by either end, and leads from them to the other', async ({ expect }) => {
    const { ada, initech, job } = await seed();
    const ofPerson = watch(source.relations([anchorOf(ada)], EMPLOYER, 'source', ALL));
    const ofOrganization = watch(source.relations([anchorOf(initech)], EMPLOYER, 'target', ALL));
    const person = watch(source.targets([anchorOf(job)], SOURCE_PATH, ALL));
    await vi.waitFor(() => expect(idsOf(ofPerson())).toEqual([job.id]));
    await vi.waitFor(() => expect(idsOf(ofOrganization())).toEqual([job.id]));
    await vi.waitFor(() => expect(idsOf(person())).toEqual([ada.id]));
  });

  test('names what the listed objects refer to', async ({ expect }) => {
    const { ada, alan, job, cyberdyne, initech } = await seed();
    const titles = watch(source.titles([ada, alan, job]));
    await vi.waitFor(() =>
      expect(titles()).toEqual({
        [Ref.make(cyberdyne).uri]: 'Cyberdyne Systems',
        [Ref.make(initech).uri]: 'Initech',
        [Relation.getSourceURI(job)]: 'Ada Lovelace',
      }),
    );
  });
});
