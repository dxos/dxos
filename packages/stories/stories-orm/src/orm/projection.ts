//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { Obj, type Query, Ref } from '@dxos/echo';
import { EID, EntityId } from '@dxos/keys';

import { type CompiledQuery, UnsupportedQueryError, compileQuery } from './compiler.ts';
import { type Mount, type TypeMapping } from './mapping.ts';

type Row = Record<string, unknown>;

/** The outcome of one query, with what the spike needs to show where the time went. */
export type QueryRun<T> = {
  objects: T[];
  /** Rows the query matches before its limit. */
  total: number;
  sql: string;
  params: unknown[];
  /** SQLite's plan for the statement; a line starting `SCAN` is a full table scan. */
  plan: string[];
  sqlMs: number;
  mapMs: number;
  /** Live objects the projection held when the query finished; shows that memory does not follow table size. */
  resident: number;
};

export type Projection = {
  readonly mount: Mount;
  /** Runs an ECHO query against the foreign database and returns live ECHO objects. */
  run<T>(query: Query.Query<T>): Effect.Effect<QueryRun<T>, SqlError.SqlError | UnsupportedQueryError>;
};

const setPath = (target: Record<string, any>, path: string, value: unknown) => {
  const segments = path.split('.');
  let node: any = target;
  segments.forEach((segment, index) => {
    if (index === segments.length - 1) {
      node[segment] = value;
      return;
    }
    node[segment] ??= /^\d+$/.test(segments[index + 1]) ? [] : {};
    node = node[segment];
  });
};

/**
 * Projects a mount's tables as ECHO objects.
 * Rows stay in the database: only rows a query returned become objects, and those are held weakly.
 */
export const makeProjection = (mount: Mount): Effect.Effect<Projection, never, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    // Ids are hashes of the key, so the way back is recorded as rows are seen.
    const keys = new Map<string, { mapping: TypeMapping; key: unknown }>();
    const objects = new Map<string, WeakRef<Obj.Unknown>>();
    const registry = new FinalizationRegistry<string>((id) => objects.delete(id));

    const idOf = (mapping: TypeMapping, key: unknown): EntityId => {
      const id = EntityId.deterministic(mount.name, mapping.table, String(key));
      keys.set(id, { mapping, key });
      return id;
    };

    const materialize = (mapping: TypeMapping, row: Row): Obj.Unknown => {
      const key = row[mapping.key];
      const id = idOf(mapping, key);
      const existing = objects.get(id)?.deref();
      if (existing) {
        return existing;
      }

      const props: Record<string, any> = {};
      for (const field of mapping.fields) {
        switch (field.kind) {
          case 'column': {
            const value = row[field.column];
            if (value != null) {
              setPath(props, field.field, value);
            }
            break;
          }
          case 'concat':
            setPath(props, field.field, field.columns.map((column) => row[column] ?? '').join(field.separator));
            break;
          case 'enum': {
            const value = field.values[Number(row[field.column])];
            if (value !== undefined) {
              setPath(props, field.field, value);
            }
            break;
          }
          case 'ref': {
            const target = mount.types.find((type) => type.typename === field.target);
            const foreignKey = row[field.column];
            if (target && foreignKey != null) {
              setPath(props, field.field, Ref.fromURI(EID.make({ entityId: idOf(target, foreignKey) })));
            }
            break;
          }
        }
      }

      const object = Obj.make(mapping.type, {
        id,
        ...props,
        [Obj.Meta]: { keys: [{ source: `${mount.name}/${mapping.table}`, id: String(key) }] },
      });
      objects.set(id, new WeakRef(object));
      registry.register(object, id);
      return object;
    };

    const execute = (compiled: CompiledQuery) =>
      Effect.gen(function* () {
        const start = performance.now();
        const rows = yield* sql.unsafe<Row>(compiled.sql, compiled.params);
        const [count] = yield* sql.unsafe<{ total: number }>(compiled.countSql, compiled.countParams);
        const sqlMs = performance.now() - start;
        const plan = yield* sql.unsafe<{ detail: string }>(`EXPLAIN QUERY PLAN ${compiled.sql}`, compiled.params);
        return { rows, total: Number(count?.total ?? 0), sqlMs, plan: plan.map((step) => step.detail) };
      });

    return {
      mount,
      run: <T>(query: Query.Query<T>) =>
        Effect.gen(function* () {
          const compiled = yield* Effect.try({
            try: () => compileQuery(query.ast, mount, { resolve: (id) => keys.get(id) }),
            catch: (error) =>
              error instanceof UnsupportedQueryError ? error : new UnsupportedQueryError({ message: String(error) }),
          });
          const { rows, total, sqlMs, plan } = yield* execute(compiled);
          const start = performance.now();
          const results = rows.map((row) => materialize(compiled.mapping, row)) as T[];
          return {
            objects: results,
            total,
            sql: compiled.sql,
            params: compiled.params,
            plan,
            sqlMs,
            mapMs: performance.now() - start,
            resident: objects.size,
          };
        }),
    };
  });
