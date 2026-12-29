//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import type * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Scope from 'effect/Scope';
import { afterEach, beforeEach, describe, test, vi } from 'vitest';

import { Entity, Obj, Ref, Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { HttpAdapter, type Mount, OpenAlex, Projection, ProjectionMount, type SourceAdapter } from '@dxos/echo-orm';
import {
  type OpenAlexService,
  OrderItem,
  Product,
  Order as SalesOrder,
  makeOpenAlexService,
} from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Employer, Organization, Person } from '@dxos/types';

import { mounts, openIds, openSources } from '../testing/index.ts';
import { makeAddressResolver } from './addresses.ts';
import { withLatencies } from './latency.ts';

const TYPES = [
  Organization.Organization,
  Person.Person,
  SalesOrder,
  Product,
  OrderItem,
  Publication.Publication,
  Employer.Employer,
];
const ORGANIZATION = Type.getTypename(Organization.Organization);
const PERSON = Type.getTypename(Person.Person);
const ORDER = Type.getTypename(SalesOrder);
const ITEM = Type.getTypename(OrderItem);
const WORK = Type.getTypename(Publication.Publication);
const EMPLOYER = Type.getTypename(Employer.Employer);

/** The column browser over a mounted source, which is what its stories show. */
describe('column browser over a mount', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let scope: Scope.Closeable;
  let registry: AtomRegistry.AtomRegistry;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({ types: TYPES }));
    scope = Scope.makeUnsafe();
    registry = AtomRegistry.make();
  });

  afterEach(async () => {
    registry.dispose();
    await EffectEx.runPromise(Scope.close(scope, Exit.void));
    await builder.close();
  });

  /** A page grows as each source answers, so one that is read for what a later source holds names it in `holds`. */
  const read = async (
    atom: Atom.Atom<ColumnBrowser.Page | undefined>,
    holds: (page: ColumnBrowser.Page) => boolean = () => true,
  ): Promise<ColumnBrowser.Page> => {
    const unmount = registry.mount(atom);
    const page = await vi.waitFor(() => {
      const page = registry.get(atom);
      if (!page || !holds(page)) {
        throw new Error('Still reading');
      }
      return page;
    });
    unmount();
    return page;
  };

  const anchorOf = (entity: Entity.Unknown) => ({ id: entity.id, uri: Entity.getURI(entity) });

  const openSource = (
    mounted: readonly Mount.Mount[],
    adapters: Record<string, SourceAdapter.SourceAdapter>,
    latency = 0,
  ) =>
    Effect.gen(function* () {
      const projection = yield* Projection.make({
        mounts: mounted,
        adapters: withLatencies(adapters, latency),
        ids: yield* openIds,
        refResolver: db.graph.createRefResolver({ context: { space: db.spaceId } }),
        spaceId: db.spaceId,
      });
      yield* ProjectionMount.mount(db, projection);
      return ColumnBrowser.createDatabaseSource(db, TYPES, {
        resolveAddresses: makeAddressResolver(mounted, db.spaceId),
      });
    });

  describe('two databases', () => {
    let limits: number[];

    const open = (latency?: number) =>
      EffectEx.runPromise(
        Effect.gen(function* () {
          const { adapters } = yield* openSources({ organizations: 300, contacts: 3_000, orders: 1_500, products: 10 });
          limits = [];
          const counted = Object.fromEntries(
            Object.entries(adapters).map(([name, adapter]): [string, SourceAdapter.SourceAdapter] => [
              name,
              {
                introspect: () => adapter.introspect(),
                query: (request) => {
                  limits.push(request.limit);
                  return adapter.query(request);
                },
                mutate: (mount, mutations) => adapter.mutate(mount, mutations),
                limits: () => adapter.limits(),
              },
            ]),
          );
          return yield* openSource(mounts, counted, latency);
        }).pipe(Scope.provide(scope)),
      );

    test('a column asks for one page, and searches in the source', async ({ expect }) => {
      const source = await open();
      const page = await read(source.query(ORGANIZATION, { filter: '', limit: 200 }));
      expect(page).toMatchObject({ entities: { length: 200 }, truncated: true });
      expect(limits).toEqual([201]);

      const last = await read(source.query(ORGANIZATION, { filter: '', limit: 1_000 }));
      const beyond = last.entities.at(-1);
      const name = beyond && Obj.instanceOf(Organization.Organization, beyond) ? (beyond.name ?? '') : '';
      const found = await read(source.query(ORGANIZATION, { filter: name, limit: 200 }));
      expect(found.entities.map(({ id }) => id)).toContain(beyond?.id);
    });

    test('a column says it is being read while its page is in flight', async ({ expect }) => {
      const source = await open(300);
      const atom = source.query(ORGANIZATION, { filter: '', limit: 5 });
      const none = source.query(ORGANIZATION, { filter: 'no such name', limit: 5 });
      registry.mount(atom);
      registry.mount(none);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(registry.get(atom)).toBeUndefined();
      expect(registry.get(none)).toBeUndefined();
      expect((await read(atom)).entities).toHaveLength(5);
      expect(await read(none)).toEqual({ entities: [], truncated: false });
    });

    test('refs lead on both ways, over both databases', async ({ expect }) => {
      const source = await open();
      const all = { filter: '', limit: 200 };
      const [organization] = (await read(source.query(ORGANIZATION, all))).entities;
      const people = await read(source.incoming([anchorOf(organization)], PERSON, 'organization', all));
      expect(people.entities.length).toBeGreaterThan(0);

      const orders = await read(source.incoming(people.entities.map(anchorOf), ORDER, 'contact', all));
      expect(orders.failed).toBeUndefined();
      expect(orders.entities.length).toBeGreaterThan(0);
      const items = await read(source.incoming([anchorOf(orders.entities[0])], ITEM, 'order', all));
      expect(items.entities.length).toBeGreaterThan(0);
      expect(new Set(items.entities.map(({ id }) => id)).size).toBe(items.entities.length);

      const products = await read(source.targets(items.entities.map(anchorOf), 'product', all));
      expect(products.missing).toBeUndefined();
      expect(products.entities.length).toBeGreaterThan(0);
      expect(products.entities.every(Obj.instanceOf(Product))).toBe(true);
      const contacts = await read(source.targets(orders.entities.map(anchorOf), 'contact', all));
      expect(contacts.entities.length).toBeGreaterThan(0);
    });

    test('the titles of the targets are read at once', async ({ expect }) => {
      const source = await open();
      const { entities } = await read(source.query(ITEM, { filter: '', limit: 50 }));
      limits.length = 0;
      const titles = source.titles(entities);
      registry.mount(titles);
      await vi.waitFor(() => expect(Object.keys(registry.get(titles)).length).toBeGreaterThan(10));
      // One for the orders and one for the products.
      expect(limits).toHaveLength(2);
    });

    test('a replicated object and a mapped row lead on together', async ({ expect }) => {
      const source = await open();
      const all = { filter: '', limit: 200 };
      const [mapped] = (await read(source.query(ORGANIZATION, all))).entities;
      const local = db.add(Organization.make({ name: 'Local Co' }));
      const ada = db.add(Person.make({ fullName: 'Ada Local', organization: Ref.make(local) }));
      const grace = db.add(
        Obj.make(Person.Person, { fullName: 'Grace Local', organization: Ref.fromURI(Entity.getURI(mapped)) }),
      );
      await db.flush({ indexes: true, secondaryIndexes: true });
      const idsOf = ({ entities }: ColumnBrowser.Page) => entities.map(({ id }) => id);
      const people = await read(
        source.incoming([local, mapped].map(anchorOf), PERSON, 'organization', all),
        (page) => [ada.id, grace.id].every((id) => idsOf(page).includes(id)) && page.entities.length > 2,
      );
      const ids = idsOf(people);
      expect(ids).toContain(ada.id);
      expect(ids).toContain(grace.id);
      expect(ids.length).toBeGreaterThan(2);

      const found = await read(
        source.incoming([mapped].map(anchorOf), PERSON, 'organization', { filter: 'grace local', limit: 200 }),
      );
      expect(found.entities.map(({ id }) => id)).toEqual([grace.id]);
    });
  });

  describe('a web API', () => {
    let service: OpenAlexService;

    const open = () => {
      service = makeOpenAlexService({ institutions: 33, authors: 1_000, works: 1_000 });
      return EffectEx.runPromise(
        openSource([OpenAlexMount.mount], {
          [OpenAlexMount.mount.source]: HttpAdapter.make({
            baseUrl: 'https://api.openalex.org',
            profile: OpenAlex.profile,
            fetch: service.fetch,
          }),
        }).pipe(Scope.provide(scope)),
      );
    };

    test('a column of 100 takes one request, and its search another', async ({ expect }) => {
      const source = await open();
      const page = await read(source.query(PERSON, { filter: '', limit: 100 }));
      expect(page).toMatchObject({ entities: { length: 100 }, truncated: true });
      expect(service.requests).toHaveLength(1);
      await read(source.query(WORK, { filter: 'steel', limit: 100 }));
      expect(service.requests).toHaveLength(2);
      expect(service.requests[1]).toContain('title.search');
    });

    test('an institution leads to its authors, and they to their works', async ({ expect }) => {
      const source = await open();
      const all = { filter: '', limit: 100 };
      const [institution] = (await read(source.query(ORGANIZATION, all))).entities;
      const authors = await read(source.incoming([anchorOf(institution)], PERSON, 'organization', all));
      expect(authors.failed).toBeUndefined();
      expect(authors.entities.length).toBeGreaterThan(0);
      const works = await read(source.incoming(authors.entities.slice(0, 5).map(anchorOf), WORK, 'authors', all));
      expect(works.failed).toBeUndefined();
      expect(works.entities.length).toBeGreaterThan(0);
      const [author] = authors.entities;
      const name = Obj.instanceOf(Person.Person, author) ? (author.fullName ?? '') : '';
      const found = await read(
        source.incoming([anchorOf(institution)], PERSON, 'organization', { ...all, filter: name }),
      );
      expect(found.entities.map(({ id }) => id)).toContain(author.id);
      expect(service.requests.at(-1)).toContain('display_name.search');

      const before = service.requests.length;
      const writers = await read(source.targets([anchorOf(works.entities[0])], 'authors', all));
      expect(writers.entities.length).toBeGreaterThan(0);
      expect(service.requests.length - before).toBeLessThanOrEqual(2);
    });

    test('an institution leads to every author it employs by the relation, and each relation to its author', async ({
      expect,
    }) => {
      const source = await open();
      const all = { filter: '', limit: 100 };
      const [institution] = (await read(source.query(ORGANIZATION, all))).entities;
      const first = await read(source.incoming([anchorOf(institution)], PERSON, 'organization', all));
      const employed = await read(source.relations([anchorOf(institution)], EMPLOYER, 'target', all));
      expect(employed.failed).toBeUndefined();
      // The ref of a person holds the first institution alone.
      expect(employed.entities.length).toBeGreaterThan(first.entities.length);

      const shown = employed.entities.slice(0, 5);
      const people = await read(source.targets(shown.map(anchorOf), '@source', all));
      expect(people.failed).toBeUndefined();
      expect(people.entities).toHaveLength(shown.length);
      expect(people.entities.every((entity) => Obj.instanceOf(Person.Person, entity))).toBe(true);

      const employers = await read(source.relations([anchorOf(people.entities[0])], EMPLOYER, 'source', all));
      expect(employers.entities.length).toBeGreaterThan(1);
      const institutions = await read(source.targets(employers.entities.map(anchorOf), '@target', all));
      expect(institutions.entities).toHaveLength(employers.entities.length);
      expect(new Set(institutions.entities.map(({ id }) => id)).size).toBe(employers.entities.length);
    });

    test('a refused request shows as one, not as an empty list', async ({ expect }) => {
      const source = await open();
      service.refuse(500);
      expect(await read(source.query(ORGANIZATION, { filter: '', limit: 10 }))).toMatchObject({
        entities: [],
        failed: true,
        reason: expect.stringContaining('500'),
      });
    });
  });
});
