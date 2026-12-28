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

/** What this process recorded, per database: it needs no lookup, and is all a host without `SqlService` knows. */
const recorded = new WeakMap<object, Set<string>>();

/** Stores already migrated: a migration takes a transaction, which every other user of the database waits for. */
const stores = new WeakSet<SqlService.Service>();

/** Where prompts and threads come from; one in neither set is unknown, as this device keeps no record of its own. */
export type Origins = {
  readonly here: ReadonlySet<string>;
  readonly elsewhere: ReadonlySet<string>;
};

/**
 * Records that the prompts and threads `ids` come from this device. The feed does not say who runs a thread, and several
 * devices may work on one conversation, so only its own record tells a device what it may end or withdraw.
 */
export const record = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  ids: Array.NonEmptyReadonlyArray<Trajectory.EventId | Trajectory.ThreadId>,
): Effect.fn.Return<void, never, Database.Service> {
  const { db } = yield* Database.Service;
  const own = recorded.get(db) ?? new Set<string>();
  recorded.set(db, own);
  ids.forEach((id) => own.add(id));
  yield* withStore(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const trajectory = TrajectoryCache.trajectoryId(feed);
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
  const own = recorded.get(db);
  const known = ids.filter((id) => own?.has(id));
  const others = ids.filter((id) => !own?.has(id));
  const stored =
    others.length === 0
      ? Option.none()
      : yield* withStore(
          Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            const rows = yield* sql<{ readonly id: string }>`
              SELECT id FROM own_event
              WHERE trajectory = ${TrajectoryCache.trajectoryId(feed)} AND ${sql.in('id', others)}
            `;
            return new Set(rows.map(({ id }) => id));
          }),
        );
  return Option.match(stored, {
    onNone: () => ({ here: new Set(known), elsewhere: new Set() }),
    onSome: (found) => ({
      here: new Set([...known, ...found]),
      elsewhere: new Set(others.filter((id) => !found.has(id))),
    }),
  });
});

/** Drops the record of the prompts and threads of `feed` that are `over`, as nobody asks about them again. */
export const prune = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  over: (id: string) => boolean,
): Effect.fn.Return<void, never, Database.Service> {
  const { db } = yield* Database.Service;
  const own = recorded.get(db);
  own?.forEach((id) => over(id) && own.delete(id));
  yield* withStore(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const trajectory = TrajectoryCache.trajectoryId(feed);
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

/** Runs `effect` over the store; none without a store, or when it fails. */
const withStore = <A>(
  effect: Effect.Effect<A, SqlError.SqlError, SqlClient.SqlClient>,
): Effect.Effect<Option.Option<A>> =>
  Effect.gen(function* () {
    const service = yield* Effect.serviceOption(SqlService.SqlService);
    if (Option.isNone(service)) {
      return Option.none();
    }
    const migrated = stores.has(service.value)
      ? Effect.void
      : Effect.tap(migrate, () => Effect.sync(() => stores.add(service.value)));
    return yield* Effect.andThen(migrated, effect).pipe(
      Effect.map(Option.some),
      Effect.provide(SqlService.database({ name: DATABASE })),
      Effect.provideService(SqlService.SqlService, service.value),
      // Without its record a device ends less, never more, so a conversation goes on.
      Effect.catchTag('SqlError', (error) =>
        Effect.sync(() => {
          log.warn('record of own prompts and threads unavailable', { error });
          return Option.none();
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
