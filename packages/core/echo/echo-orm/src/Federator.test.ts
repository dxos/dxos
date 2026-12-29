//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';
import * as SqlError from 'effect/sql/SqlError';

import { Filter, Order, Query, Ref } from '@dxos/echo';
import { EID, EntityId, SpaceId, URI } from '@dxos/keys';
import { HasSubject, Organization, Person } from '@dxos/types';

import * as Federator from './Federator.ts';
import type * as Mount from './Mount.ts';
import * as MountIdStore from './MountIdStore.ts';
import * as RowId from './RowId.ts';
import * as SourceAdapter from './SourceAdapter.ts';
import * as SqliteAdapter from './sqlite/SqliteAdapter.ts';
import {
  type FixtureSize,
  OrderItem,
  Product,
  Order as SalesOrder,
  crmMount,
  makeSources,
  salesMount,
} from './testing/index.ts';

const SPACE = SpaceId.random();

const size: FixtureSize = { organizations: 40, contacts: 60, orders: 30, products: 5 };

const crm2Mount: Mount.Mount = { ...crmMount, name: 'crm2', source: 'crm2', tag: 3 };

/** `crmMount` whose people name an order, which has a `hash` id, by their department. */
const linkedMount: Mount.Mount = {
  ...crmMount,
  types: crmMount.types.map((type) =>
    type.table === 'contacts'
      ? {
          ...type,
          fields: [
            ...type.fields.filter(({ field }) => field !== 'organization' && field !== 'department'),
            { kind: 'ref', field: 'order', columns: ['dept'], target: 'com.example.type.order' },
          ],
        }
      : type,
  ),
};

const organizations = Query.select(Filter.type(Organization.Organization));
const people = Query.select(Filter.type(Person.Person));
const orders = Query.select(Filter.type(SalesOrder));
const products = Query.select(Filter.type(Product));
const items = Query.select(Filter.type(OrderItem));

const byId = (...ids: readonly string[]) => Query.select(Filter.id(...ids.map((id) => EntityId.make(id))));

const byOrganization = (uri: string) =>
  Query.select(Filter.type(Person.Person, { organization: Ref.fromURI(URI.make(uri)) }));

/** Whether an encoded ref names the object `id`. */
const refersTo = (ref: unknown, id: string) => JSON.stringify(ref)?.includes(id) ?? false;

type FixtureOptions = {
  spaceId?: SpaceId;
  mounts?: readonly Mount.Mount[];
  size?: Partial<FixtureSize>;
  /** Replaces the generated organizations of each crm database. */
  titles?: { crm: readonly string[]; crm2: readonly string[] };
  /** Statements run on both crm databases. */
  setup?: readonly string[];
  /** Overrides an adapter; undefined removes it. */
  adapters?: Record<string, SourceAdapter.SourceAdapter | undefined>;
};

/** A federator over `crm`, a second database of the same schema, and `sales`, with the queries each source got. */
const makeFixture = ({ mounts = [crmMount, crm2Mount, salesMount], ...options }: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const { crm, sales } = yield* makeSources({ ...size, ...options.size });
    const { crm: crm2, sales: local } = yield* makeSources({ ...size, ...options.size, seed: 2 });
    for (const [sql, titles] of [
      [crm, options.titles?.crm],
      [crm2, options.titles?.crm2],
    ] as const) {
      if (titles) {
        yield* replaceTitles(sql, titles);
      }
      for (const statement of options.setup ?? []) {
        yield* sql.unsafe(statement);
      }
    }

    const requests: SourceAdapter.SourceQuery[] = [];
    const observed = (sql: SqlClient.SqlClient): SourceAdapter.SourceAdapter => {
      const adapter = SqliteAdapter.make(sql);
      return {
        ...adapter,
        query: (request) => Effect.suspend(() => (requests.push(request), adapter.query(request))),
      };
    };
    const adapters: Record<string, SourceAdapter.SourceAdapter> = {};
    for (const [name, adapter] of Object.entries({
      crm: observed(crm),
      crm2: observed(crm2),
      sales: observed(sales),
      ...options.adapters,
    })) {
      if (adapter) {
        adapters[name] = adapter;
      }
    }

    const ids = yield* MountIdStore.make(local);
    /** Another federator over the same sources. */
    const remake = (store = ids) => Federator.make({ mounts, adapters, ids: store, spaceId: options.spaceId });
    return { federator: remake(), remake, ids, requests, crm, crm2, sales };
  });

const replaceTitles = (sql: SqlClient.SqlClient, titles: readonly string[]) =>
  Effect.gen(function* () {
    yield* sql.unsafe('DELETE FROM organizations');
    for (const title of titles) {
      yield* sql.unsafe('INSERT INTO organizations (title) VALUES (?)', [title]);
    }
  });

/** Reads page after page by cursor; the page count is bounded so that a cursor that does not advance fails. */
const walk = (federator: Federator.Federator, query: Query.Any, limit?: number) =>
  Effect.gen(function* () {
    const pages: Federator.QueryAnswer[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 200; page++) {
      const answer: Federator.QueryAnswer = yield* federator.query({ query: query.ast, cursor, limit });
      pages.push(answer);
      cursor = answer.next;
      if (cursor === undefined) {
        return pages;
      }
    }
    return yield* Effect.die(new Error('The walk did not end'));
  });

const rowsOf = (pages: readonly Federator.QueryAnswer[]) => pages.flatMap(({ rows }) => rows);
const idsOf = (pages: readonly Federator.QueryAnswer[]) => rowsOf(pages).map(({ id }) => id);
const namesOf = (pages: readonly Federator.QueryAnswer[]) => rowsOf(pages).map(({ name }) => String(name));
const mountsOf = (pages: readonly Federator.QueryAnswer[]) =>
  pages.flatMap(({ versions }) => versions.map(({ mount }) => mount));

const byteSorted = (values: readonly string[]) =>
  [...values].sort((left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right)));

const failing = (error: SourceAdapter.SourceError | SourceAdapter.UnsupportedQueryError) => ({
  introspect: () => Effect.succeed({ tables: [] }),
  query: () => Effect.fail(error),
  mutate: () => Effect.succeed([]),
  limits: () => ({ maxParams: 1, maxStatementBytes: 1, maxRowBytes: 1 }),
});

