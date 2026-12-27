//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Migrator from 'effect/sql/Migrator';
import * as SqlClient from 'effect/sql/SqlClient';
import { readdirSync } from 'node:fs';
import { test } from 'vitest';

import { EntityId } from '@dxos/keys';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import * as SqlMigrations from '@dxos/sql-sqlite/SqlMigrations';

import init from './migrations/0001_init.sql?raw';
import { MIGRATIONS, MIGRATIONS_TABLE } from './migrations/index.ts';
import * as MountIdStore from './MountIdStore.ts';
import * as RowId from './RowId.ts';
import { crmMount, salesMount } from './testing/mounts.ts';

const TestLayer = Layer.fresh(layerMemory);

const makeStore = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* MountIdStore.make(sql);
});

const migrate = Migrator.make({})({ loader: Migrator.fromRecord(MIGRATIONS), table: MIGRATIONS_TABLE });

const orderEntry = (index: number): MountIdStore.Entry => ({
  id: EntityId.deterministic('order', index),
  mount: 'sales',
  table: 'orders',
  key: [`SO-${index}`],
});

describe('MountIdStore', () => {
  it.effect('looks up what was recorded', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      const entries: MountIdStore.Entry[] = [orderEntry(1), { ...orderEntry(2), key: ['SO-2', 'line, "one"'] }];
      yield* store.record(entries);

      const found = yield* store.lookup(entries.map((entry) => entry.id));
      expect(found).toEqual(new Map(entries.map((entry) => [entry.id, entry])));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('keeps the first record of an id', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      const first = orderEntry(1);
      yield* store.record([first, { ...first, key: ['other'] }]);
      yield* store.record([{ ...first, mount: 'crm' }]);

      expect(yield* store.lookup([first.id])).toEqual(new Map([[first.id, first]]));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('leaves an unknown id out of the answer', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      yield* store.record([orderEntry(1)]);

      const found = yield* store.lookup([orderEntry(1).id, orderEntry(2).id]);
      expect([...found.keys()]).toEqual([orderEntry(1).id]);
      expect(yield* store.lookup([])).toEqual(new Map());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('records and reads back more than one batch', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      const entries = Array.from({ length: 1_200 }, (_, index) => orderEntry(index + 1));
      yield* store.record(entries);

      const found = yield* store.lookup(entries.map((entry) => entry.id));
      expect(found).toEqual(new Map(entries.map((entry) => [entry.id, entry])));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('round-trips integer keys as decimal text', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      const entry: MountIdStore.Entry = { ...orderEntry(1), key: [9007199254740993n, -1n] };
      yield* store.record([entry]);

      const found = yield* store.lookup([entry.id]);
      expect(found.get(entry.id)?.key).toEqual(['9007199254740993', '-1']);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('resolves integer ids by arithmetic and the rest from the table', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      const [, people] = crmMount.types;
      const [orders, products] = salesMount.types;
      const personId = yield* RowId.encode(crmMount, people, [-1n]);
      const orderId = yield* RowId.encode(salesMount, orders, ['SO-1']);
      const productId = EntityId.deterministic('product', 1);
      yield* store.record([
        { id: orderId, mount: 'sales', table: 'orders', key: ['SO-1'] },
        { id: productId, mount: 'sales', table: 'products', key: [productId] },
      ]);

      const resolved = yield* store.resolve([crmMount, salesMount], [personId, orderId, productId, orderEntry(9).id]);
      expect(resolved).toEqual(
        new Map<string, RowId.Decoded>([
          [personId, { mount: crmMount, mapping: people, key: [-1n] }],
          [orderId, { mount: salesMount, mapping: orders, key: ['SO-1'] }],
          [productId, { mount: salesMount, mapping: products, key: [productId] }],
        ]),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('resolves integer ids without reading the table', ({ expect }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeStore;
      const [organizations] = crmMount.types;
      const id = yield* RowId.encode(crmMount, organizations, [7n]);
      yield* sql`DROP TABLE "mountIds"`;

      const resolved = yield* store.resolve([crmMount], [id]);
      expect(resolved.get(id)?.key).toEqual([7n]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a recorded column id wins over the integer key it decodes to', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      const [, people] = crmMount.types;
      const [, products] = salesMount.types;
      const id = yield* RowId.encode(crmMount, people, [7n]);
      const mounts = [crmMount, salesMount];
      expect((yield* store.resolve(mounts, [id])).get(id)?.mapping).toBe(people);

      yield* store.record([{ id, mount: 'sales', table: 'products', key: [id] }]);
      expect((yield* store.resolve(mounts, [id])).get(id)).toEqual({ mount: salesMount, mapping: products, key: [id] });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('leaves out an entry whose mount is gone', ({ expect }) =>
    Effect.gen(function* () {
      const store = yield* makeStore;
      yield* store.record([orderEntry(1)]);

      expect(yield* store.resolve([crmMount], [orderEntry(1).id])).toEqual(new Map());
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe('MountIdStore migrations', () => {
  test('every CREATE in the initial migration is idempotent', ({ expect }) => {
    const bare = SqlMigrations.splitStatements(init)
      .filter((statement) => /^CREATE\s/i.test(statement))
      .filter((statement) => !/^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s/i.test(statement));

    expect(bare).toEqual([]);
  });

  test('the manifest lists every migration file', ({ expect }) => {
    const onDisk = readdirSync(new URL('./migrations', import.meta.url))
      .filter((entry) => entry.endsWith('.sql'))
      .map((entry) => entry.replace('.sql', ''));

    expect(onDisk.filter((file) => !(file in MIGRATIONS))).toEqual([]);
  });

  it.effect('keeps the rows of a table that has no migration history', ({ expect }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* SqlMigrations.apply(init);
      yield* sql`INSERT INTO "mountIds" ("id", "mount", "tableName", "key") VALUES ('id', 'sales', 'orders', '["1"]')`;

      expect(yield* migrate).toHaveLength(Object.keys(MIGRATIONS).length);
      expect(yield* sql`SELECT "id" FROM "mountIds"`).toEqual([{ id: 'id' }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('does nothing on a second run', ({ expect }) =>
    Effect.gen(function* () {
      yield* migrate;

      expect(yield* migrate).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
