//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { Filter, Obj, Order, Query, Ref, Relation, Tag } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder, type EchoTestPeer } from '@dxos/echo-client/testing';
import { Projection, ProjectionMount } from '@dxos/echo-orm';
import { OrderItem, Product, Order as SalesOrder } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EID } from '@dxos/keys';
import { Tagging, TagIndex, Text } from '@dxos/schema';
import { HasSubject, Organization, Person } from '@dxos/types';

import { type Sources, mounts, openSources, seedSpace } from '../testing/index.ts';
import { withLatencies } from './latency.ts';
import { isRelationTo } from './relation.ts';

const organizationsByName = Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc'));

const idsOf = (pages: readonly Projection.QueryPage[]) => pages.flatMap(({ objects }) => objects.map(({ id }) => id));

describe('mount', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let peer: EchoTestPeer;
  let scope: Scope.Closeable;
  let opened: Sources;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db, peer } = await builder.createDatabase({
      types: [
        Organization.Organization,
        Person.Person,
        SalesOrder,
        Product,
        OrderItem,
        Tag.Tag,
        TagIndex.TagIndex,
        Text.Text,
        HasSubject.HasSubject,
      ],
    }));
    scope = Scope.makeUnsafe();
    opened = await EffectEx.runPromise(
      openSources({ organizations: 200, contacts: 2_000, orders: 1_000, products: 10 }).pipe(Scope.provide(scope)),
    );
  });

  afterEach(async () => {
    await EffectEx.runPromise(Scope.close(scope, Exit.void));
    await builder.close();
  });

  /** Mounts the databases for as long as `within` is open. */
  const mount = (within: Scope.Scope = scope, latency = 0): Promise<ProjectionMount.Mounted> =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const refResolver = db.graph.createRefResolver({ context: { space: db.spaceId } });
        const projection = yield* Projection.make({
          mounts,
          adapters: withLatencies(opened.adapters, latency),
          ids: opened.ids,
          refResolver,
          spaceId: db.spaceId,
        });
        return yield* ProjectionMount.mount(db, projection);
      }).pipe(Scope.provide(within)),
    );

  const walk = async (mounted: ProjectionMount.Mounted, query: Query.Query<Obj.Unknown>, limit: number) => {
    const pages: Projection.QueryPage[] = [];
    let cursor: string | undefined;
    do {
      const page = await EffectEx.runPromise(mounted.runPage(query, { cursor, limit }));
      pages.push(page);
      cursor = page.next;
    } while (cursor !== undefined && pages.length < 100);
    return pages;
  };

  test('seeding a space again adds only what it lacks', async () => {
    await mount();
    const replicated = async () => {
      const objects = await db.query(Query.select(Filter.everything())).run();
      return objects.map((object) => Obj.getLabel(object)).sort();
    };
    const controller = new AbortController();
    controller.abort();
    await EffectEx.runPromise(seedSpace(db), { signal: controller.signal }).catch(() => undefined);
    expect(await replicated()).toEqual([]);

    // What a seed that stopped halfway leaves.
    db.add(Obj.make(Organization.Organization, { name: 'Aardvark Replicated Co', status: 'active' }));
    await EffectEx.runPromise(seedSpace(db));
    await EffectEx.runPromise(seedSpace(db));
    expect(await replicated()).toEqual(['Aardvark Replicated Co', 'Aaron Replicated']);
  });

  test('db.query returns mapped rows beside replicated objects', async () => {
    const local = db.add(Obj.make(Organization.Organization, { name: 'AAA Local Co' }));
    await db.flush({ indexes: true });

    const before = await db.query(Filter.type(Organization.Organization)).run();
    expect(before.map((organization) => organization.id)).toEqual([local.id]);

    await mount();
    const organizations = await db
      .query(Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc')).limit(10))
      .run();
    expect(organizations).toHaveLength(10);
    expect(organizations[0].id).toBe(local.id);
    expect(
      organizations.slice(1).every((organization) => Obj.instanceOf(Organization.Organization, organization)),
    ).toBe(true);
    expect(Obj.getMeta(organizations[1]).keys[0].source).toBe('crm');
  });

  test('a live query receives mapped rows', async () => {
    await mount();
    const result = db.query(Query.select(Filter.type(Organization.Organization, { status: 'active' })).limit(5));
    let unsubscribe = () => {};
    const received = new Promise<Organization.Organization[]>((resolve) => {
      unsubscribe = result.subscribe(
        (query) => {
          const results = query.results;
          if (results.length > 0) {
            resolve(results);
          }
        },
        { fire: true },
      );
    });
    const organizations = await received;
    unsubscribe();
    expect(organizations).toHaveLength(5);
    expect(organizations.every((organization) => organization.status === 'active')).toBe(true);
  });

  test('a ref from a replicated object to a mapped row resolves', async () => {
    await mount();
    const [organization] = await db.query(Query.select(Filter.type(Organization.Organization)).limit(1)).run();

    const person = db.add(Obj.make(Person.Person, { fullName: 'Local Person', organization: Ref.make(organization) }));
    await db.flush();
    expect(person.organization?.uri).toBe(Obj.getURI(organization));
    const [, mountName, id] = /^echo-fk:[^:]+:([^:]+):(.+)$/.exec(Obj.getURI(organization)) ?? [];
    expect([mountName, decodeURIComponent(id)]).toEqual(['crm', Obj.getMeta(organization).keys[0].id]);

    const target = await person.organization?.load();
    expect(target?.id).toBe(organization.id);
    expect(target?.name).toBe(organization.name);

    // The row was not copied into the space.
    expect(db.getObjectById(organization.id)).toBeUndefined();
  });

  test('a query of another space gets no mapped rows', async () => {
    await mount();
    const other = await peer.createDatabase();
    const query = Query.select(Filter.type(Organization.Organization)).limit(5);
    expect(await db.query(query).run()).toHaveLength(5);
    expect(await other.query(query).run()).toEqual([]);
    expect(await other.query(query.from([db, other])).run()).toHaveLength(5);
  });

  test('a live query loses the mapped rows when the mount closes', async () => {
    const local = db.add(Obj.make(Organization.Organization, { name: 'AAA Local Co' }));
    await db.flush({ indexes: true });
    const within = Scope.makeUnsafe();
    await mount(within);
    const result = db.query(organizationsByName.limit(5));
    const unsubscribe = result.subscribe(() => {}, { fire: true });
    await expect.poll(() => result.results.length).toBe(5);

    await EffectEx.runPromise(Scope.close(within, Exit.void));
    await expect.poll(() => result.results.map(({ id }) => id)).toEqual([local.id]);
    unsubscribe();
  });

  test('closing a mount that another has replaced leaves refs resolving', async () => {
    const first = Scope.makeUnsafe();
    await mount(first);
    await mount();
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    await EffectEx.runPromise(Scope.close(first, Exit.void));

    const person = db.add(Obj.make(Person.Person, { organization: Ref.make(organization) }));
    expect(person.organization?.uri).toBe(Obj.getURI(organization));
    expect((await person.organization?.load())?.id).toBe(organization.id);
  });

  test('a star on a mapped row is recorded in the space, and outlives the mount', async () => {
    const firstMount = Scope.makeUnsafe();
    await mount(firstMount);
    const index = db.add(TagIndex.make());
    const starred = await Tag.findOrCreate(db, {
      key: { source: Tag.CANONICAL_ORIGIN, id: 'starred' },
      label: 'Starred',
    });
    const uri = Obj.getURI(starred).toString();
    const query = Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc')).limit(3);
    const [first, second] = await db.query(query).run();

    Tagging.set(second, uri, { index });
    await db.flush();
    expect(Tagging.get(second, { index })).toEqual([uri]);
    expect(Tagging.get(first, { index })).toEqual([]);
    expect(TagIndex.bind(index).objects(uri)).toEqual([second.id]);

    // The row is still not an object of the space, and a new mount, which holds no objects yet, gives it the same id.
    expect(db.getObjectById(second.id)).toBeUndefined();
    await EffectEx.runPromise(Scope.close(firstMount, Exit.void));
    await mount();
    const again = await db.query(query).run();
    expect(
      again
        .filter((organization) => Tagging.get(organization, { index }).includes(uri))
        .map((organization) => organization.id),
    ).toEqual([second.id]);

    Tagging.unset(second, uri, { index });
    expect(Tagging.get(second, { index })).toEqual([]);
  });

  test('a relation ends on a mapped row, and the row is not copied into the space', async () => {
    const mounted = await mount();
    const [page] = await walk(mounted, organizationsByName, 5);
    const [organization] = page.objects;

    const note = db.add(Obj.make(Text.Text, { content: 'A note' }));
    const relation = db.add(
      Relation.make(HasSubject.HasSubject, { [Relation.Source]: note, [Relation.Target]: organization }),
    );
    await db.flush({ indexes: true });

    expect(Relation.getTargetURI(relation)).toBe(Obj.getURI(organization));
    expect(db.getObjectById(organization.id)).toBeUndefined();

    const [found] = await db.query(Filter.type(HasSubject.HasSubject)).run();
    expect(Relation.getTargetURI(found)).toBe(Relation.getTargetURI(relation));
    expect(Relation.getSource(found).id).toBe(note.id);
    expect(Relation.getTarget(found).id).toBe(organization.id);

    // No source holds relations, so a traversal over them is not sent to one.
    const traversal = Query.select(Filter.id(organization.id)).targetOf(HasSubject.HasSubject).source();
    await expect(db.query(traversal).run()).resolves.toBeDefined();
  });

  test('a relation that ends on a mapped row is found again after the space is loaded afresh', async () => {
    const first = Scope.makeUnsafe();
    const [page] = await walk(await mount(first), organizationsByName, 5);
    const [organization] = page.objects;
    const note = db.add(Obj.make(Text.Text, { content: 'A note' }));
    db.add(Relation.make(HasSubject.HasSubject, { [Relation.Source]: note, [Relation.Target]: organization }));
    await db.flush({ indexes: true });
    await EffectEx.runPromise(Scope.close(first, Exit.void));

    // What a second peer holds: the relation and the note from the space, and none of the mapped rows.
    await peer.reload();
    db = await peer.openLastDatabase();
    await mount();

    const [found] = await db.query(Filter.type(HasSubject.HasSubject)).run();
    expect(found).toBeDefined();
    expect(Relation.getSource(found).id).toBe(note.id);
    expect(Relation.getTarget(found).id).toBe(organization.id);
    expect(Relation.getTargetURI(found)).toBe(Obj.getURI(organization));
  });

  test('a ref to a row of a removed mount dangles, and resolves when the mount is set again', async () => {
    const first = Scope.makeUnsafe();
    await mount(first);
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const person = db.add(Obj.make(Person.Person, { fullName: 'Local Person', organization: Ref.make(organization) }));
    await db.flush();
    expect((await person.organization?.tryLoad())?.id).toBe(organization.id);
    await EffectEx.runPromise(Scope.close(first, Exit.void));
    expect(await person.organization?.tryLoad()).toBeUndefined();

    await peer.reload();
    db = await peer.openLastDatabase();
    const [reloaded] = await db.query(Filter.type(Person.Person, { fullName: 'Local Person' })).run();
    expect(await reloaded.organization?.tryLoad()).toBeUndefined();
    await mount();
    expect((await reloaded.organization?.tryLoad())?.name).toBe(organization.name);
  });

  test('a replicated object with the same foreign key is not what the ref resolves to', async () => {
    await mount();
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const twin = db.add(
      Obj.make(Organization.Organization, {
        [Obj.Meta]: { keys: [...Obj.getMeta(organization).keys] },
        name: 'Twin',
      }),
    );
    const person = db.add(Obj.make(Person.Person, { organization: Ref.make(organization) }));
    await db.flush({ indexes: true });
    const target = await person.organization?.load();
    expect(target?.id).toBe(organization.id);
    expect(target?.id).not.toBe(twin.id);
  });

  test('the load backend does not answer the earlier echo: form', async () => {
    await mount();
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const request = db.graph
      .createRefResolver({ context: { space: db.spaceId } })
      .resolve(EID.make({ spaceId: db.spaceId, entityId: organization.id }), { source: 'disk' });
    expect(await request.wait()).toBeUndefined();
    request.abort();
  });

  test('a ref of the earlier echo: form still loads the row, by a query for its id', async () => {
    await mount();
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const person = db.add(
      Obj.make(Person.Person, {
        organization: Ref.fromURI(EID.make({ spaceId: db.spaceId, entityId: organization.id })),
      }),
    );
    await db.flush();
    expect((await person.organization?.tryLoad())?.id).toBe(organization.id);
    expect((await person.organization?.load())?.id).toBe(organization.id);
  });

  test('a relation to a row of a removed mount is stored, and is returned when the mount is set again', async () => {
    const first = Scope.makeUnsafe();
    await mount(first);
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const note = db.add(Obj.make(Text.Text, { content: 'A note' }));
    db.add(Relation.make(HasSubject.HasSubject, { [Relation.Source]: note, [Relation.Target]: organization }));
    await db.flush({ indexes: true });
    await EffectEx.runPromise(Scope.close(first, Exit.void));

    await peer.reload();
    db = await peer.openLastDatabase();
    const relations = () => db.query(Filter.type(HasSubject.HasSubject)).run();
    expect(await relations()).toEqual([]);
    expect((await db.query(Filter.type(Text.Text)).run()).map(({ id }) => id)).toEqual([note.id]);

    await mount();
    await expect.poll(async () => (await relations()).length).toBe(1);
    const [found] = await relations();
    expect(Relation.getTargetURI(found)).toBe(Obj.getURI(organization));
  });

  test('a relation is matched to its target, mapped or replicated', async () => {
    await mount();
    const local = db.add(Obj.make(Organization.Organization, { name: 'AAA Local Co' }));
    await db.flush({ indexes: true });
    const organizations = await db.query(organizationsByName.limit(3)).run();
    expect(organizations).toHaveLength(3);
    const [replicated, mapped, other] = organizations;
    expect(replicated.id).toBe(local.id);
    expect(Obj.getMeta(mapped).keys[0].source).toBe('crm');
    for (const organization of [replicated, mapped]) {
      const note = db.add(Obj.make(Text.Text, { content: 'A note' }));
      const relation = db.add(
        Relation.make(HasSubject.HasSubject, { [Relation.Source]: note, [Relation.Target]: organization }),
      );
      expect(isRelationTo(relation, organization)).toBe(true);
      expect(isRelationTo(relation, other)).toBe(false);
    }
  });

  test('pages follow the cursor, with the replicated objects on the first', async () => {
    const local = db.add(Obj.make(Organization.Organization, { name: 'Zzz Local Co' }));
    await db.flush({ indexes: true });
    const mounted = await mount();

    const pages = await walk(mounted, organizationsByName, 60);
    expect(pages.map(({ objects }) => objects.length)).toEqual([61, 60, 60, 20]);
    expect(pages[0].objects[0].id).toBe(local.id);
    expect(new Set(idsOf(pages)).size).toBe(201);
    const names = pages
      .flatMap(({ objects }) => objects.slice(objects[0].id === local.id ? 1 : 0))
      .filter(Obj.instanceOf(Organization.Organization))
      .map(({ name }) => name ?? '');
    expect(names).toEqual([...names].sort());
  });

  test('two reads of one page at a time do not mix', async () => {
    const mounted = await mount();
    const [organizations, people, again] = await Promise.all(
      [organizationsByName, Query.select(Filter.type(Person.Person)), organizationsByName].map((query) =>
        EffectEx.runPromise(mounted.runPage(query, { limit: 5 })),
      ),
    );
    expect(organizations.objects.every(Obj.instanceOf(Organization.Organization))).toBe(true);
    expect(people.objects.every(Obj.instanceOf(Person.Person))).toBe(true);
    expect(idsOf([again])).toEqual(idsOf([organizations]));
  });

  test('a page that is no longer wanted does not hold up the next one', async () => {
    const latency = 200;
    const mounted = await mount(scope, latency);
    const start = performance.now();
    const controller = new AbortController();
    const dropped = ['a', 'b', 'c'].map((text) =>
      EffectEx.runPromise(mounted.runPage(organizationsByName.select(Filter.text(text)), { limit: 5 }), {
        signal: controller.signal,
      }),
    );
    controller.abort();
    const results = await Promise.allSettled(dropped);
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected', 'rejected']);
    const page = await EffectEx.runPromise(mounted.runPage(organizationsByName, { limit: 5 }));
    expect(page.objects).toHaveLength(5);
    expect(performance.now() - start).toBeLessThan(latency * 3);
  });

  test('a page whose source fails is empty and keeps its cursor', async () => {
    const mounted = await mount();
    const first = await EffectEx.runPromise(mounted.runPage(organizationsByName, { limit: 10 }));
    await EffectEx.runPromise(opened.sources.crm.unsafe('ALTER TABLE organizations RENAME TO gone'));
    const second = await EffectEx.runPromise(mounted.runPage(organizationsByName, { cursor: first.next, limit: 10 }));
    expect(first.next).toBeDefined();
    expect(second.next).toBe(first.next);
    expect(second.objects).toEqual([]);
    expect(second.sources).toMatchObject([{ mount: 'crm', state: 'failed' }]);
  });

  test('the people of an organization and their orders come from two databases', async () => {
    const mounted = await mount();
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const people = Query.select(Filter.id(organization.id)).referencedBy(Person.Person, 'organization');
    const orders = people.referencedBy(SalesOrder, 'contact').orderBy(Order.property('placedAt', 'desc'));

    const found = (await walk(mounted, people.orderBy(Order.property('fullName', 'asc')), 4))
      .flatMap(({ objects }) => objects)
      .filter(Obj.instanceOf(Person.Person));
    expect(found.length).toBeGreaterThan(0);
    expect((await found[0].organization?.load())?.id).toBe(organization.id);

    const pages = await walk(mounted, orders, 2);
    const received = pages.flatMap(({ objects }) => objects).filter(Obj.instanceOf(SalesOrder));
    expect(received.length).toBeGreaterThan(0);
    expect(pages[0].sources.map(({ mount }) => mount)).toEqual(['crm', 'sales']);
    const ids = new Set(found.map(({ id }) => id));
    for (const order of received) {
      const contact = await order.contact?.load();
      expect(ids.has(contact?.id ?? '')).toBe(true);
    }

    const [{ total }] = await EffectEx.runPromise(
      opened.sources.crm<{ total: number }>`SELECT COUNT(*) AS total FROM contacts
        WHERE org_id = (SELECT org_id FROM organizations ORDER BY title LIMIT 1)`,
    );
    expect(found).toHaveLength(total);
  });

  test('the items of an order join it to its products', async () => {
    await mount();
    const [order] = await db.query(Query.select(Filter.type(SalesOrder)).limit(1)).run();
    const items = await db.query(Query.select(Filter.id(order.id)).referencedBy(OrderItem, 'order')).run();
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect((await item.order.load()).id).toBe(order.id);
      expect((await item.product.load()).label).toBeTypeOf('string');
    }
    expect(items.reduce((sum, { quantity, unitPrice }) => sum + quantity * unitPrice, 0)).toBe(order.total);
  });
});