describe('Federator', () => {
  it.effect('leaves a traversal over relations to the space, which holds them', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount] });
      const row = Query.select(Filter.id(EntityId.deterministic('organization', 1)));
      expect(federator.serves(row.targetOf(HasSubject.HasSubject).ast)).toBe(false);
      expect(federator.serves(row.targetOf(HasSubject.HasSubject).source().ast)).toBe(false);
      // A ref is a column of the source, so a traversal over one is still served.
      expect(federator.serves(row.referencedBy(Person.Person, 'organization').ast)).toBe(true);
    }),
  );

  it.effect('two mounts of one name are refused, as an address would name a row of each', () =>
    Effect.gen(function* () {
      const { ids } = yield* makeFixture();
      const mounts = [crmMount, { ...crm2Mount, name: crmMount.name }];
      expect(() => Federator.make({ mounts, adapters: {}, ids })).toThrow('Name is used by two mounts: crm');
    }),
  );

  it.effect('serves a typed query and not an untyped one', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture({ mounts: [crmMount] });
      expect(federator.serves(organizations.ast)).toBe(true);
      expect(federator.serves(organizations.orderBy(Order.property('name', 'asc')).limit(5).ast)).toBe(true);
      expect(federator.serves(Query.select(Filter.id(EntityId.deterministic('organization', 1))).ast)).toBe(true);
      expect(federator.serves(Query.select(Filter.everything()).ast)).toBe(false);
      expect(federator.serves(orders.ast)).toBe(false);

      const answer = yield* federator.query({ query: Query.select(Filter.everything()).ast });
      expect(answer).toEqual({ rows: [], versions: [], sources: [] });
      expect(requests).toEqual([]);
    }),
  );

  it.effect('one mount: rows are ECHO JSON with a version each', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount] });
      const answer = yield* federator.query({ query: organizations.ast, limit: 10 });
      expect(answer.rows).toHaveLength(10);
      expect(answer.rows[0]).toMatchObject({
        '@type': expect.stringContaining('organization'),
        'name': expect.any(String),
      });
      expect(answer.versions).toEqual(answer.rows.map(() => ({ kind: 'row', mount: 'crm', version: '1' })));
      expect(answer.sources).toMatchObject([{ mount: 'crm', state: 'ok', truncated: false }]);
      expect(answer.next).toBeDefined();
    }),
  );

  it.effect('two mounts merge in the query order', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      for (const direction of ['asc', 'desc'] as const) {
        const query = organizations.orderBy(Order.property('name', direction));
        const answer = yield* federator.query({ query: query.ast, limit: 50 });
        const sorted = byteSorted(namesOf([answer]));
        expect(namesOf([answer])).toEqual(direction === 'asc' ? sorted : sorted.reverse());
        expect(answer.rows).toHaveLength(50);
        expect(new Set(mountsOf([answer]))).toEqual(new Set(['crm', 'crm2']));
      }
    }),
  );

  it.effect('names that are not ASCII merge without loss', () =>
    Effect.gen(function* () {
      // UTF-16 order puts the emoji, a surrogate pair, before the private-use and full-width characters.
      const crm = ['Šimić', 'aardvark', '\u{1F600} emoji', 'Zhang', '\uFF21 wide'];
      const crm2 = ['Ångström', 'Zhang', '\uE000 private', '\u{10000} linear', 'zebra'];
      const { federator } = yield* makeFixture({ titles: { crm, crm2 } });
      const sorted = byteSorted([...crm, ...crm2]);
      expect(sorted).not.toEqual([...crm, ...crm2].sort());

      const ascending = yield* walk(federator, organizations.orderBy(Order.property('name', 'asc')), 3);
      expect(namesOf(ascending)).toEqual(sorted);
      const descending = yield* walk(federator, organizations.orderBy(Order.property('name', 'desc')), 3);
      expect(namesOf(descending)).toEqual(sorted.reverse());
    }),
  );

  it.effect('walking the cursor returns every row once', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount] });
      const pages = yield* walk(federator, organizations, 37);
      expect(pages.map(({ rows }) => rows.length)).toEqual([37, 3]);
      expect(new Set(idsOf(pages)).size).toBe(40);
    }),
  );

  it.effect('a walk over two mounts with equal sort values returns every row once and in order', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ setup: ["UPDATE organizations SET title = 'name ' || (org_id % 3)"] });
      for (const direction of ['asc', 'desc'] as const) {
        const query = organizations.orderBy(Order.property('name', direction));
        const [whole] = yield* walk(federator, query, 100);
        const pages = yield* walk(federator, query, 7);
        expect(idsOf(pages)).toEqual(idsOf([whole]));
        expect(new Set(idsOf(pages)).size).toBe(80);
        const sorted = byteSorted(namesOf(pages));
        expect(namesOf(pages)).toEqual(direction === 'asc' ? sorted : sorted.reverse());
      }
    }),
  );

  it.effect('a page boundary inside a run of nulls across two mounts loses no row', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ setup: ['UPDATE organizations SET about = NULL WHERE org_id <= 25'] });
      for (const direction of ['asc', 'desc'] as const) {
        const query = organizations.orderBy(Order.property('description', direction));
        const pages = yield* walk(federator, query, 7);
        expect(new Set(idsOf(pages)).size).toBe(80);
        expect(rowsOf(pages)).toHaveLength(80);
        const absent = rowsOf(pages).map(({ description }) => description === undefined);
        const nulls = Array.from({ length: 50 }, () => true);
        const values = Array.from({ length: 30 }, () => false);
        expect(absent).toEqual(direction === 'asc' ? [...nulls, ...values] : [...values, ...nulls]);
      }
    }),
  );

  it.effect('numbers and integer refs merge as numbers', () =>
    Effect.gen(function* () {
      const sales2: Mount.Mount = { ...salesMount, name: 'sales2', source: 'sales2', tag: 4 };
      const other = yield* makeSources({ ...size, seed: 2 });
      const { federator } = yield* makeFixture({
        mounts: [crmMount, crm2Mount, salesMount, sales2],
        adapters: { sales2: SqliteAdapter.make(other.sales) },
      });
      const totals = rowsOf(yield* walk(federator, orders.orderBy(Order.property('total', 'asc')), 7)).map(
        ({ total }) => Number(total),
      );
      expect(totals).toHaveLength(60);
      expect(totals).toEqual([...totals].sort((left, right) => left - right));

      const byRef = yield* walk(federator, people.orderBy(Order.property('organization', 'desc')), 7);
      expect(new Set(idsOf(byRef)).size).toBe(120);
      // The last characters of an integer id carry the referenced row's key.
      const keys = rowsOf(byRef).map(({ organization }) => JSON.stringify(organization).slice(-6));
      expect(keys).toEqual([...keys].sort().reverse());
    }),
  );

  it.effect('integers above 2^53 merge exactly', () =>
    Effect.gen(function* () {
      const { federator, crm, crm2 } = yield* makeFixture({ size: { contacts: 1 }, setup: ['DELETE FROM contacts'] });
      yield* crm.unsafe(
        "INSERT INTO contacts (given, org_id) VALUES ('second', 9007199254740993), ('fourth', 9007199254740995)",
      );
      yield* crm2.unsafe(
        "INSERT INTO contacts (given, org_id) VALUES ('first', 9007199254740992), ('third', 9007199254740994)",
      );
      const pages = yield* walk(federator, people.orderBy(Order.property('organization', 'asc')), 1);
      expect(rowsOf(pages).map(({ fullName }) => fullName)).toEqual(['first', 'second', 'third', 'fourth']);
    }),
  );

  it.effect("the query's own limit is the total over pages and mounts", () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const query = organizations.orderBy(Order.property('name', 'asc'));
      const [whole] = yield* walk(federator, query, 100);
      const pages = yield* walk(federator, query.limit(25), 10);
      expect(pages.map(({ rows }) => rows.length)).toEqual([10, 10, 5]);
      expect(idsOf(pages)).toEqual(idsOf([whole]).slice(0, 25));
      expect(pages.flatMap(({ sources }) => sources).some(({ truncated }) => truncated)).toBe(false);

      const [only, ...others] = yield* walk(federator, query.limit(25));
      expect(only.rows).toHaveLength(25);
      expect(others).toEqual([]);
    }),
  );

  it.effect('no limit means 500, and truncated when more rows exist', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount], size: { contacts: 1_200 } });
      const answer = yield* federator.query({ query: people.ast });
      expect(answer.rows).toHaveLength(500);
      expect(answer.sources[0].truncated).toBe(true);
    }),
  );

  it.effect('no limit and a result that fits is not truncated', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount], size: { contacts: 12 } });
      const answer = yield* federator.query({ query: people.ast });
      expect(answer.rows).toHaveLength(12);
      expect(answer.next).toBeUndefined();
      expect(answer.sources[0].truncated).toBe(false);
    }),
  );

  // A source is asked for the limit and no row more, so a page it fills may or may not be the last.
  it.effect('no limit and exactly 500 rows reports truncated, and the next page is empty', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount], size: { contacts: 500 } });
      const answer = yield* federator.query({ query: people.ast });
      expect(answer.rows).toHaveLength(500);
      expect(answer.sources[0].truncated).toBe(true);
      const rest = yield* federator.query({ query: people.ast, cursor: answer.next });
      expect(rest.rows).toEqual([]);
      expect(rest.next).toBeUndefined();
      expect(rest.sources[0].truncated).toBe(false);
    }),
  );

  it.effect('a limit above 1,000 is cut to 1,000', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount], size: { contacts: 1_200 } });
      const answer = yield* federator.query({ query: people.ast, limit: 5_000 });
      expect(answer.rows).toHaveLength(1_000);
      expect(answer.sources[0].truncated).toBe(true);
      const pages = yield* walk(federator, people.limit(1_100));
      expect(pages.map(({ rows }) => rows.length)).toEqual([1_000, 100]);
      expect(new Set(idsOf(pages)).size).toBe(1_100);
    }),
  );

  it.effect('a merged page stops at 4 MB, in order, and says it is truncated', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({
        size: { organizations: 30 },
        setup: ['UPDATE organizations SET about = hex(zeroblob(100000))'],
      });
      const query = organizations.orderBy(Order.property('name', 'asc'));
      const pages = yield* walk(federator, query, 500);
      for (const { rows } of pages) {
        expect(rows.reduce((total, row) => total + JSON.stringify(row).length, 0)).toBeLessThanOrEqual(4_000_000);
      }
      expect(pages[0].sources.every(({ truncated }) => truncated)).toBe(true);
      expect(pages.at(-1)?.sources.some(({ truncated }) => truncated)).toBe(false);
      expect(new Set(idsOf(pages)).size).toBe(60);
      expect(namesOf(pages)).toEqual(byteSorted(namesOf(pages)));
    }),
  );

  it.effect('a mount cut short holds back the later rows of the others', () =>
    Effect.gen(function* () {
      const { federator, crm } = yield* makeFixture({
        titles: { crm: ['a', 'b', 'c', 'd'], crm2: ['e', 'f'] },
      });
      yield* crm.unsafe('UPDATE organizations SET about = hex(zeroblob(1500000))');
      const pages = yield* walk(federator, organizations.orderBy(Order.property('name', 'asc')), 100);
      expect(namesOf(pages)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    }),
  );

  it.effect('a mount that has no more rows is not asked again', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture({
        titles: { crm: ['a'], crm2: ['b', 'c', 'd', 'e', 'f', 'g'] },
      });
      const pages = yield* walk(federator, organizations.orderBy(Order.property('name', 'asc')), 3);
      expect(namesOf(pages)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
      expect(requests.filter(({ mount }) => mount.name === 'crm')).toHaveLength(1);
      expect(requests.every(({ limit }) => limit === 3)).toBe(true);
      expect(pages[1].sources).toMatchObject([
        { mount: 'crm', state: 'ok' },
        { mount: 'crm2', state: 'ok' },
      ]);
    }),
  );

  it.effect('a cursor from another query is refused', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture();
      const { next } = yield* federator.query({ query: organizations.ast, limit: 3 });
      expect(next).toBeDefined();
      requests.length = 0;
      const error = yield* Effect.flip(federator.query({ query: people.ast, cursor: next }));
      expect(error).toMatchObject({ _tag: 'QueryRefusedError', reason: 'cursor' });
      expect(requests).toEqual([]);
    }),
  );

  it.effect('a garbage cursor is refused', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const { next = '' } = yield* federator.query({ query: organizations.ast, limit: 3 });
      yield* federator.query({ query: organizations.ast, cursor: next });
      const valid = JSON.parse(Buffer.from(next, 'base64url').toString());
      const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const garbage = [
        '',
        'x',
        '%%%',
        encode(null),
        ...[
          'elsewhere',
          [{ $big: 'abc' }],
          [{ $big: String(2n ** 63n) }],
          [{ $big: String(-(2n ** 63n) - 1n) }],
          ['1', '2', '3'],
          ['not an integer'],
        ].flatMap((position) => [
          encode({ ...valid, positions: { 'crm/organizations': position, 'crm2/organizations': position } }),
          // Malformed for one of the two sources only.
          encode({ ...valid, positions: { ...valid.positions, 'crm2/organizations': position } }),
        ]),
        encode({ ...valid, positions: { ...valid.positions, 'elsewhere/organizations': ['1'] } }),
      ];
      for (const cursor of garbage) {
        const error = yield* Effect.flip(federator.query({ query: organizations.ast, cursor }));
        expect(error, cursor).toMatchObject({ _tag: 'QueryRefusedError', reason: 'cursor' });
      }
    }),
  );

  it.effect('a bigint in a position survives the cursor', () =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const adapter = SqliteAdapter.make(crm);
      const positions: (readonly unknown[] | undefined)[] = [];
      const { federator } = yield* makeFixture({
        mounts: [crmMount],
        adapters: {
          crm: {
            ...adapter,
            query: (request) => {
              positions.push(request.after);
              return Effect.map(adapter.query(request), (answer) => ({
                ...answer,
                positions: answer.positions.map((position) => position.map((value) => BigInt(String(value)))),
              }));
            },
          },
        },
      });
      const pages = yield* walk(federator, organizations, 20);
      expect(new Set(idsOf(pages)).size).toBe(40);
      expect(positions[1]).toEqual([20n]);
    }),
  );

  it.effect('a source that fails does not hide the others', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({
        adapters: { crm2: failing(new SourceAdapter.SourceError({ mount: 'crm2', message: 'Offline' })) },
      });
      const answer = yield* federator.query({ query: organizations.ast, limit: 50 });
      expect(answer.rows).toHaveLength(40);
      expect(new Set(mountsOf([answer]))).toEqual(new Set(['crm']));
      expect(answer.sources).toMatchObject([
        { mount: 'crm', state: 'ok' },
        { mount: 'crm2', state: 'failed' },
      ]);
    }),
  );

  it.effect('a sort value a cursor cannot carry fails that source', () =>
    Effect.gen(function* () {
      const { federator, crm2 } = yield* makeFixture();
      yield* crm2.unsafe("UPDATE organizations SET about = x'00ff'");
      const query = organizations.orderBy(Order.property('description', 'asc'));
      const answer = yield* federator.query({ query: query.ast, limit: 50 });
      expect(answer.sources).toMatchObject([
        { mount: 'crm', state: 'ok' },
        { mount: 'crm2', state: 'failed' },
      ]);
    }),
  );

  it.effect('a mount with no adapter is unreachable', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ adapters: { crm2: undefined } });
      const answer = yield* federator.query({ query: organizations.ast, limit: 50 });
      expect(answer.rows).toHaveLength(40);
      expect(answer.sources).toMatchObject([
        { mount: 'crm', state: 'ok' },
        { mount: 'crm2', state: 'unreachable' },
      ]);
    }),
  );

  it.effect('a query no source can translate is refused', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const query = Query.select(
        Filter.and(Filter.type(Organization.Organization), Filter.text('lead', { type: 'vector' })),
      );
      const error = yield* Effect.flip(federator.query({ query: query.ast }));
      expect(error).toMatchObject({ _tag: 'QueryRefusedError', reason: 'unsupported' });
    }),
  );

  it.effect('ids of several types in one filter are split per type', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const [organization] = (yield* federator.query({ query: organizations.ast, limit: 1 })).rows;
      const persons = (yield* federator.query({ query: people.limit(60).ast })).rows;
      const wanted = [organization.id, persons[0].id, persons[1].id];
      const pages = yield* walk(federator, Query.select(Filter.id(...wanted.map((id) => EntityId.make(id)))), 1);
      expect(idsOf(pages).toSorted()).toEqual(wanted.toSorted());
      expect(pages[0].sources.map(({ mount }) => mount)).toEqual(['crm']);
    }),
  );

  it.effect('hash ids are recorded once per query', () =>
    Effect.gen(function* () {
      const { sales } = yield* makeSources(size);
      const store = yield* MountIdStore.make(sales);
      const records: (readonly MountIdStore.Entry[])[] = [];
      const federator = Federator.make({
        mounts: [salesMount],
        adapters: { sales: SqliteAdapter.make(sales) },
        ids: {
          ...store,
          record: (entries) => {
            records.push(entries);
            return store.record(entries);
          },
        },
      });
      const answer = yield* federator.query({ query: orders.ast, limit: 5 });
      const found = yield* store.lookup(idsOf([answer]));
      expect(found.size).toBe(5);
      expect([...found.values()].every(({ mount, table }) => mount === 'sales' && table === 'orders')).toBe(true);
      expect(records).toHaveLength(1);

      const listed = yield* federator.query({ query: products.ast, limit: 5 });
      expect(records).toHaveLength(2);
      expect((yield* store.lookup(idsOf([listed]))).size).toBe(5);
    }),
  );

  it.effect('a query by integer id returns the row', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const [row] = (yield* federator.query({ query: people.ast, limit: 1 })).rows;
      const answer = yield* federator.query({ query: byId(row.id).ast });
      expect(answer.rows).toEqual([row]);
    }),
  );

  it.effect('a query by hash id returns the row after a new federator is made over the same id store', () =>
    Effect.gen(function* () {
      const { federator, remake, requests } = yield* makeFixture();
      const [row] = (yield* federator.query({ query: orders.ast, limit: 1 })).rows;
      requests.length = 0;
      const answer = yield* remake().query({ query: byId(row.id).ast });
      expect(answer.rows).toEqual([row]);
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect('a query by column id returns the row', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture();
      const id = EntityId.deterministic('product', 3);
      const answer = yield* federator.query({ query: byId(id).ast });
      expect(idsOf([answer])).toEqual([id]);
      expect(requests.map(({ mount }) => mount.name)).toEqual(['sales', 'sales']);

      // The probe recorded the id, so the table is not probed again.
      yield* federator.query({ query: byId(id).ast });
      expect(requests).toHaveLength(3);
    }),
  );

  it.effect('ids of three strategies in one filter', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const [organization] = (yield* federator.query({ query: organizations.ast, limit: 1 })).rows;
      const [order] = (yield* federator.query({ query: orders.ast, limit: 1 })).rows;
      const wanted = [organization.id, order.id, EntityId.deterministic('product', 1)];
      for (const limit of [1, 10]) {
        const pages = yield* walk(federator, byId(...wanted), limit);
        expect(idsOf(pages).toSorted()).toEqual(wanted.toSorted());
      }
    }),
  );

  it.effect('an unknown id returns nothing', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const unknown = EntityId.random();
      for (const query of [
        byId(unknown),
        byId(unknown).referencedBy(SalesOrder, 'contact'),
        byId(unknown).reference('contact'),
        people.select(Filter.id(unknown)).referencedBy(SalesOrder, 'contact'),
      ]) {
        const answer = yield* federator.query({ query: query.ast });
        expect(answer.rows).toEqual([]);
        expect(answer.next).toBeUndefined();
        expect(answer.sources.every(({ state }) => state === 'ok')).toBe(true);
      }
    }),
  );

  it.effect('a source that fails while an id is looked for is named', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({
        adapters: { sales: failing(new SourceAdapter.SourceError({ mount: 'sales', message: 'Offline' })) },
      });
      const answer = yield* federator.query({ query: byId(EntityId.deterministic('product', 1)).ast });
      expect(answer.rows).toEqual([]);
      expect(answer.sources).toMatchObject([{ mount: 'sales', state: 'failed' }]);
    }),
  );

  it.effect('a probe that fails on the first page is named on every page', () =>
    Effect.gen(function* () {
      const mirror: Mount.Mount = { ...salesMount, name: 'mirror', source: 'mirror', tag: 4 };
      const { federator } = yield* makeFixture({
        mounts: [crmMount, salesMount, mirror],
        adapters: { mirror: failing(new SourceAdapter.SourceError({ mount: 'mirror', message: 'Offline' })) },
      });
      const [organization] = (yield* federator.query({ query: organizations.ast, limit: 1 })).rows;
      const pages = yield* walk(federator, byId(organization.id, EntityId.deterministic('product', 1)), 1);
      expect(idsOf(pages)).toHaveLength(2);
      expect(pages.length).toBeGreaterThan(1);
      for (const { sources } of pages) {
        expect(sources).toContainEqual(expect.objectContaining({ mount: 'mirror', state: 'failed' }));
      }
    }),
  );

  it.effect('a ref is followed before any query has returned its target', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture({
        mounts: [linkedMount, salesMount],
        setup: ["UPDATE contacts SET dept = 'SO-000007'"],
      });
      const answer = yield* federator.query({ query: people.ast, limit: 1 });
      expect(requests.map(({ mount }) => mount.name)).toEqual(['crm']);
      const entityId = EID.getEntityId(EID.parse(JSON.parse(JSON.stringify(answer.rows[0].order))['/']));
      const target = yield* federator.query({ query: byId(entityId ?? '').ast });
      expect(target.rows).toHaveLength(1);
      expect(target.rows[0]['@meta']).toEqual({ keys: [{ source: 'sales', id: 'orders/SO-000007' }] });
    }),
  );

  it.effect('rows with a key of two columns are paged, found by id and address, and their refs resolve', () =>
    Effect.gen(function* () {
      const { federator, sales } = yield* makeFixture({ spaceId: SPACE });
      const [{ total }] = yield* sales<{ total: number }>`SELECT count(*) AS total FROM order_items`;
      const pages = yield* walk(federator, items, 7);
      const ids = idsOf(pages);
      expect(ids).toHaveLength(total);
      expect(new Set(ids).size).toBe(total);

      const [item] = rowsOf(pages);
      expect((yield* federator.query({ query: byId(item.id).ast })).rows).toEqual([item]);
      const [, , itemType] = salesMount.types;
      const [key] = yield* sales<{ order_no: string; product_id: string }>`
        SELECT order_no, product_id FROM order_items ORDER BY order_no, product_id LIMIT 1
      `;
      const address = RowId.address(SPACE, salesMount, itemType, [key.order_no, key.product_id]);
      expect(address).toBe(`echo-fk:${SPACE}:sales:order_items%2F${key.order_no}%2C${key.product_id}`);
      expect((yield* federator.read([address])).rows).toEqual([item]);

      const order = yield* federator.query({ query: byId(item.id).reference('order').ast });
      expect(order.rows.map((row) => row['@meta'])).toEqual([
        { keys: [{ source: 'sales', id: `orders/${key.order_no}` }] },
      ]);
      const product = yield* federator.query({ query: byId(item.id).reference('product').ast });
      expect(idsOf([product])).toEqual([key.product_id]);
    }),
  );

  it.effect('with a space a ref operand is an address, read with no id lookup', () =>
    Effect.gen(function* () {
      const [organizationType] = crmMount.types;
      const id = yield* RowId.encode(crmMount, organizationType, [1n]);
      const address = RowId.address(SPACE, crmMount, organizationType, [1n]);
      const setup = ['UPDATE contacts SET org_id = 1 WHERE contact_id <= 3'];
      const local = yield* makeFixture({ setup });
      const expected = yield* local.federator.query({ query: byOrganization(EID.make({ entityId: id })).ast });
      expect(expected.rows.length).toBeGreaterThan(0);

      const { remake, ids } = yield* makeFixture({ setup, spaceId: SPACE });
      const resolved: string[] = [];
      const federator = remake({
        ...ids,
        resolve: (mounts, named) => {
          resolved.push(...named);
          return ids.resolve(mounts, named);
        },
      });
      const ask = (uri: string) => federator.query({ query: byOrganization(uri).ast });
      const answer = yield* ask(address);
      expect(idsOf([answer])).toEqual(idsOf([expected]));
      expect(answer.rows.map(({ organization }) => organization)).toEqual(answer.rows.map(() => ({ '/': address })));

      const second = yield* ask(RowId.address(SPACE, crm2Mount, organizationType, [1n]));
      expect(second.rows.length).toBeGreaterThan(0);
      expect(new Set(mountsOf([second]))).toEqual(new Set(['crm2']));

      for (const uri of [
        RowId.address(SpaceId.random(), crmMount, organizationType, [1n]),
        EID.make({ spaceId: SPACE, entityId: id }),
        EID.make({ entityId: id }),
        `echo-fk:${SPACE}:crm:contacts%2F1`,
        `echo-fk:${SPACE}:crm:organizations%2F01`,
        `echo-fk:${SPACE}:nosuch:organizations%2F1`,
      ]) {
        const none = yield* ask(uri);
        expect(none.rows, uri).toEqual([]);
        expect(none.sources, uri).toMatchObject([
          { mount: 'crm', state: 'ok', truncated: false },
          { mount: 'crm2', state: 'ok', truncated: false },
        ]);
      }
      expect(resolved).toEqual([]);
    }),
  );

  it.effect('a ref is in a list that holds its URI as text, as ECHO compares the two by URI', () =>
    Effect.gen(function* () {
      const [organizationType] = crmMount.types;
      const setup = ['UPDATE contacts SET org_id = 1 WHERE contact_id <= 3'];
      const id = yield* RowId.encode(crmMount, organizationType, [1n]);
      const local = EID.make({ entityId: id });
      const address = RowId.address(SPACE, crmMount, organizationType, [1n]);
      for (const [spaceId, shown, other] of [
        [undefined, local, address],
        [SPACE, address, local],
      ] as const) {
        const { federator } = yield* makeFixture({ mounts: [crmMount], setup, spaceId });
        const ask = (organization: Filter.Any | string) =>
          federator.query({ query: Query.select(Filter.type(Person.Person, { organization })).ast });
        const everyone = idsOf([yield* federator.query({ query: people.ast })]);
        const members = idsOf([yield* ask(Filter.in(Ref.fromURI(shown).noInline().encode()))]);
        expect(members.length).toBeGreaterThan(0);

        const listed = yield* ask(Filter.in('text', shown));
        expect(idsOf([listed])).toEqual(members);
        const excluded = yield* ask(Filter.not(Filter.in(shown)));
        expect(idsOf([excluded])).toEqual(everyone.filter((person) => !members.includes(person)));
        // The other form is one no row shows.
        const none = yield* ask(Filter.in(other));
        expect(none.rows).toEqual([]);
        expect(idsOf([yield* ask(Filter.not(Filter.in(other)))])).toEqual(everyone);
        // Only `in` takes a ref for its URI.
        const equal = yield* ask(Filter.eq(shown));
        expect(equal.rows).toEqual([]);
        for (const { sources } of [listed, excluded, none, equal]) {
          expect(sources).toMatchObject([{ state: 'ok', truncated: false }]);
        }
      }
    }),
  );

  it.effect('the id in a URI that a list holds as text is looked up', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({
        mounts: [linkedMount, salesMount],
        setup: ["UPDATE contacts SET dept = 'SO-000007' WHERE contact_id <= 2"],
      });
      yield* federator.query({ query: orders.ast });
      const entityId = yield* RowId.encode(salesMount, salesMount.types[0], ['SO-000007']);
      const order = Filter.in(EID.make({ entityId }));
      const query = Query.select(Filter.and(Filter.type(Person.Person), Filter.props({ order })));
      expect((yield* federator.query({ query: query.ast })).rows).toHaveLength(2);
    }),
  );

  it.effect('a ref has no order, so a comparison by order matches no row', () =>
    Effect.gen(function* () {
      const id = yield* RowId.encode(crmMount, crmMount.types[0], [5n]);
      const address = RowId.address(SPACE, crmMount, crmMount.types[0], [5n]);
      for (const [spaceId, uri] of [
        [undefined, EID.make({ entityId: id })],
        [undefined, EID.make({ spaceId: SPACE, entityId: id })],
        [SPACE, address],
      ] as const) {
        const { federator } = yield* makeFixture({ mounts: [crmMount], spaceId });
        const encoded = Ref.fromURI(uri).noInline().encode();
        for (const filter of [Filter.gt, Filter.gte, Filter.lt, Filter.lte]
          .flatMap((compare) => [compare(encoded), compare(uri)])
          .concat(Filter.between(encoded, encoded))) {
          const ask = (organization: Filter.Any) =>
            federator.query({ query: Query.select(Filter.type(Person.Person, { organization })).ast });
          const answer = yield* ask(filter);
          expect(answer.rows, Filter.pretty(filter)).toEqual([]);
          expect(answer.sources).toMatchObject([{ state: 'ok', truncated: false }]);
          expect((yield* ask(Filter.not(filter))).rows).toHaveLength(size.contacts);
        }
      }
    }),
  );

  it.effect('with a space the negation of a ref operand keeps every row that shows another address', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({
        mounts: [crmMount],
        setup: ['UPDATE contacts SET org_id = 1 WHERE contact_id <= 3'],
        spaceId: SPACE,
      });
      const everyone = yield* federator.query({ query: people.ast });
      const address = RowId.address(SPACE, crmMount, crmMount.types[0], [1n]);
      const local = yield* RowId.encode(crmMount, crmMount.types[0], [1n]);
      const without = (uri: string) =>
        Query.select(
          Filter.type(Person.Person, {
            organization: Filter.neq(Ref.fromURI(URI.make(uri)).noInline().encode()),
          }),
        );
      const others = everyone.rows.filter(({ organization }) => !refersTo(organization, `"${address}"`));
      expect(others.length).toBeLessThan(everyone.rows.length);
      expect(idsOf([yield* federator.query({ query: without(address).ast })])).toEqual(others.map(({ id }) => id));
      const named = yield* federator.query({ query: without(EID.make({ entityId: local })).ast });
      expect(idsOf([named])).toEqual(idsOf([everyone]));
      expect(named.sources).toMatchObject([{ truncated: false }]);
    }),
  );

  describe('read', () => {
    const [organizationType] = crmMount.types;
    const [orderType, productType] = salesMount.types;
    const organizationAt = (key: bigint) => RowId.address(SPACE, crmMount, organizationType, [key]);
    const orderAddress = `echo-fk:${SPACE}:sales:orders%2FSO-000007`;
    const keysOf = ({ rows }: Federator.QueryAnswer) => rows.map((row) => row['@meta']);

    it.effect('rows are read by the keys their addresses hold, with no id lookup', () =>
      Effect.gen(function* () {
        const { remake, ids, requests } = yield* makeFixture({ spaceId: SPACE });
        let lookups = 0;
        const counted = <T>(effect: T): T => {
          lookups++;
          return effect;
        };
        const federator = remake({
          ...ids,
          resolve: (mounts, named) => counted(ids.resolve(mounts, named)),
          lookup: (named) => counted(ids.lookup(named)),
        });
        const answer = yield* federator.read([orderAddress, organizationAt(7n), orderAddress]);
        expect(keysOf(answer)).toEqual([
          { keys: [{ source: 'crm', id: 'organizations/7' }] },
          { keys: [{ source: 'sales', id: 'orders/SO-000007' }] },
        ]);
        expect(answer.versions.map(({ mount }) => mount)).toEqual(['crm', 'sales']);
        expect(answer.next).toBeUndefined();
        expect(requests.map(({ mount, constrain }) => [mount.name, constrain?.keys.length])).toEqual([
          ['crm', 1],
          ['sales', 1],
        ]);
        expect(lookups).toBe(0);
        // The id of the order is known from here on.
        const id = yield* RowId.encode(salesMount, orderType, ['SO-000007']);
        expect((yield* ids.lookup([id])).get(id)).toMatchObject({ table: 'orders', key: ['SO-000007'] });
      }),
    );

    it.effect('an address that names no row here sends no request', () =>
      Effect.gen(function* () {
        const { federator, requests } = yield* makeFixture({ spaceId: SPACE });
        const none = yield* federator.read([
          RowId.address(SpaceId.random(), crmMount, organizationType, [1n]),
          `echo-fk:${SPACE}:nosuch:organizations%2F1`,
          `echo-fk:${SPACE}:crm:nosuch%2F1`,
          `echo-fk:${SPACE}:crm:organizations%2F012`,
          EID.make({ entityId: yield* RowId.encode(crmMount, organizationType, [1n]) }),
          'not a uri',
        ]);
        expect(none).toEqual({ rows: [], versions: [], sources: [] });
        expect(yield* federator.read([])).toEqual(none);

        const placeless = yield* makeFixture();
        expect(yield* placeless.federator.read([organizationAt(1n)])).toEqual(none);
        expect([...requests, ...placeless.requests]).toEqual([]);
      }),
    );

    it.effect('a missing row is left out, and its source has answered', () =>
      Effect.gen(function* () {
        const { federator } = yield* makeFixture({ spaceId: SPACE });
        const answer = yield* federator.read([organizationAt(999_999n)]);
        expect(answer.rows).toEqual([]);
        expect(answer.sources).toMatchObject([{ mount: 'crm', state: 'ok', truncated: false }]);
      }),
    );

    it.effect('addresses of one table are one request, and a table keyed by a column is read too', () =>
      Effect.gen(function* () {
        const { federator, requests } = yield* makeFixture({ spaceId: SPACE });
        const pair = yield* federator.read([organizationAt(3n), organizationAt(2n)]);
        expect(keysOf(pair)).toEqual(
          ['2', '3'].map((key) => ({ keys: [{ source: 'crm', id: `organizations/${key}` }] })),
        );
        expect(requests.map(({ constrain }) => constrain?.keys.length)).toEqual([2]);

        const id = EntityId.deterministic('product', 3);
        expect(idsOf([yield* federator.read([RowId.address(SPACE, salesMount, productType, [id])])])).toEqual([id]);
      }),
    );

    it.effect('a source that cannot be reached is named beside the rows of the others', () =>
      Effect.gen(function* () {
        const { federator } = yield* makeFixture({ spaceId: SPACE, adapters: { crm: undefined } });
        const answer = yield* federator.read([organizationAt(7n), orderAddress]);
        expect(keysOf(answer)).toEqual([{ keys: [{ source: 'sales', id: 'orders/SO-000007' }] }]);
        expect(answer.sources).toMatchObject([
          { mount: 'crm', state: 'unreachable' },
          { mount: 'sales', state: 'ok' },
        ]);
      }),
    );

    it.effect('a table gives at most 1,000 rows, and says when it was asked for more', () =>
      Effect.gen(function* () {
        const { federator, requests } = yield* makeFixture({
          mounts: [crmMount, salesMount],
          size: { contacts: 1_200 },
          spaceId: SPACE,
        });
        const contactType = crmMount.types[1];
        const contactsTo = (count: number) =>
          Array.from({ length: count }, (_, index) => RowId.address(SPACE, crmMount, contactType, [BigInt(index + 1)]));
        const full = yield* federator.read([...contactsTo(1_000), orderAddress]);
        expect(full.rows).toHaveLength(1_001);
        expect(full.sources.every(({ truncated }) => !truncated)).toBe(true);

        requests.length = 0;
        const cut = yield* federator.read([...contactsTo(1_001), orderAddress]);
        expect(cut.rows).toHaveLength(1_001);
        expect(cut.sources).toMatchObject([
          { mount: 'crm', truncated: true },
          { mount: 'sales', truncated: false },
        ]);
        expect(requests.map(({ constrain }) => constrain?.keys.length)).toEqual([1_000, 1]);
      }),
    );

    it.effect('rows past 4 MB are left out, and every source that lost one says so', () =>
      Effect.gen(function* () {
        const { federator } = yield* makeFixture({
          spaceId: SPACE,
          setup: ["UPDATE organizations SET about = printf('%.*c', 1500000, 'x') WHERE org_id <= 3"],
        });
        const large = [1n, 2n, 3n].map(organizationAt);
        // The source of the large rows cuts its answer, which holds back no row of another.
        const one = yield* federator.read([...large, orderAddress]);
        expect(mountsOf([one])).toEqual(['crm', 'crm', 'sales']);
        expect(one.sources).toMatchObject([
          { mount: 'crm', truncated: true },
          { mount: 'sales', truncated: false },
        ]);

        const second = RowId.address(SPACE, crm2Mount, organizationType, [1n]);
        const both = yield* federator.read([large[0], large[1], second]);
        expect(mountsOf([both])).toEqual(['crm', 'crm']);
        expect(both.sources).toMatchObject([
          { mount: 'crm', truncated: false },
          { mount: 'crm2', truncated: true },
        ]);
      }),
    );
  });

  it.effect('an id store that fails is a typed error', () =>
    Effect.gen(function* () {
      const { ids, remake } = yield* makeFixture();
      const error = new SqlError.SqlError({
        reason: new SqlError.UnknownError({ cause: new Error('Locked'), message: 'Locked' }),
      });
      const recording = remake({ ...ids, record: () => Effect.fail(error) });
      expect(yield* Effect.flip(recording.query({ query: orders.ast }))).toMatchObject({ _tag: 'IdStoreError' });
      const resolving = remake({ ...ids, resolve: () => Effect.fail(error) });
      expect(yield* Effect.flip(resolving.query({ query: byId(EntityId.random()).ast }))).toMatchObject({
        _tag: 'IdStoreError',
      });
    }),
  );

  it.effect('orders of a contact cross sources in one statement each', () =>
    Effect.gen(function* () {
      const { federator, requests, sales } = yield* makeFixture();
      yield* sales.unsafe('UPDATE orders SET contact_id = 5 WHERE total_cents % 2 = 0');
      const all = rowsOf(yield* walk(federator, orders));
      const contact = (yield* federator.query({ query: people.ast, limit: 5 })).rows[4];
      const expected = all.filter((order) => refersTo(order.contact, contact.id));
      expect(expected.length).toBeGreaterThan(3);

      const query = byId(contact.id).referencedBy(SalesOrder, 'contact');
      requests.length = 0;
      const answer = yield* federator.query({ query: query.ast });
      expect(idsOf([answer]).toSorted()).toEqual(expected.map(({ id }) => id).toSorted());
      expect(requests.map(({ mount }) => mount.name)).toEqual(['crm', 'sales']);
      expect(answer.sources.map(({ mount, state }) => [mount, state])).toEqual([
        ['crm', 'ok'],
        ['sales', 'ok'],
      ]);

      // The window counts the rows of the hop, not those of the table.
      const byTotal = query.orderBy(Order.property('total', 'desc'));
      const totals = expected.map(({ total }) => Number(total)).sort((left, right) => right - left);
      const pages = yield* walk(federator, byTotal, 2);
      expect(rowsOf(pages).map(({ total }) => total)).toEqual(totals);
      const window = yield* walk(federator, byTotal.limit(3), 2);
      expect(rowsOf(window).map(({ total }) => total)).toEqual(totals.slice(0, 3));
      const skipped = yield* walk(federator, byTotal.skip(1), 2);
      expect(rowsOf(skipped).map(({ total }) => total)).toEqual(totals.slice(1));
    }),
  );

  it.effect('the contact of an order crosses back', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture();
      const [order] = (yield* federator.query({ query: orders.ast, limit: 1 })).rows;
      requests.length = 0;
      const answer = yield* federator.query({ query: byId(order.id).reference('contact').ast });
      expect(answer.rows).toHaveLength(1);
      expect(answer.rows[0]['@type']).toContain('person');
      expect(refersTo(order.contact, answer.rows[0].id)).toBe(true);
      expect(requests.map(({ mount }) => mount.name)).toEqual(['sales', 'crm']);
    }),
  );

  it.effect('a hop from two sources into one returns every object once', () =>
    Effect.gen(function* () {
      const sales2: Mount.Mount = { ...salesMount, name: 'sales2', source: 'sales2', tag: 4 };
      const other = yield* makeSources({ ...size, seed: 2 });
      const { federator } = yield* makeFixture({
        mounts: [crmMount, crm2Mount, salesMount, sales2],
        adapters: { sales2: SqliteAdapter.make(other.sales) },
      });
      const all = rowsOf(yield* walk(federator, orders));
      expect(all).toHaveLength(60);
      const wanted = new Set(all.map(({ contact }) => JSON.stringify(contact)));

      const pages = yield* walk(federator, orders.reference('contact').orderBy(Order.property('fullName', 'asc')), 7);
      expect(new Set(idsOf(pages)).size).toBe(rowsOf(pages).length);
      expect(rowsOf(pages)).toHaveLength(wanted.size);
      const names = rowsOf(pages).map(({ fullName }) => String(fullName));
      expect(names).toEqual(byteSorted(names));

      // The window of the anchor holds over both sources.
      const highest = all.toSorted((left, right) => Number(right.total) - Number(left.total)).slice(0, 5);
      const [first] = yield* walk(
        federator,
        orders.orderBy(Order.property('total', 'desc')).limit(5).reference('contact'),
      );
      expect(first.rows).toHaveLength(new Set(highest.map(({ contact }) => JSON.stringify(contact))).size);
      expect(first.rows.every(({ id }) => highest.some(({ contact }) => refersTo(contact, id)))).toBe(true);
    }),
  );

  it.effect('a hop within the anchor source stays one statement', () =>
    Effect.gen(function* () {
      const { federator, requests, sales } = yield* makeFixture({
        setup: ['UPDATE contacts SET org_id = 1 WHERE contact_id <= 3'],
      });
      yield* sales.unsafe('UPDATE orders SET contact_id = 1 + total_cents % 6');
      const [organization] = (yield* federator.query({ query: organizations.ast, limit: 1 })).rows;
      requests.length = 0;
      const members = yield* federator.query({
        query: byId(organization.id).referencedBy(Person.Person, 'organization').ast,
      });
      expect(requests.map(({ mount }) => mount.name)).toEqual(['crm']);
      requests.length = 0;
      const answer = yield* federator.query({
        query: byId(organization.id).referencedBy(Person.Person, 'organization').referencedBy(SalesOrder, 'contact')
          .ast,
      });
      expect(requests.map(({ mount }) => mount.name)).toEqual(['crm', 'sales']);
      const memberIds = idsOf([members]);
      expect(answer.rows.length).toBeGreaterThan(0);
      expect(answer.rows.every(({ contact }) => memberIds.some((id) => refersTo(contact, id)))).toBe(true);
    }),
  );

  it.effect('two hops across sources are refused', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture();
      const [contact] = (yield* federator.query({ query: people.ast, limit: 1 })).rows;
      requests.length = 0;
      const query = byId(contact.id).referencedBy(SalesOrder, 'contact').reference('contact');
      const error = yield* Effect.flip(federator.query({ query: query.ast }));
      expect(error).toMatchObject({ _tag: 'QueryRefusedError', reason: 'hops' });
      expect(requests).toEqual([]);
    }),
  );

  it.effect('a traversal the hop cannot carry is refused before any source is asked', () =>
    Effect.gen(function* () {
      const doubled: Mount.Mount = {
        ...salesMount,
        types: salesMount.types.map((type) =>
          type.table === 'orders'
            ? {
                ...type,
                fields: [
                  ...type.fields,
                  { kind: 'ref', field: 'payer', columns: ['contact_id'], target: 'org.dxos.type.person' },
                ],
              }
            : type,
        ),
      };
      const { federator, requests } = yield* makeFixture({ mounts: [crmMount, doubled] });
      for (const query of [people.referencedBy(SalesOrder), orders.reference('contact').reference('organization')]) {
        const error = yield* Effect.flip(federator.query({ query: query.ast }));
        expect(error).toMatchObject({ _tag: 'QueryRefusedError', reason: 'unsupported' });
      }
      expect(requests).toEqual([]);

      const named = yield* federator.query({ query: people.referencedBy(SalesOrder, 'contact').ast });
      expect(named.rows).toHaveLength(size.orders);
    }),
  );

  it.effect('an anchor of more than 1,000 rows makes the answer truncated on every page', () =>
    Effect.gen(function* () {
      for (const { contacts, truncated } of [
        { contacts: 1_000, truncated: false },
        { contacts: 1_001, truncated: true },
      ]) {
        const { federator, sales } = yield* makeFixture({ mounts: [crmMount, salesMount], size: { contacts } });
        // The last contact is the one past the cap.
        yield* sales.unsafe('UPDATE orders SET contact_id = CASE WHEN total_cents % 2 = 0 THEN 1 ELSE ? END', [
          contacts,
        ]);
        const pages = yield* walk(federator, people.referencedBy(SalesOrder, 'contact').limit(100), 5);
        expect(pages.length).toBeGreaterThan(1);
        for (const { sources } of pages) {
          expect(sources).toMatchObject([
            { mount: 'crm', truncated },
            { mount: 'sales', truncated: false },
          ]);
        }
        expect(rowsOf(pages).length === size.orders).toBe(!truncated);
      }
    }),
  );

  it.effect('skip counts once per source over all pages', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const query = organizations.orderBy(Order.property('name', 'asc'));
      const [whole] = yield* walk(federator, query, 100);
      const skipped = new Map<string, number>();
      const expected = whole.rows
        .filter((_, index) => {
          const { mount } = whole.versions[index];
          skipped.set(mount, (skipped.get(mount) ?? 0) + 1);
          return (skipped.get(mount) ?? 0) > 5;
        })
        .map(({ id }) => id);
      expect(expected).toHaveLength(70);
      for (const limit of [1, 7, 100]) {
        expect(idsOf(yield* walk(federator, query.skip(5), limit))).toEqual(expected);
      }
    }),
  );

  it.effect('a source that fails after the first page is waited for', () =>
    Effect.gen(function* () {
      const { crm: other } = yield* makeSources({ ...size, seed: 2 });
      const adapter = SqliteAdapter.make(other);
      let offline = false;
      const { federator } = yield* makeFixture({
        adapters: {
          crm2: {
            ...adapter,
            query: (request) =>
              Effect.suspend(() =>
                offline
                  ? Effect.fail(new SourceAdapter.SourceError({ mount: 'crm2', message: 'Offline' }))
                  : adapter.query(request),
              ),
          },
        },
      });
      const query = organizations.orderBy(Order.property('name', 'asc'));
      const [whole] = yield* walk(federator, query, 100);
      const first = yield* federator.query({ query: query.ast, limit: 10 });

      offline = true;
      const stalled = yield* federator.query({ query: query.ast, limit: 10, cursor: first.next });
      expect(stalled).toMatchObject({ rows: [], versions: [], next: first.next });
      expect(stalled.sources).toMatchObject([
        { mount: 'crm', state: 'ok' },
        { mount: 'crm2', state: 'failed' },
      ]);

      offline = false;
      const rest = yield* federator.query({ query: query.ast, limit: 100, cursor: stalled.next });
      expect(idsOf([first, rest])).toEqual(idsOf([whole]));
    }),
  );

  it.effect('a source that fails on the first page is left out of the walk', () =>
    Effect.gen(function* () {
      const { crm: other } = yield* makeSources({ ...size, seed: 2 });
      const adapter = SqliteAdapter.make(other);
      let calls = 0;
      const { federator } = yield* makeFixture({
        adapters: {
          crm2: {
            ...adapter,
            query: (request) =>
              Effect.suspend(() =>
                calls++ === 0
                  ? Effect.fail(new SourceAdapter.SourceError({ mount: 'crm2', message: 'Offline' }))
                  : adapter.query(request),
              ),
          },
        },
      });
      const pages = yield* walk(federator, organizations.orderBy(Order.property('name', 'asc')), 7);
      expect(new Set(mountsOf(pages))).toEqual(new Set(['crm']));
      expect(idsOf(pages)).toHaveLength(40);
      expect(namesOf(pages)).toEqual(byteSorted(namesOf(pages)));
      expect(calls).toBe(1);
      for (const { sources } of pages) {
        expect(sources).toMatchObject([
          { mount: 'crm', state: 'ok' },
          { mount: 'crm2', state: 'failed' },
        ]);
      }
    }),
  );

  it.effect('an anchor source that fails after the first page is waited for', () =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const adapter = SqliteAdapter.make(crm);
      let offline = false;
      const { federator } = yield* makeFixture({
        mounts: [crmMount, salesMount],
        adapters: {
          crm: {
            ...adapter,
            query: (request) =>
              Effect.suspend(() =>
                offline
                  ? Effect.fail(new SourceAdapter.SourceError({ mount: 'crm', message: 'Offline' }))
                  : adapter.query(request),
              ),
          },
        },
      });
      const query = people.referencedBy(SalesOrder, 'contact');
      const first = yield* federator.query({ query: query.ast, limit: 10 });
      offline = true;
      const stalled = yield* federator.query({ query: query.ast, limit: 10, cursor: first.next });
      expect(stalled).toMatchObject({ rows: [], next: first.next });
      expect(stalled.sources).toMatchObject([
        { mount: 'crm', state: 'failed' },
        { mount: 'sales', state: 'ok' },
      ]);
      offline = false;
      const rest = yield* federator.query({ query: query.ast, limit: 100, cursor: stalled.next });
      expect(new Set(idsOf([first, rest])).size).toBe(size.orders);
      expect(rowsOf([first, rest])).toHaveLength(size.orders);

      offline = true;
      const partial = yield* federator.query({ query: query.ast, limit: 10 });
      expect(partial.rows).toEqual([]);
      expect(partial.next).toBeUndefined();
      expect(partial.sources).toMatchObject([
        { mount: 'crm', state: 'failed' },
        { mount: 'sales', state: 'ok' },
      ]);
    }),
  );

  it.effect('an answer in a state that is not ok is a failure of its source', () =>
    Effect.gen(function* () {
      for (const state of ['failed', 'timeout', 'unreachable'] as const) {
        const { crm: other } = yield* makeSources({ ...size, seed: 2 });
        const adapter = SqliteAdapter.make(other);
        let answers: 'ok' | 'rows' | 'nothing' = 'ok';
        const { federator } = yield* makeFixture({
          adapters: {
            crm2: {
              ...adapter,
              query: (request) =>
                Effect.map(adapter.query(request), (answer) =>
                  answers === 'ok'
                    ? answer
                    : {
                        ...answer,
                        ...(answers === 'nothing' && { rows: [], objects: [], positions: [], order: [] }),
                        state: { ...answer.state, state },
                      },
                ),
            },
          },
        });
        const query = organizations.orderBy(Order.property('name', 'asc'));
        const sources = [
          { mount: 'crm', state: 'ok' },
          { mount: 'crm2', state },
        ];
        const [whole] = yield* walk(federator, query, 100);
        const first = yield* federator.query({ query: query.ast, limit: 10 });

        for (const kind of ['rows', 'nothing'] as const) {
          answers = kind;
          const stalled = yield* federator.query({ query: query.ast, limit: 10, cursor: first.next });
          expect(stalled).toMatchObject({ rows: [], versions: [], next: first.next, sources });
          const partial = yield* federator.query({ query: query.ast, limit: 100 });
          expect(partial.sources).toMatchObject(sources);
          expect(partial.rows).toHaveLength(size.organizations);
          expect(new Set(mountsOf([partial]))).toEqual(new Set(['crm']));
        }

        answers = 'ok';
        const rest = yield* federator.query({ query: query.ast, limit: 100, cursor: first.next });
        expect(idsOf([first, rest])).toEqual(idsOf([whole]));
      }
    }),
  );

  it.effect('an anchor answer in a state that is not ok fails the page of the hop', () =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const adapter = SqliteAdapter.make(crm);
      let late = false;
      const { federator } = yield* makeFixture({
        mounts: [crmMount, salesMount],
        adapters: {
          crm: {
            ...adapter,
            query: (request) =>
              Effect.map(adapter.query(request), (answer) =>
                late ? { ...answer, state: { ...answer.state, state: 'timeout' as const } } : answer,
              ),
          },
        },
      });
      const query = people.referencedBy(SalesOrder, 'contact');
      const sources = [
        { mount: 'crm', state: 'timeout' },
        { mount: 'sales', state: 'ok' },
      ];
      const first = yield* federator.query({ query: query.ast, limit: 10 });
      late = true;
      const stalled = yield* federator.query({ query: query.ast, limit: 10, cursor: first.next });
      expect(stalled).toMatchObject({ rows: [], versions: [], next: first.next, sources });
      const partial = yield* federator.query({ query: query.ast, limit: 10 });
      expect(partial).toMatchObject({ rows: [], sources });
      expect(partial.next).toBeUndefined();
      late = false;
      const rest = yield* federator.query({ query: query.ast, limit: 100, cursor: first.next });
      expect(new Set(idsOf([first, rest])).size).toBe(size.orders);
    }),
  );

  it.effect('the window of an anchor held by two mounts counts over both when each holds the target', () =>
    Effect.gen(function* () {
      const { federator, requests } = yield* makeFixture({
        setup: ['UPDATE contacts SET org_id = 1 + contact_id % 40'],
      });
      const byName = organizations.orderBy(Order.property('name', 'asc'));
      const [organization] = (yield* federator.query({ query: byName.limit(1).ast })).rows;
      const everyone = rowsOf(yield* walk(federator, people, 500));
      const expected = everyone.filter((person) => refersTo(person.organization, organization.id)).map(({ id }) => id);
      expect(expected.length).toBeGreaterThan(0);

      const members = byName.limit(1).referencedBy(Person.Person, 'organization');
      for (const limit of [1, 100]) {
        expect(idsOf(yield* walk(federator, members, limit)).toSorted()).toEqual(expected.toSorted());
      }

      const [person] = (yield* federator.query({
        query: people.orderBy(Order.property('fullName', 'asc')).limit(1).ast,
      })).rows;
      const employer = yield* federator.query({
        query: people.orderBy(Order.property('fullName', 'asc')).limit(1).reference('organization').ast,
      });
      expect(employer.rows).toHaveLength(1);
      expect(refersTo(person.organization, employer.rows[0].id)).toBe(true);

      // A skip counts per source, as it does in a query with no traversal.
      const skipped = idsOf(yield* walk(federator, organizations.skip(35), 100));
      const later = everyone.filter(({ organization }) => skipped.some((id) => refersTo(organization, id)));
      const found = yield* walk(federator, organizations.skip(35).referencedBy(Person.Person, 'organization'), 100);
      expect(idsOf(found).toSorted()).toEqual(later.map(({ id }) => id).toSorted());

      // With no window each source joins for itself.
      requests.length = 0;
      yield* federator.query({ query: organizations.referencedBy(Person.Person, 'organization').ast });
      expect(requests.map(({ mount }) => mount.name)).toEqual(['crm', 'crm2']);
    }),
  );

  it.effect('an anchor over two mounts with a skip and no limit is joined by each source, past 1,000 rows', () =>
    Effect.gen(function* () {
      const { federator, requests, sales } = yield* makeFixture({
        setup: [
          `WITH RECURSIVE ids(id) AS (SELECT 1001 UNION ALL SELECT id + 1 FROM ids WHERE id < 1100)
            INSERT INTO organizations (org_id, title) SELECT id, 'late ' || id FROM ids`,
          `WITH RECURSIVE ids(id) AS (SELECT 101 UNION ALL SELECT id + 1 FROM ids WHERE id < 1000)
            INSERT INTO organizations (org_id, title) SELECT id, 'early ' || id FROM ids`,
          'UPDATE contacts SET org_id = CASE WHEN contact_id <= 5 THEN 3 ELSE 1000 + contact_id END',
        ],
      });
      yield* sales.unsafe('UPDATE orders SET contact_id = 1 + total_cents % 10');
      const members = organizations.skip(5).referencedBy(Person.Person, 'organization');
      const answer = yield* federator.query({ query: members.ast, limit: 500 });
      expect(requests.map(({ mount }) => mount.name)).toEqual(['crm', 'crm2']);
      expect(answer.sources.some(({ truncated }) => truncated)).toBe(false);
      // The first five contacts of each mount belong to an organization the skip leaves out.
      const everyone = yield* federator.query({ query: people.ast, limit: 500 });
      const expected = idsOf([everyone]).filter((_, index) => index % size.contacts >= 5);
      expect(expected).toHaveLength(110);
      expect(idsOf([answer])).toEqual(expected);

      requests.length = 0;
      const placed = yield* federator.query({ query: members.referencedBy(SalesOrder, 'contact').ast, limit: 500 });
      expect(requests.map(({ mount }) => mount.name)).toEqual(['crm', 'sales']);
      const all = yield* federator.query({ query: orders.ast, limit: 500 });
      const wanted = all.rows.filter(({ contact }) => expected.some((id) => refersTo(contact, id)));
      expect(wanted.length).toBeGreaterThan(0);
      expect(idsOf([placed])).toEqual(wanted.map(({ id }) => id));
    }),
  );

  it.effect('a traversal after a windowed anchor is refused by what it crosses', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture();
      const members = organizations.limit(1).referencedBy(Person.Person, 'organization');
      const error = yield* Effect.flip(federator.query({ query: members.referencedBy(SalesOrder, 'contact').ast }));
      expect(error).toMatchObject({ _tag: 'QueryRefusedError', reason: 'unsupported' });
    }),
  );

  it.effect('an anchor skip over 10,000 joins no row, in one source and across two', () =>
    Effect.gen(function* () {
      const { federator, sales } = yield* makeFixture({
        mounts: [crmMount, salesMount],
        size: { contacts: 10_010 },
      });
      // An offset cut to 10,000 would reach this contact, which the skip leaves out.
      yield* sales.unsafe('UPDATE orders SET contact_id = 10003');
      const skipped = people.skip(10_005);
      for (const query of [skipped.referencedBy(SalesOrder, 'contact'), skipped.reference('organization')]) {
        const answer = yield* federator.query({ query: query.ast, limit: 10 });
        expect(answer.rows).toEqual([]);
        expect(answer.sources[0]).toMatchObject({ mount: 'crm', state: 'ok', truncated: true });
      }
      const reached = people.skip(10_000).referencedBy(SalesOrder, 'contact');
      expect((yield* federator.query({ query: reached.ast, limit: 100 })).rows).toHaveLength(size.orders);
    }),
  );
});
