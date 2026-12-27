//
// Copyright 2026 DXOS.org
//

import { expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { adapterContract } from '../testing/contract.ts';
import { makeSources } from '../testing/index.ts';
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
