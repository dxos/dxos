//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Array from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Migrator from 'effect/sql/Migrator';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import * as SqlService from '@dxos/compute/SqlService';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { Database, type Feed } from '@dxos/echo';
import { log } from '@dxos/log';

import { MIGRATIONS, MIGRATIONS_TABLE } from '../migrations/origins/index.ts';
import * as TrajectoryCache from './TrajectoryCache.ts';

/** Namespace owning the record's tables. */
const DATABASE = 'origins';

/**
 * What this process recorded, per database and trajectory: it needs no lookup, and is all a host without `SqlService`
 * knows.
 */
const recorded = new WeakMap<object, Map<string, Set<string>>>();

/** Stores already migrated: a migration takes a transaction, which every other user of the database waits for. */
const stores = new WeakSet<SqlService.Service>();

/** Where prompts and threads come from; one in none of the sets is unknown, as this host keeps no record. */
export type Origins = {
  readonly here: ReadonlySet<string>;
  readonly elsewhere: ReadonlySet<string>;
  /** Those the record could not be read for: they may be another device's, until a later read tells. */
  readonly unread: ReadonlySet<string>;
};

/** Whether `id` is another device's as far as `origins` tells, and so not for this one to end, withdraw or run again. */
export const mayBeElsewhere = ({ elsewhere, unread }: Origins, id: string): boolean =>
  elsewhere.has(id) || unread.has(id);

/**
 * Records that the prompts and threads `ids` come from this device. The feed does not say who runs a thread, and several
 * devices may work on one conversation, so only its own record tells a device what it may end or withdraw.
 */
export const record = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  ids: Array.NonEmptyReadonlyArray<Trajectory.EventId | Trajectory.ThreadId>,
): Effect.fn.Return<void, never, Database.Service> {
  const { db } = yield* Database.Service;
  const trajectory = TrajectoryCache.trajectoryId(feed);
  const feeds = recorded.get(db) ?? new Map<string, Set<string>>();
  recorded.set(db, feeds);
  const own = feeds.get(trajectory) ?? new Set<string>();
  feeds.set(trajectory, own);
  ids.forEach((id) => own.add(id));
  yield* withStore(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`INSERT OR IGNORE INTO own_event ${sql.insert(Array.map(ids, (id) => ({ trajectory, id })))}`;
    }),
  );
});

/** Tells the prompts and threads `ids` that come from this device from those of another one. */
export const locate = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  ids: readonly (Trajectory.EventId | Trajectory.ThreadId)[],
): Effect.fn.Return<Origins, never, Database.Service> {
  const { db } = yield* Database.Service;
  const trajectory = TrajectoryCache.trajectoryId(feed);
  const own = recorded.get(db)?.get(trajectory);
  const known = ids.filter((id) => own?.has(id));
  const others = ids.filter((id) => !own?.has(id));
  const stored: Stored<ReadonlySet<string>> =
    others.length === 0
      ? { _tag: 'none' }
      : yield* withStore(
          Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            const rows = yield* sql<{ readonly id: string }>`
              SELECT id FROM own_event
              WHERE trajectory = ${trajectory} AND ${sql.in('id', others)}
            `;
            return new Set(rows.map(({ id }) => id));
          }),
        );
  switch (stored._tag) {
    case 'none':
      return { here: new Set(known), elsewhere: new Set(), unread: new Set() };
    case 'failed':
      return { here: new Set(known), elsewhere: new Set(), unread: new Set(others) };
    case 'done': {
      const found = stored.value;
      return {
        here: new Set([...known, ...found]),
        elsewhere: new Set(others.filter((id) => !found.has(id))),
        unread: new Set(),
      };
    }
  }
});

/** Drops the record of the prompts and threads of `feed` that are `over`, as nobody asks about them again. */
export const prune = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  over: (id: string) => boolean,
): Effect.fn.Return<void, never, Database.Service> {
  const { db } = yield* Database.Service;
  const trajectory = TrajectoryCache.trajectoryId(feed);
  const feeds = recorded.get(db);
  const own = feeds?.get(trajectory);
  own?.forEach((id) => over(id) && own.delete(id));
  if (own?.size === 0) {
    feeds?.delete(trajectory);
  }
  yield* withStore(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* sql<{ readonly id: string }>`SELECT id FROM own_event WHERE trajectory = ${trajectory}`;
      const ids = rows.map(({ id }) => id).filter(over);
      if (ids.length > 0) {
        yield* sql`DELETE FROM own_event WHERE trajectory = ${trajectory} AND ${sql.in('id', ids)}`;
      }
    }),
  );
});

/** Drops what this process knows for `db`, as a restart would; the stored record stays. */
export const forget = (db: object): void => {
  recorded.delete(db);
};

/** What the store answered: `none` where the host has no store, `failed` where it has one that did not answer. */
type Stored<A> = { readonly _tag: 'done'; readonly value: A } | { readonly _tag: 'none' } | { readonly _tag: 'failed' };

/** Runs `effect` over the store. */
const withStore = <A>(effect: Effect.Effect<A, SqlError.SqlError, SqlClient.SqlClient>): Effect.Effect<Stored<A>> =>
  Effect.gen(function* () {
    const service = yield* Effect.serviceOption(SqlService.SqlService);
    if (Option.isNone(service)) {
      return { _tag: 'none' as const };
    }
    const migrated = stores.has(service.value)
      ? Effect.void
      : Effect.tap(migrate, () => Effect.sync(() => stores.add(service.value)));
    return yield* Effect.andThen(migrated, effect).pipe(
      Effect.map((value) => ({ _tag: 'done' as const, value })),
      Effect.provide(SqlService.database({ name: DATABASE })),
      Effect.provideService(SqlService.SqlService, service.value),
      // A conversation goes on without its record; its readers then end less, never more.
      Effect.catchTag('SqlError', (error) =>
        Effect.sync(() => {
          log.warn('record of own prompts and threads unavailable', { error });
          return { _tag: 'failed' as const };
        }),
      ),
    );
  });

const migrate: Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> = Migrator.make({})({
  loader: Migrator.fromRecord(MIGRATIONS),
  table: MIGRATIONS_TABLE,
}).pipe(
  // A malformed bundled manifest is a defect, not something a caller can recover from.
  Effect.catchTag('MigrationError', (error) => Effect.die(error)),
  Effect.asVoid,
);
