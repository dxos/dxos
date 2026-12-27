//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { Obj, type Query, Ref } from '@dxos/echo';
import { type QueryAST } from '@dxos/echo-protocol';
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

/** What the mount holds for one mapped type. */
export type TypeStats = {
  typename: string;
  table: string;
  /** Rows in the foreign table. */
  rows: number;
  /** Rows that are live objects now; the rest exist only in the database. */
  cached: number;
};

export type Projection = {
  readonly mount: Mount;
  /** Runs an ECHO query against the foreign database and returns live ECHO objects. */
  run<T>(query: Query.Query<T>): Effect.Effect<QueryRun<T>, SqlError.SqlError | UnsupportedQueryError>;
  /** As {@link run}, from the wire form of the query. */
  runAst(query: QueryAST.Query): Effect.Effect<QueryRun<Obj.Unknown>, SqlError.SqlError | UnsupportedQueryError>;
  /** Whether the mount can answer the query: it names a mapped type, or an id the mount has issued. */
  serves(query: QueryAST.Query): boolean;
  /** The live object for an id, if a query or load has already produced it. */
  cached(id: string): Obj.Unknown | undefined;
  /** Fetches the row behind an id the mount has issued. */
  load(id: string): Effect.Effect<Obj.Unknown | undefined, SqlError.SqlError>;
  /** Row and live-object counts for each mapped type. */
  stats(): Effect.Effect<TypeStats[], SqlError.SqlError>;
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

    const compile = (ast: QueryAST.Query) => compileQuery(ast, mount, { resolve: (id) => keys.get(id) });

    const runAst = (ast: QueryAST.Query) =>
      Effect.gen(function* () {
        const compiled = yield* Effect.try({
          try: () => compile(ast),
          catch: (error) =>
            error instanceof UnsupportedQueryError ? error : new UnsupportedQueryError({ message: String(error) }),
        });
        const { rows, total, sqlMs, plan } = yield* execute(compiled);
        const start = performance.now();
        const results = rows.map((row) => materialize(compiled.mapping, row));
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
      });

    return {
      mount,
      run: <T>(query: Query.Query<T>) =>
        runAst(query.ast).pipe(Effect.map((result) => ({ ...result, objects: result.objects as T[] }))),
      runAst,
      serves: (ast) => {
        try {
          compile(ast);
          return true;
        } catch {
          return false;
        }
      },
      cached: (id) => objects.get(id)?.deref(),
      load: (id) =>
        Effect.gen(function* () {
          const known = keys.get(id);
          if (!known) {
            return undefined;
          }
          const [row] = yield* sql.unsafe<Row>(
            `SELECT * FROM "${known.mapping.table}" WHERE "${known.mapping.key}" = ?`,
            [known.key],
          );
          return row ? materialize(known.mapping, row) : undefined;
        }),
      stats: () =>
        Effect.gen(function* () {
          const cached = new Map<TypeMapping, number>();
          for (const [id, reference] of objects) {
            const mapping = keys.get(id)?.mapping;
            if (mapping && reference.deref()) {
              cached.set(mapping, (cached.get(mapping) ?? 0) + 1);
            }
          }
          const stats: TypeStats[] = [];
          for (const mapping of mount.types) {
            const [count] = yield* sql.unsafe<{ total: number }>(`SELECT count(*) AS total FROM "${mapping.table}"`);
            stats.push({
              typename: mapping.typename,
              table: mapping.table,
              rows: Number(count?.total ?? 0),
              cached: cached.get(mapping) ?? 0,
            });
          }
          return stats;
        }),
    };
  });
