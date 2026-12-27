//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';

import { Filter, Order, Query } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

import * as Limits from '../Limits.ts';
import * as Row from '../Row.ts';
import * as RowId from '../RowId.ts';
import type * as SourceAdapter from '../SourceAdapter.ts';
import { type FixtureSize } from './fixture.ts';
import { crmMount } from './mounts.ts';

const size: FixtureSize = { organizations: 30, contacts: 200, orders: 1, products: 1 };

/** A request against the `crm` mount for the first page of `query`. */
const request = (
  query: Query.Any,
  options: Partial<Omit<SourceAdapter.SourceQuery, 'query'>> = {},
): SourceAdapter.SourceQuery => ({
  mount: crmMount,
  limit: 500,
  resolveId: (id) => RowId.decodeInteger([crmMount], id),
  ...options,
  query: query.ast,
});

/** Reads page after page by position; the page count is bounded so that a position that does not advance fails. */
const walk = (adapter: SourceAdapter.SourceAdapter, query: Query.Any, limit: number) =>
  Effect.gen(function* () {
    const pages: SourceAdapter.SourceAnswer[] = [];
    let after: unknown[] | undefined;
    for (let page = 0; page < 500; page++) {
      const answer = yield* adapter.query(request(query, { limit, after }));
      pages.push(answer);
      const last = answer.positions.at(-1);
      if (!last || (answer.rows.length < limit && !answer.state.truncated)) {
        return pages;
      }
      // A cursor carries the position as JSON.
      after = JSON.parse(JSON.stringify(last));
    }
    return yield* Effect.die(new Error('The walk did not end'));
  });

const ids = (pages: readonly SourceAdapter.SourceAnswer[]) =>
  pages.flatMap((page) => page.objects.map((object) => object.id));

const byteLength = (answer: SourceAdapter.SourceAnswer) =>
  answer.objects.reduce((total, object) => total + new TextEncoder().encode(JSON.stringify(object)).length, 0);

/**
 * The assertions every adapter must pass.
 * `makeAdapter` returns an adapter over the `crm` fixture of `size`, after running the `setup` statements on it.
 */
