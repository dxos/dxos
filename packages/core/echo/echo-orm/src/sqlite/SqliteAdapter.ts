//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';

import { toObjects, toSourceError } from '../page.ts';
import type * as Row from '../Row.ts';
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
    const { mount } = request;
    const compiled = yield* Effect.fromResult(compile(request));

    const start = performance.now();
    const result = yield* sql
      .unsafe<Row.SqlRow>(compiled.statement.sql, compiled.statement.params)
      .pipe(Effect.mapError((cause) => toSourceError(mount, cause)));
    const sqlMs = performance.now() - start;

    const objects = yield* toObjects(request, compiled.mapping, result);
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
