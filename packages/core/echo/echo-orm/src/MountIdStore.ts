//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Migrator from 'effect/sql/Migrator';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { MIGRATIONS, MIGRATIONS_TABLE } from './migrations/index.ts';
import type * as Mount from './Mount.ts';
import * as RowId from './RowId.ts';

/** The row a recorded id names. */
export type Entry = { id: string; mount: string; table: string; key: RowId.RowKey };

/** Remembers which row a `hash` or `column` id belongs to. */
export interface MountIdStore {
  /** Keeps the first record of an id. */
  record(entries: readonly Entry[]): Effect.Effect<void, SqlError.SqlError>;
  /** A key reads back as strings, whatever it was recorded from. */
  lookup(ids: readonly string[]): Effect.Effect<ReadonlyMap<string, Entry>, SqlError.SqlError>;
  /** The rows of `mounts` that `ids` name; an id that names none is absent. */
  resolve(
    mounts: readonly Mount.Mount[],
    ids: readonly string[],
  ): Effect.Effect<ReadonlyMap<string, RowId.Decoded>, SqlError.SqlError>;
}

const BATCH_SIZE = 500;

type StoredRow = { id: string; mount: string; tableName: string; key: string };

const decodeKey = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(Schema.String)));

/** A store in the database of `sql`, creating its table if absent. */
export const make = (sql: SqlClient.SqlClient): Effect.Effect<MountIdStore, SqlError.SqlError> =>
  Effect.gen(function* () {
    yield* Migrator.make({})({ loader: Migrator.fromRecord(MIGRATIONS), table: MIGRATIONS_TABLE }).pipe(
      Effect.catchTag('MigrationError', (error) => Effect.die(error)),
      Effect.provideService(SqlClient.SqlClient, sql),
    );

    // One JSON parameter per statement, since a Durable Object binds at most 100.
    const insert = (entries: readonly Entry[]) =>
      sql`INSERT OR IGNORE INTO "mountIds" ("id", "mount", "tableName", "key")
        SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]')
        FROM json_each(${JSON.stringify(
          entries.map(({ id, mount, table, key }) => [id, mount, table, JSON.stringify(key.map(String))]),
        )})`;

    const record: MountIdStore['record'] = (entries) =>
      sql.withTransaction(
        Effect.gen(function* () {
          for (let offset = 0; offset < entries.length; offset += BATCH_SIZE) {
            yield* insert(entries.slice(offset, offset + BATCH_SIZE));
          }
        }),
      );

    const lookup: MountIdStore['lookup'] = Effect.fnUntraced(function* (ids) {
      const found = new Map<string, Entry>();
      if (ids.length === 0) {
        return found;
      }

      const records = yield* sql<StoredRow>`SELECT "id", "mount", "tableName", "key" FROM "mountIds"
        WHERE "id" IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;
      for (const { id, mount, tableName, key } of records) {
        // Only `record` writes the column, so a key that does not decode is a defect.
        found.set(id, { id, mount, table: tableName, key: yield* decodeKey(key).pipe(Effect.orDie) });
      }
      return found;
    });

    const resolve: MountIdStore['resolve'] = Effect.fnUntraced(function* (mounts, ids) {
      const resolved = new Map<string, RowId.Decoded>();
      const lookups: string[] = [];
      // A column can hold an id of the form an integer key gives, and then the record says whose it is.
      const ambiguous = mounts.some(({ types }) => types.some((type) => type.id.kind === 'column'));
      for (const id of ids) {
        const decoded = RowId.decodeInteger(mounts, id);
        if (decoded) {
          resolved.set(id, decoded);
        }
        if (!decoded || ambiguous) {
          lookups.push(id);
        }
      }

      for (const [id, entry] of yield* lookup(lookups)) {
        const mount = mounts.find((candidate) => candidate.name === entry.mount);
        const mapping = mount?.types.find((type) => type.table === entry.table);
        if (mount && mapping) {
          resolved.set(id, { mount, mapping, key: entry.key });
        }
      }
      return resolved;
    });

    return { record, lookup, resolve };
  });