export const adapterContract = (
  name: string,
  makeAdapter: (
    size: FixtureSize,
    setup?: readonly string[],
  ) => Effect.Effect<SourceAdapter.SourceAdapter, unknown, Scope.Scope>,
): void => {
  describe(`adapter contract: ${name}`, () => {
    const organizations = Query.select(Filter.type(Organization.Organization));
    const people = Query.select(Filter.type(Person.Person));

    it.effect('introspect lists every table with its columns and primary key', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const { tables } = yield* adapter.introspect();
        const shape = tables.map((table) => ({
          name: table.name,
          columns: table.columns.map((column) => column.name),
          primaryKey: table.columns.filter((column) => column.primaryKey).map((column) => column.name),
        }));
        expect(shape).toEqual([
          {
            name: 'contacts',
            columns: ['contact_id', 'given', 'family', 'mail', 'job', 'dept', 'org_id', 'ver'],
            primaryKey: ['contact_id'],
          },
          { name: 'memberships', columns: ['contact_id', 'org_id', 'role'], primaryKey: ['contact_id', 'org_id'] },
          {
            name: 'organizations',
            columns: ['org_id', 'title', 'about', 'url', 'phase', 'ver'],
            primaryKey: ['org_id'],
          },
        ]);
      }),
    );

    it.effect('query returns rows, one position each, and state ok', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const answer = yield* adapter.query(
          request(organizations.orderBy(Order.property('name', 'desc')), { limit: 10 }),
        );
        expect(answer.mapping.table).toBe('organizations');
        expect(answer.rows).toHaveLength(10);
        expect(answer.objects).toHaveLength(10);
        expect(answer.positions).toHaveLength(10);
        expect(answer.order).toEqual([
          { direction: 'desc', integer: false },
          { direction: 'asc', integer: true },
        ]);
        const [object] = answer.objects;
        const [key] = Row.keyOf(answer.mapping, answer.rows[0]);
        expect(object.id).toBe(yield* RowId.encode(crmMount, answer.mapping, [key]));
        expect(answer.positions[0]).toEqual([object.name, String(key)]);
        expect(answer.state).toMatchObject({ mount: 'crm', state: 'ok', truncated: false, scan: false });
        expect(answer.state.sqlMs).toBeGreaterThanOrEqual(0);
      }),
    );

    it.effect('a walk page by page returns every row once', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const query = people.orderBy(Order.property('department', 'asc'));
        const whole = yield* adapter.query(request(query));
        const pages = yield* walk(adapter, query, 37);
        expect(pages.length).toBeGreaterThan(1);
        expect(ids(pages)).toEqual(ids([whole]));
        expect(new Set(ids(pages)).size).toBe(size.contacts);
      }),
    );

    it.effect('a page stops at the row cap and says it is truncated', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter({ ...size, contacts: Limits.MAX_PAGE_ROWS + 200 });
        const answer = yield* adapter.query(request(people, { limit: Limits.MAX_PAGE_ROWS + 500 }));
        expect(answer.rows).toHaveLength(Limits.MAX_PAGE_ROWS);
        expect(answer.positions).toHaveLength(Limits.MAX_PAGE_ROWS);
        expect(answer.state.truncated).toBe(true);
        const pages = yield* walk(adapter, people, Limits.MAX_PAGE_ROWS + 500);
        expect(ids(pages)).toHaveLength(Limits.MAX_PAGE_ROWS + 200);
        expect(new Set(ids(pages)).size).toBe(Limits.MAX_PAGE_ROWS + 200);
        expect(pages.at(-1)?.state.truncated).toBe(false);
      }),
    );

    it.effect('a result of exactly the row cap is not truncated', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter({ ...size, contacts: Limits.MAX_PAGE_ROWS });
        const answer = yield* adapter.query(request(people, { limit: Limits.MAX_PAGE_ROWS + 500 }));
        expect(answer.rows).toHaveLength(Limits.MAX_PAGE_ROWS);
        expect(answer.state.truncated).toBe(false);
      }),
    );

    it.effect('a page stops at the byte cap and says it is truncated', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size, ['UPDATE organizations SET about = hex(zeroblob(100000))']);
        const answer = yield* adapter.query(request(organizations));
        expect(answer.rows.length).toBeGreaterThan(0);
        expect(answer.rows.length).toBeLessThan(size.organizations);
        expect(answer.positions).toHaveLength(answer.rows.length);
        expect(byteLength(answer)).toBeLessThanOrEqual(Limits.MAX_PAGE_BYTES);
        expect(answer.state.truncated).toBe(true);
        const pages = yield* walk(adapter, organizations, 500);
        expect(ids(pages)).toHaveLength(size.organizations);
        expect(new Set(ids(pages)).size).toBe(size.organizations);
      }),
    );

    it.effect('a query over a missing table fails with SourceError, not a defect', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const mount = { ...crmMount, types: crmMount.types.map((type) => ({ ...type, table: 'absent' })) };
        const error = yield* Effect.flip(adapter.query(request(organizations, { mount })));
        expect(error).toMatchObject({ _tag: 'SourceError', mount: 'crm' });
      }),
    );

    it.effect('a row that is not a valid object fails with SourceError, not a defect', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const mount = {
          ...crmMount,
          types: crmMount.types.map((type) => ({ ...type, id: { kind: 'column' as const, columns: type.id.columns } })),
        };
        const error = yield* Effect.flip(adapter.query(request(organizations, { mount })));
        expect(error).toMatchObject({ _tag: 'SourceError', mount: 'crm' });
      }),
    );

    it.effect('an unsupported query fails with UnsupportedQueryError', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const query = Query.select(Filter.and(Filter.type(Person.Person), Filter.text('lead', { type: 'vector' })));
        const error = yield* Effect.flip(adapter.query(request(query)));
        expect(error._tag).toBe('UnsupportedQueryError');
      }),
    );

    it.effect('mutate is not supported', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const error = yield* Effect.flip(adapter.mutate(crmMount, []));
        expect(error._tag).toBe('NotSupportedError');
      }),
    );

    it.effect('a key above 2^53 keeps its value', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size, [
          "INSERT INTO contacts (contact_id, given) VALUES (9007199254740993, 'Large')",
        ]);
        const answer = yield* adapter.query(request(Query.select(Filter.type(Person.Person, { fullName: 'Large' }))));
        expect(answer.rows.map((row) => Row.keyOf(answer.mapping, row))).toEqual([[9007199254740993n]]);
        const [object] = answer.objects;
        const byId = yield* adapter.query(request(Query.select(Filter.id(object.id))));
        expect(ids([byId])).toEqual([object.id]);
      }),
    );

    it.effect('limits are positive integers', () =>
      Effect.gen(function* () {
        const adapter = yield* makeAdapter(size);
        const limits = Object.values(adapter.limits());
        expect(limits).toHaveLength(3);
        expect(limits.filter((limit) => !(Number.isInteger(limit) && limit > 0))).toEqual([]);
      }),
    );
  });
};
