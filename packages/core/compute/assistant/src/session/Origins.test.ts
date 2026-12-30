//
// Copyright 2026 DXOS.org
//

import { describe, expect, it, test } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as SqlClient from 'effect/sql/SqlClient';
import { readdirSync, readFileSync } from 'node:fs';

import * as SqlService from '@dxos/compute/SqlService';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import * as SqlMigrations from '@dxos/sql-sqlite/SqlMigrations';
import { Message } from '@dxos/types';

import { MIGRATIONS, MIGRATIONS_TABLE } from '../migrations/origins/index.ts';
import * as Origins from './Origins.ts';

const MIGRATIONS_DIR = new URL('../migrations/origins/', import.meta.url);

/** The statements of each migration on disk, by its file's name. */
const FILES = Object.fromEntries(
  readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => [
      name.replace(/\.sql$/, ''),
      SqlMigrations.splitStatements(readFileSync(new URL(name, MIGRATIONS_DIR), 'utf8')),
    ]),
);
const STATEMENTS = Object.values(FILES).flat();

const Echo = TestDatabaseLayer({ types: [Feed.Feed, Message.Message, Trajectory.Event] });
const WithStore = Layer.merge(Echo, Layer.provideMerge(SqlService.layerGuarded, layerMemory));

const [one, two, three] = ['one', 'two', 'three'].map((id) => Trajectory.ThreadId.make(id));

const makeFeed = Effect.map(Database.Service, ({ db }) => ({ db, feed: db.add(Feed.make()) }));

describe('Origins', () => {
  it.effect('tells what comes from here from the rest, after a restart too', () =>
    Effect.gen(function* () {
      const { db, feed } = yield* makeFeed;
      const other = db.add(Feed.make());
      yield* Origins.record(feed, [one]);
      yield* Origins.record(other, [two]);
      Origins.forget(db);

      const { here, elsewhere } = yield* Origins.locate(feed, [one, two, three]);
      expect([...here]).toEqual([one]);
      expect([...elsewhere]).toEqual([two, three]);
    }).pipe(Effect.provide(WithStore)),
  );

  it.effect('drops only what is over of the feed it prunes', () =>
    Effect.gen(function* () {
      const { db, feed } = yield* makeFeed;
      const other = db.add(Feed.make());
      yield* Origins.record(feed, [one]);
      yield* Origins.record(feed, [two]);
      yield* Origins.record(other, [three]);
      yield* Origins.prune(feed, (id) => id !== one);
      expect([...(yield* Origins.locate(feed, [one, two])).here]).toEqual([one]);
      Origins.forget(db);
      expect([...(yield* Origins.locate(feed, [one, two])).here]).toEqual([one]);
      expect([...(yield* Origins.locate(other, [three])).here]).toEqual([three]);

      yield* Origins.prune(feed, () => true);
      expect([...(yield* Origins.locate(feed, [one])).here]).toEqual([]);
      expect([...(yield* Origins.locate(other, [three])).here]).toEqual([three]);
    }).pipe(Effect.provide(WithStore)),
  );

  it.effect('drops nothing of another feed on a host that keeps no record', () =>
    Effect.gen(function* () {
      const { db, feed } = yield* makeFeed;
      const other = db.add(Feed.make());
      yield* Origins.record(feed, [one]);
      yield* Origins.record(other, [two]);
      yield* Origins.prune(feed, () => true);
      expect([...(yield* Origins.locate(feed, [one])).here]).toEqual([]);
      expect([...(yield* Origins.locate(other, [two])).here]).toEqual([two]);
    }).pipe(Effect.provide(Echo)),
  );

  for (const [title, layer] of [
    ['on a host that keeps no record', Echo],
    ['while the record cannot be read', Layer.merge(Echo, SqlService.notAvailable)],
  ] as const) {
    it.effect(`tells a thread this process did not begin as unknown ${title}`, () =>
      Effect.gen(function* () {
        const { feed } = yield* makeFeed;
        yield* Origins.record(feed, [one]);
        const { here, elsewhere, unread } = yield* Origins.locate(feed, [one, two]);
        expect([...here]).toEqual([one]);
        expect([...elsewhere]).toEqual([]);
        expect([...unread]).toEqual(layer === Echo ? [] : [two]);
      }).pipe(Effect.provide(layer)),
    );
  }

  test('lists every migration on disk, each safe over tables that exist', () => {
    expect(Object.keys(FILES).sort()).toEqual(Object.keys(MIGRATIONS).sort());
    for (const statement of STATEMENTS) {
      expect(statement).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS/);
    }
  });

  it.effect('migrates a table from before migrations were tracked, once, and changes neither it nor its rows', () =>
    Effect.gen(function* () {
      const { feed } = yield* makeFeed;
      yield* inStore(
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          for (const statement of STATEMENTS) {
            yield* sql.unsafe(statement);
          }
          yield* sql`INSERT INTO own_event (trajectory, id) VALUES ('before', 'kept')`;
        }),
      );
      const before = yield* schema;
      yield* Origins.record(feed, [one]);
      yield* Origins.record(feed, [two]);

      const [rows, applied] = yield* inStore(
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          return [
            yield* sql<{ id: string }>`SELECT id FROM own_event WHERE trajectory = 'before'`,
            yield* sql`SELECT * FROM ${sql(MIGRATIONS_TABLE)}`,
          ] as const;
        }),
      );
      expect(before.columns.length).toBeGreaterThan(0);
      expect(yield* schema).toEqual(before);
      expect(rows).toEqual([{ id: 'kept' }]);
      expect(applied).toHaveLength(Object.keys(MIGRATIONS).length);
    }).pipe(Effect.provide(WithStore)),
  );
});

const inStore = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  effect.pipe(Effect.provide(SqlService.database({ name: 'origins' })), Effect.orDie);

/** The columns and indexes of the table, read past the service, which lets no database read the catalogue. */
const schema = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return {
    columns: yield* sql`PRAGMA table_info(own_event)`,
    indexes: yield* sql`PRAGMA index_list(own_event)`,
  };
}).pipe(Effect.orDie);
