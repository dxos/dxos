//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import type * as Scope from 'effect/Scope';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { type SourceAdapter, SqliteAdapter } from '@dxos/echo-orm';
import { type FixtureSize, crmMount, makeSources, salesMount } from '@dxos/echo-orm/testing';
import { layerMemory } from '@dxos/sql-sqlite/Platform';

export const mounts = [crmMount, salesMount];

export type Sources = {
  /** The foreign databases, by `Mount.source`. */
  sources: { crm: SqlClient.SqlClient; sales: SqlClient.SqlClient };
  /** The same databases as the federator reads them. */
  adapters: Record<string, SourceAdapter.SourceAdapter>;
  /** Our own database, for the id store. */
  ids: SqlClient.SqlClient;
  elapsedMs: number;
};

/** An empty database of our own, closed with the scope. */
export const openIds: Effect.Effect<SqlClient.SqlClient, SqlError.SqlError, Scope.Scope> =
  // `fresh` keeps this from being the memoized client of a foreign database.
  Layer.build(Layer.fresh(layerMemory)).pipe(
    Effect.map((context) => Context.get(context, SqlClient.SqlClient)),
    Effect.catchTag('ConfigError', Effect.die),
  );

/** Two filled foreign databases and an empty one of our own, closed with the scope. */
export const openSources = (size: FixtureSize): Effect.Effect<Sources, SqlError.SqlError, Scope.Scope> =>
  Effect.gen(function* () {
    const start = performance.now();
    const sources = yield* makeSources(size);
    const adapters = { crm: SqliteAdapter.make(sources.crm), sales: SqliteAdapter.make(sources.sales) };
    const ids = yield* openIds;
    return { sources, adapters, ids, elapsedMs: performance.now() - start };
  });

export type TableCount = { typename: string; table: string; rows: number };

/** Counts the rows of every mapped table in its own database, since the federator has no count. */
export const countRows = ({ sources }: Pick<Sources, 'sources'>): Effect.Effect<TableCount[], SqlError.SqlError> =>
  Effect.forEach(
    [
      { sql: sources.crm, types: crmMount.types },
      { sql: sources.sales, types: salesMount.types },
    ].flatMap(({ sql, types }) => types.map(({ typename, table }) => ({ sql, typename, table }))),
    ({ sql, typename, table }) =>
      sql<{ total: number }>`SELECT COUNT(*) AS total FROM ${sql(table)}`.pipe(
        Effect.map(([count]) => ({ typename, table, rows: Number(count?.total ?? 0) })),
      ),
  );
