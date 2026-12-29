//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';

import * as Limits from '../Limits.ts';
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
    let sqlMs = 0;
    const read = Effect.fnUntraced(function* (limit: number) {
      const compiled = yield* Effect.fromResult(compile({ ...request, limit }));
      const start = performance.now();
      const result = yield* sql
        .unsafe<Row.SqlRow>(compiled.statement.sql, compiled.statement.params)
        .pipe(Effect.mapError((cause) => toSourceError(mount, cause)));
      sqlMs += performance.now() - start;
      return { compiled, result, ...(yield* toObjects(request, compiled.mapping, result)) };
    });

    let { limit } = request;
    let answer = yield* read(limit);
    // An answer with no row ends a walk, so rows that are all left out must not hide those after them.
    while (
      answer.objects.length === 0 &&
      answer.result.length > 0 &&
      answer.result.length >= limit &&
      limit <= Limits.MAX_PAGE_ROWS
    ) {
      limit *= 2;
      answer = yield* read(limit);
    }
    const { compiled, result } = answer;
    const objects = answer.objects.slice(0, request.limit);
    const rows = answer.kept.slice(0, request.limit).map((index) => result[index]);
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
