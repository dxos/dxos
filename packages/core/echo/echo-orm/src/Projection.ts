//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { Obj, type Ref } from '@dxos/echo';
import { type QueryAST } from '@dxos/echo-protocol';
import { ATTR_RELATION_SOURCE } from '@dxos/echo/internal';
import { EFK, type SpaceId } from '@dxos/keys';

import * as Federator from './Federator.ts';
import * as Mount from './Mount.ts';
import * as MountIdStore from './MountIdStore.ts';
import * as RowId from './RowId.ts';
import type * as SourceAdapter from './SourceAdapter.ts';

/** A mount does not fit the database it maps. */
export class InvalidMountError extends Data.TaggedError('InvalidMountError')<{ message: string }> {}

export type PageRequest = {
  /** The `next` of the page before. */
  cursor?: string;
  limit?: number;
};

/** One page of a query, with what the browser needs to show where the time went. */
export type QueryPage = {
  objects: Obj.Unknown[];
  /** The cursor of the next page; absent on the last. */
  next?: string;
  /** Whether each source answered, and how long its SQL took. */
  sources: SourceAdapter.SourceState[];
  /** What went wrong at each source that failed, by mount. */
  errors: Readonly<Record<string, string>>;
  /** Rows left out because their values do not fit the ECHO type, which a foreign source need not respect. */
  unfit: number;
  /** Time to turn rows into objects. */
  mapMs: number;
  /** Live objects the projection held when the page was made; shows that memory does not follow table size. */
  resident: number;
};

/** A source did not answer, so whether it has the row is not known. */
export class SourceFailedError extends Data.TaggedError('SourceFailedError')<{
  message: string;
  mount: string;
  state: SourceAdapter.SourceState['state'];
}> {}

export type QueryError = Federator.QueryRefusedError | Federator.IdStoreError;

export type Projection = {
  /** Runs one page of a query over the foreign databases. */
  run(query: QueryAST.Query, request?: PageRequest): Effect.Effect<QueryPage, QueryError>;
  /** Whether the query names a mapped type or an id. */
  serves(query: QueryAST.Query): boolean;
  /** The live object of the row an address names, if a query or a load has produced it. */
  cachedByAddress(address: EFK.EFK): Obj.Unknown | undefined;
  /**
   * Fetches the row an address names; undefined when the projection has no space, or the row does not exist or fit its
   * type. Fails when the source did not answer.
   */
  loadByAddress(address: EFK.EFK): Effect.Effect<Obj.Unknown | undefined, QueryError | SourceFailedError>;
  /**
   * Reads the whole row an address names, and gives its live object the fields a mapping marks `detail`, which a query
   * leaves out. The object is the one queries return; undefined and failure are as for `loadByAddress`. An object of
   * the same row that an earlier projection made is given as `into`, and is given the fields and returned.
   */
  complete(
    address: EFK.EFK,
    into?: Obj.Unknown,
  ): Effect.Effect<Obj.Unknown | undefined, QueryError | SourceFailedError>;
  /** Live objects by typename; the other rows exist only in their database. */
  cachedCounts(): ReadonlyMap<string, number>;
};

export type Options = {
  mounts: readonly Mount.Mount[];
  /** The foreign databases and services, by `Mount.source`. */
  adapters: Readonly<Record<string, SourceAdapter.SourceAdapter>>;
  /** A database of our own: the id store creates a table in it. */
  ids: SqlClient.SqlClient;
  /** Finds the types of the rows, and the targets of their refs. */
  refResolver: Ref.Resolver;
  /** The space the rows are mounted into; with it each object carries its address, so a relation can end on it. */
  spaceId?: SpaceId;
};

/** Collects the errors of the query being run: the federator reports only that a source failed. */
const SourceErrors = Context.Reference<Map<string, string> | undefined>('@dxos/echo-orm/SourceErrors', {
  defaultValue: () => undefined,
});

const withErrors = (adapter: SourceAdapter.SourceAdapter): SourceAdapter.SourceAdapter => ({
  introspect: () => adapter.introspect(),
  query: (request) =>
    adapter.query(request).pipe(
      Effect.tapError(({ message }) =>
        Effect.gen(function* () {
          const errors = yield* SourceErrors;
          errors?.set(request.mount.name, message);
        }),
      ),
    ),
  mutate: (mount, mutations) => adapter.mutate(mount, mutations),
  limits: () => adapter.limits(),
  ...(adapter.joinless !== undefined && { joinless: adapter.joinless }),
});

