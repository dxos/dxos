//
// Copyright 2026 DXOS.org
//

import { expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';

import { Filter, Query } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';
import { Person } from '@dxos/types';

import * as Federator from '../Federator.ts';
import type * as Mount from '../Mount.ts';
import * as MountIdStore from '../MountIdStore.ts';
import { adapterContract } from '../testing/contract.ts';
import { Order, crmMount, makeSources, salesMount } from '../testing/index.ts';
import * as SqliteAdapter from './SqliteAdapter.ts';

adapterContract('sqlite memory', (size, setup = []) =>
  Effect.gen(function* () {
    const { crm } = yield* makeSources(size);
    for (const statement of setup) {
      yield* crm.unsafe(statement);
    }
    return SqliteAdapter.make(crm);
  }),
);

it.effect('introspect lists generated columns, and tables whose name only resembles a reserved one', () =>
  Effect.gen(function* () {
    const { crm } = yield* makeSources({ organizations: 1, contacts: 1, orders: 1, products: 1 });
    yield* crm.unsafe(`CREATE TABLE sqliteXrows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doubled INTEGER GENERATED ALWAYS AS (id * 2),
      tripled INTEGER GENERATED ALWAYS AS (id * 3) STORED
    )`);
    const { tables } = yield* SqliteAdapter.make(crm).introspect();
    expect(tables.find(({ name }) => name === 'sqliteXrows')?.columns.map(({ name }) => name)).toEqual([
      'id',
      'doubled',
      'tripled',
    ]);
    // `AUTOINCREMENT` makes `sqlite_sequence`.
    expect(tables.filter(({ name }) => name.startsWith('sqlite_'))).toEqual([]);
  }),
);

it.effect('a row whose key no address can spell is left out of every page, and the answer says that it is cut', () =>
  Effect.gen(function* () {
    const { sales } = yield* makeSources({ organizations: 1, contacts: 6, orders: 9, products: 1 });
    // Two at the start, one in the middle and one at the end.
    for (const index of [1, 2, 5, 9]) {
      yield* sales.unsafe('UPDATE orders SET order_no = ? WHERE order_no = ?', [
        `SO-00000${index}~`,
        `SO-00000${index}`,
      ]);
    }
    const adapter = SqliteAdapter.make(withHalfPairs(sales));
    const whole = yield* adapter.query({
      mount: salesMount,
      query: orders.ast,
      limit: 100,
      resolveId: () => undefined,
    });
    const keys = ['SO-000003', 'SO-000004', 'SO-000006', 'SO-000007', 'SO-000008'];
    expect(whole.rows.map((row) => row.__key0)).toEqual(keys);
    expect(whole.positions).toEqual(keys.map((key) => [key]));
    expect(whole.objects.map((object) => object['@meta'])).toEqual(
      keys.map((key) => ({ keys: [{ source: 'sales', id: `orders/${key}` }] })),
    );
    expect(whole.state).toMatchObject({ state: 'ok', truncated: true });

    const federator = Federator.make({
      mounts: [salesMount],
      adapters: { sales: adapter },
      ids: yield* MountIdStore.make(sales),
    });
    for (const limit of [1, 2, 3, 100]) {
      const pages = yield* walk(federator, orders, limit);
      expect(pages.every(({ rows }) => rows.length <= limit)).toBe(true);
      expect(pages.flatMap(({ rows }) => rows.map(({ id }) => id))).toEqual(whole.objects.map(({ id }) => id));
      expect(pages.some(({ sources }) => sources[0].truncated)).toBe(true);
    }
  }),
);

it.effect('with a space a row whose ref no address can spell is left out', () =>
  Effect.gen(function* () {
    const { crm } = yield* makeSources({ organizations: 1, contacts: 3, orders: 1, products: 1 });
    yield* crm.unsafe("UPDATE contacts SET dept = CASE contact_id WHEN 2 THEN 'a~' ELSE 'a' END");
    const [, contacts] = crmMount.types;
    const linked: Mount.TypeMapping = {
      ...contacts,
      fields: [{ kind: 'ref', field: 'order', columns: ['dept'], target: salesMount.types[0].typename }],
    };
    const mount: Mount.Mount = { ...crmMount, types: [linked] };
    const ask = (spaceId?: SpaceId) =>
      SqliteAdapter.make(withHalfPairs(crm)).query({
        mount,
        mounts: [mount, salesMount],
        spaceId,
        query: Query.select(Filter.type(Person.Person)).ast,
        limit: 10,
        resolveId: () => undefined,
      });
    const placed = yield* ask(SpaceId.random());
    expect(placed.rows.map((row) => row.__key0)).toEqual(['1', '3']);
    expect(placed.positions).toEqual([['1'], ['3']]);
    expect(placed.state.truncated).toBe(true);
    // A ref by id has a spelling for any key.
    const local = yield* ask();
    expect(local.objects).toHaveLength(3);
    expect(local.state.truncated).toBe(false);
  }),
);

const orders = Query.select(Filter.type(Order));

/** `sql` with each `~` it returns read as half of a surrogate pair, as `@effect/wa-sqlite` reads the bytes `ED A0 80`. */
const withHalfPairs = (sql: SqlClient.SqlClient): SqlClient.SqlClient =>
  new Proxy(sql, {
    get: (target, property, receiver) =>
      property === 'unsafe'
        ? (statement: string, params?: readonly unknown[]) =>
            Effect.map(target.unsafe<Record<string, unknown>>(statement, params), (rows) =>
              rows.map((row) =>
                Object.fromEntries(
                  Object.entries(row).map(([name, value]) => [
                    name,
                    typeof value === 'string' ? value.replace('~', '\ud800') : value,
                  ]),
                ),
              ),
            )
        : Reflect.get(target, property, receiver),
  });

/** Reads page after page by cursor; the page count is bounded so that a cursor that does not advance fails. */
const walk = (federator: Federator.Federator, query: Query.Any, limit: number) =>
  Effect.gen(function* () {
    const pages: Federator.QueryAnswer[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      const answer: Federator.QueryAnswer = yield* federator.query({ query: query.ast, cursor, limit });
      pages.push(answer);
      cursor = answer.next;
      if (cursor === undefined) {
        return pages;
      }
    }
    return yield* Effect.die(new Error('The walk did not end'));
  });
