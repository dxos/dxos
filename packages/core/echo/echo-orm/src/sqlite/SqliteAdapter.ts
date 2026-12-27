//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';

import * as Limits from '../Limits.ts';
import * as Row from '../Row.ts';
import * as SourceAdapter from '../SourceAdapter.ts';
import { readCatalog } from './catalog.ts';
import { compile, positionOf } from './compile.ts';

const LIMITS = { maxParams: 32_766, maxStatementBytes: 1_000_000, maxRowBytes: 1_000_000 };

/** An adapter over a SQLite database reached through `sql`. */
export const make = (sql: SqlClient.SqlClient): SourceAdapter.SourceAdapter => ({
  introspect: () =>
    readCatalog(sql).pipe(
      Effect.mapError((cause) => new SourceAdapter.SourceError({ mount: '', message: cause.message, cause })),
    ),
  query: (request) => query(sql, request),
  mutate: () =>
    Effect.fail(new SourceAdapter.NotSupportedError({ message: 'Mutations are not supported in this phase' })),
  limits: () => ({ ...LIMITS }),
});

const query = (sql: SqlClient.SqlClient, request: SourceAdapter.SourceQuery) =>
  Effect.gen(function* () {
    const { mount, mounts = [] } = request;
    const compiled = yield* Effect.fromResult(compile(request));
    const toSourceError = (message: string, cause: unknown) =>
      new SourceAdapter.SourceError({ mount: mount.name, message, cause });

    const start = performance.now();
    const result = yield* sql
      .unsafe<Row.SqlRow>(compiled.statement.sql, compiled.statement.params)
      .pipe(Effect.mapError((cause) => toSourceError(cause.message, cause)));
    const sqlMs = performance.now() - start;

    const encoder = new TextEncoder();
    const objects: Row.EchoJson[] = [];
    let bytes = 0;
    for (const row of result.slice(0, Limits.MAX_PAGE_ROWS)) {
      // `Row` dies on a value the mapping cannot read, which is a fault of the source's data.
      const object = yield* Row.toEchoJson(mount, compiled.mapping, row, { mounts }).pipe(
        Effect.catchDefect((cause) =>
          Effect.fail(toSourceError(cause instanceof Error ? cause.message : String(cause), cause)),
        ),
      );
      bytes += encoder.encode(JSON.stringify(object)).length;
      // The first row always goes out, so that a walk by position advances.
      if (bytes > Limits.MAX_PAGE_BYTES && objects.length > 0) {
        break;
      }
      objects.push(object);
    }

    const rows = result.slice(0, objects.length);
    return {
      mapping: compiled.mapping,
      rows,
      objects,
      positions: rows.map((row) => positionOf(compiled, row)),
      order: compiled.order.map(({ direction, integer }) => ({ direction, integer })),
      state: {
        mount: mount.name,
        state: 'ok' as const,
        truncated: compiled.truncated || rows.length < result.length,
        scan: false,
        sourceOrder: false,
        sqlMs,
      },
    };
  });
