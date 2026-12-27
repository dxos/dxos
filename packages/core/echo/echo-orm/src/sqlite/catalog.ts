//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import type * as Mount from '../Mount.ts';

/** The tables and columns a SQLite database holds. */
export const readCatalog = (sql: SqlClient.SqlClient): Effect.Effect<Mount.Catalog, SqlError.SqlError> =>
  Effect.gen(function* () {
    const names = yield* sql<{ name: string }>`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name
    `;
    const tables = yield* Effect.forEach(names, ({ name }) =>
      // A pragma takes no bound parameters.
      sql.unsafe<{ name: string; type: string; pk: number }>(`PRAGMA table_info("${name.replaceAll('"', '""')}")`).pipe(
        Effect.map((columns) => ({
          name,
          columns: columns.map((column) => ({ name: column.name, type: column.type, primaryKey: column.pk > 0 })),
        })),
      ),
    );
    return { tables };
  });
