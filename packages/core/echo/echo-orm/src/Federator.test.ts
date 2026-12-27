//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';

import { Filter, Order, Query } from '@dxos/echo';
import { EntityId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import * as Federator from './Federator.ts';
import type * as Mount from './Mount.ts';
import * as MountIdStore from './MountIdStore.ts';
import * as SourceAdapter from './SourceAdapter.ts';
import * as SqliteAdapter from './sqlite/SqliteAdapter.ts';
import { type FixtureSize, Product, Order as SalesOrder, crmMount, makeSources, salesMount } from './testing/index.ts';

const size: FixtureSize = { organizations: 40, contacts: 60, orders: 30, products: 5 };

const crm2Mount: Mount.Mount = { ...crmMount, name: 'crm2', source: 'crm2', tag: 3 };

const organizations = Query.select(Filter.type(Organization.Organization));
const people = Query.select(Filter.type(Person.Person));
const orders = Query.select(Filter.type(SalesOrder));

type FixtureOptions = {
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
    return { federator: Federator.make({ mounts, adapters, ids }), ids, requests, crm, crm2 };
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

  it.effect('no limit means 500 and truncated', () =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture({ mounts: [crmMount], size: { contacts: 1_200 } });
      const answer = yield* federator.query({ query: people.ast });
      expect(answer.rows).toHaveLength(500);
      expect(answer.sources[0].truncated).toBe(true);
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
      const valid = JSON.parse(Buffer.from(next, 'base64url').toString());
      const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const garbage = [
        '',
        'x',
        '%%%',
        encode(null),
        encode({ ...valid, positions: { crm: 'elsewhere' } }),
        encode({ ...valid, positions: { crm: [{ $big: 'abc' }], crm2: [{ $big: 'abc' }] } }),
        encode({ ...valid, positions: { crm: ['1', '2', '3'], crm2: ['1', '2', '3'] } }),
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

      yield* federator.query({ query: Query.select(Filter.type(Product)).ast, limit: 5 });
      expect(records).toHaveLength(1);
    }),
  );
});