/** The ids a query selects by and by nothing else, below the clauses that scope and cut it. */
const selectedIds = (query: QueryAST.Query): readonly string[] => {
  switch (query.type) {
    case 'options':
      // A live object is not a deleted one.
      return query.options.deleted === 'only' ? [] : selectedIds(query.query);
    case 'limit':
    case 'from':
      return selectedIds(query.query);
    case 'select': {
      const { filter } = query;
      const isById = filter.type === 'object' && filter.typename === null && Object.keys(filter.props).length === 0;
      return isById ? (filter.id ?? []) : [];
    }
    default:
      return [];
  }
};

/** The most objects the `limit` clauses that `selectedIds` reads through leave a query. */
const limitOf = (query: QueryAST.Query): number => {
  switch (query.type) {
    case 'limit':
      return Math.min(query.limit, limitOf(query.query));
    case 'options':
    case 'from':
      return limitOf(query.query);
    default:
      return Number.POSITIVE_INFINITY;
  }
};

/**
 * Projects the rows of foreign databases and services as ECHO objects.
 * Rows stay in their source: only those a query returned become objects, and those are held weakly.
 */
export const make = ({
  mounts,
  adapters: given,
  ids,
  refResolver,
  spaceId,
}: Options): Effect.Effect<Projection, InvalidMountError | SourceAdapter.SourceError | SqlError.SqlError> =>
  Effect.gen(function* () {
    const adapters = Object.fromEntries(
      Object.entries(given).map(([source, adapter]) => [source, withErrors(adapter)] as const),
    );
    // The federator throws for these, and trusts its mounts in all else.
    const conflicts = Mount.validateSet(mounts);
    if (conflicts.length > 0) {
      return yield* new InvalidMountError({
        message: conflicts.map(({ path, message }) => `${path}: ${message}`).join('; '),
      });
    }
    const typenames = mounts.flatMap(({ types }) => types.map(({ typename }) => typename));
    for (const mount of mounts) {
      const adapter = adapters[mount.source];
      const catalog = adapter && (yield* adapter.introspect());
      // A web API lists no tables, and takes no writes.
      const isWeb = catalog?.tables.length === 0;
      const issues = !catalog
        ? []
        : isWeb
          ? [...Mount.validateStructure(mount, { typenames }), ...Mount.validateReadOnly(mount)]
          : Mount.validate(mount, catalog, { typenames });
      const errors = issues.filter(({ severity }) => severity === 'error');
      if (errors.length > 0) {
        return yield* new InvalidMountError({
          message: `${mount.name}: ${errors.map(({ path, message }) => `${path}: ${message}`).join('; ')}`,
        });
      }
    }
    const federator = Federator.make({ mounts, adapters, ids: yield* MountIdStore.make(ids), spaceId });

    /** By address, or by id for a projection with no space. */
    const live = new Map<string, WeakRef<Obj.Unknown>>();
    const cached = (key: string) => live.get(key)?.deref();
    /**
     * The key in `live` of each relation, by id. A relation is made from the row of its source, which its id does not
     * name, so one that a query asks for by id is found only while it is live.
     */
    const relations = new Map<string, string>();
    const registry = new FinalizationRegistry<string>((key) => {
      // The row may have become a new object since the old one was collected.
      if (!cached(key)) {
        live.delete(key);
        for (const [id, relation] of relations) {
          if (relation === key) {
            relations.delete(id);
          }
        }
      }
    });

    const revive = (row: Federator.QueryAnswer['rows'][number], uri: EFK.EFK | undefined) =>
      Effect.tryPromise(() => Obj.fromJSON(row, { refResolver, uri })).pipe(
        Effect.tapError(({ cause }) => Effect.logWarning(`Row does not fit its type: ${row.id}`, cause)),
        Effect.orElseSucceed(() => undefined),
      );

    const materialize = Effect.fnUntraced(function* (row: Federator.QueryAnswer['rows'][number]) {
      const [foreignKey] = row['@meta'].keys;
      const uri = spaceId && EFK.make({ spaceId, mount: foreignKey.source, id: foreignKey.id });
      const key = uri ?? row.id;
      const existing = cached(key);
      if (existing) {
        return existing;
      }
      const created = yield* revive(row, uri);
      if (!created) {
        return undefined;
      }
      // Another query may have made the same row's object in the meantime.
      const other = cached(key);
      if (other) {
        return other;
      }
      live.set(key, new WeakRef(created));
      registry.register(created, key);
      if (ATTR_RELATION_SOURCE in row) {
        relations.set(row.id, key);
      }
      return created;
    });

    /** The objects that hold their detail, so that a row is read whole once. */
    const whole = new WeakSet<Obj.Unknown>();

    const detailFields = (address: EFK.EFK): string[] =>
      (spaceId ? RowId.decodeAddress(mounts, spaceId, address) : undefined)?.mapping.fields.flatMap((field) =>
        field.kind === 'column' && field.detail ? [field.field] : [],
      ) ?? [];

    const readRow = Effect.fnUntraced(function* (address: EFK.EFK, detail: boolean) {
      const errors = new Map<string, string>();
      const {
        rows: [row],
        sources,
      } = yield* federator.read([address], { detail }).pipe(Effect.provideService(SourceErrors, errors));
      const failed = sources.find(({ state }) => state !== 'ok');
      if (failed) {
        const { mount, state } = failed;
        return yield* new SourceFailedError({ mount, state, message: errors.get(mount) ?? `${mount} (${state})` });
      }
      return row;
    });

    const run: Projection['run'] = Effect.fnUntraced(function* (query, request = {}) {
      const errors = new Map<string, string>();
      const { rows, next, sources } = yield* federator
        .query({ query, ...request })
        .pipe(Effect.provideService(SourceErrors, errors));
      const start = performance.now();
      const read = (yield* Effect.forEach(rows, materialize)).filter((object) => object !== undefined);
      const held = selectedIds(query)
        .flatMap((id) => cached(relations.get(id) ?? '') ?? [])
        .filter((object) => !read.includes(object));
      const room = Math.min(request.limit ?? Number.POSITIVE_INFINITY, limitOf(query)) - read.length;
      const objects = [...read, ...held.slice(0, Math.max(0, room))];
      return {
        objects,
        next,
        sources,
        errors: Object.fromEntries(errors),
        unfit: rows.length - read.length,
        mapMs: performance.now() - start,
        resident: live.size,
      };
    });

    return {
      run,
      serves: federator.serves,
      cachedByAddress: cached,
      loadByAddress: Effect.fnUntraced(function* (address) {
        const row = yield* readRow(address, false);
        return row && (yield* materialize(row));
      }),
      complete: Effect.fnUntraced(function* (address, into) {
        const fields = detailFields(address);
        const give = (target: Obj.Unknown, source: Obj.Unknown) => {
          if (target !== source && fields.length > 0) {
            Obj.update(target, (target) => {
              // An array closes up over a null column, so a mapping's index names no entry: it is given whole.
              const pathOf = (field: string) => {
                const segments = field.split('.');
                const index = segments.findIndex((segment) => /^\d+$/.test(segment));
                return index === -1 ? field : segments.slice(0, index).join('.');
              };
              for (const path of new Set(fields.map(pathOf))) {
                Obj.setValue(target, path.split('.'), Obj.getValue(source, path.split('.')));
              }
            });
          }
          return target;
        };
        const held = cached(address);
        if (held && whole.has(held)) {
          return give(into ?? held, held);
        }
        const row = yield* readRow(address, true);
        // A query may have made the object while the row was read, so the row is revived apart from it.
        const fresh = row && (yield* revive(row, address));
        const object = fresh && (yield* materialize(row));
        if (!fresh || !object) {
          return undefined;
        }
        give(object, fresh);
        whole.add(object);
        return give(into ?? object, object);
      }),
      cachedCounts: () => {
        const counts = new Map<string, number>();
        for (const reference of live.values()) {
          const object = reference.deref();
          const typename = object && Obj.getTypename(object);
          if (typename) {
            counts.set(typename, (counts.get(typename) ?? 0) + 1);
          }
        }
        return counts;
      },
    };
  });
