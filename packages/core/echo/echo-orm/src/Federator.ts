//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as SchemaGetter from 'effect/SchemaGetter';

import { type QueryAST } from '@dxos/echo-protocol';
import { DXN } from '@dxos/keys';

import type * as Mount from './Mount.ts';
import type * as MountIdStore from './MountIdStore.ts';
import { filterMappings } from './routing.ts';
import * as Row from './Row.ts';
import * as RowId from './RowId.ts';
import * as SourceAdapter from './SourceAdapter.ts';

export type FederatorOptions = {
  mounts: readonly Mount.Mount[];
  /** By `Mount.source`. */
  adapters: Readonly<Record<string, SourceAdapter.SourceAdapter>>;
  ids: MountIdStore.MountIdStore;
};

export type QueryRequest = {
  query: QueryAST.Query;
  /** The `next` of the page before. */
  cursor?: string;
  /** The rows of this page; the query's own limit is the total over all pages. */
  limit?: number;
};

export type QueryAnswer = {
  rows: Row.EchoJson[];
  /** `versions[i]` is the version of `rows[i]`. */
  versions: Row.RowVersion[];
  /** The cursor of the next page; absent on the last one. */
  next?: string;
  /** One state per mount that maps a type of the query. */
  sources: SourceAdapter.SourceState[];
};

/** A query the federator does not run. */
export class QueryRefusedError extends Data.TaggedError('QueryRefusedError')<{
  reason: 'cursor' | 'hops' | 'unsupported';
  message: string;
}> {}

/** Answers one query from every source whose mount maps its types. */
export interface Federator {
  /** False for a query that names no mapped type and filters by no id. */
  serves(query: QueryAST.Query): boolean;
  query(request: QueryRequest): Effect.Effect<QueryAnswer, QueryRefusedError>;
}

const DEFAULT_LIMIT = 500;
const MAX_PAGE_ROWS = 1_000;
const MAX_PAGE_BYTES = 4_000_000;

/** JSON has no bigint. */
const BigIntSlot = Schema.Struct({ $big: Schema.BigIntFromString }).pipe(
  Schema.decodeTo(Schema.BigInt, {
    decode: SchemaGetter.transform(({ $big }) => $big),
    encode: SchemaGetter.transform((value) => ({ $big: value })),
  }),
);

/** The values a cursor carries without loss, which leaves out blobs and infinities. */
const Position = Schema.Array(Schema.Union([Schema.Null, Schema.String, Schema.Finite, BigIntSlot]));
type Position = Schema.Schema.Type<typeof Position>;

const DONE = 'done';

const Cursor = Schema.StringFromBase64Url.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({
        queryHash: Schema.String,
        /** The rows of the pages before, which count towards the query's own limit. */
        count: Schema.Finite,
        /** By leg; one that is absent starts at its first row. */
        positions: Schema.Record(Schema.String, Schema.Union([Schema.Literal(DONE), Position])),
      }),
    ),
  ),
);
type Cursor = Schema.Schema.Type<typeof Cursor>;

const isPosition = Schema.is(Position);
const decodeCursor = Schema.decodeUnknownEffect(Cursor);
const encodeCursor = Schema.encodeEffect(Cursor);

type ResolveId = SourceAdapter.SourceQuery['resolveId'];

/** One query to one source: a mount, or one of its types when the query spans several. */
type Leg = { key: string; mount: Mount.Mount; query: QueryAST.Query };

type SortKey = null | number | bigint | Uint8Array;

/** The rows a leg answered with, of which the merge takes the first `taken`. */
type Page = {
  mount: Mount.Mount;
  answer: SourceAdapter.SourceAnswer;
  positions: readonly Position[];
  sortKeys: readonly (readonly SortKey[])[];
  /** The source may hold rows past these. */
  open: boolean;
  taken: number;
};

type Outcome = { leg: Leg; state: SourceAdapter.SourceState; page?: Page; unsupported?: string };

/** A federator over `mounts`, each read through the adapter of its source. */
export const make = ({ mounts, adapters, ids }: FederatorOptions): Federator => {
  const resolveId: ResolveId = (id) => RowId.decodeInteger(mounts, id);

  const ask = (leg: Leg, position: Position | typeof DONE | undefined, limit: number): Effect.Effect<Outcome> => {
    const { mount, query } = leg;
    if (position === DONE) {
      return Effect.succeed({ leg, state: emptyState(mount, 'ok') });
    }
    const adapter = Object.hasOwn(adapters, mount.source) ? adapters[mount.source] : undefined;
    if (!adapter) {
      return Effect.succeed({ leg, state: emptyState(mount, 'unreachable') });
    }
    return adapter.query({ mount, mounts, query, limit, after: position, resolveId }).pipe(
      Effect.flatMap((answer) => toPage(mount, answer, limit)),
      Effect.map((page): Outcome => ({ leg, state: page.answer.state, page })),
      Effect.tapError((error) => Effect.logWarning(`Source did not answer: ${mount.name}`, error)),
      Effect.catchTags({
        SourceError: () => Effect.succeed({ leg, state: emptyState(mount, 'failed') }),
        UnsupportedQueryError: ({ message }) =>
          Effect.succeed({ leg, state: emptyState(mount, 'failed'), unsupported: message }),
      }),
    );
  };

  return {
    serves: (query) => {
      const root = findRoot(query);
      return (
        root !== undefined &&
        (filtersById(root.filter) ||
          mounts.some((mount) => (filterMappings(root.filter, { mount, resolveId }) ?? []).length > 0))
      );
    },

    query: Effect.fnUntraced(function* ({ query, cursor: encoded, limit: requestLimit }) {
      const queryHash = yield* hashQuery(query);
      const cursor = encoded === undefined ? undefined : yield* readCursor(encoded, queryHash);
      const legs = route(query, mounts, resolveId);
      if (legs.length === 0) {
        return { rows: [], versions: [], sources: [] };
      }

      const count = cursor?.count ?? 0;
      const total = totalLimit(query);
      const remaining = Math.max(0, (total ?? Number.POSITIVE_INFINITY) - count);
      const requested = Math.max(0, Math.trunc(Math.min(requestLimit ?? total ?? DEFAULT_LIMIT, remaining)));
      const limit = Math.min(requested, MAX_PAGE_ROWS);

      const positions = new Map(Object.entries(cursor?.positions ?? {}));
      const outcomes = yield* Effect.forEach(legs, (leg) => ask(leg, positions.get(leg.key), limit), {
        concurrency: 'unbounded',
      });
      const reached = outcomes.filter(({ state }) => state.state !== 'unreachable');
      const refused = reached.flatMap(({ unsupported }) => unsupported ?? []);
      if (refused.length > 0 && refused.length === reached.length) {
        // A query with a first page is supported, so its cursor is at fault on a later one.
        return yield* new QueryRefusedError({ reason: cursor ? 'cursor' : 'unsupported', message: refused[0] });
      }

      const pages = outcomes.flatMap(({ page }) => page ?? []);
      const { taken, full } = merge(pages, limit);
      const entries = taken
        .filter(({ page }) => page.answer.mapping.id.kind === 'hash')
        .map(({ page: { mount, answer }, index }): MountIdStore.Entry => ({
          id: answer.objects[index].id,
          mount: mount.name,
          table: answer.mapping.table,
          key: Row.keyOf(answer.mapping, answer.rows[index]),
        }));
      if (entries.length > 0) {
        // An answer whose ids are not recorded holds objects nothing can load again.
        yield* ids.record(entries).pipe(Effect.orDie);
      }

      for (const { leg, page } of outcomes) {
        if (page && !hasMore(page)) {
          positions.set(leg.key, DONE);
        } else if (page && page.taken > 0) {
          positions.set(leg.key, page.positions[page.taken - 1]);
        }
      }
      const next =
        pages.some(hasMore) && taken.length < remaining
          ? yield* encodeCursor({
              queryHash,
              count: count + taken.length,
              positions: Object.fromEntries(positions),
            }).pipe(Effect.orDie)
          : undefined;

      const unlimited = requestLimit === undefined && total === undefined;
      const capped = full || requested > limit;
      return {
        rows: taken.map(({ page, index }) => page.answer.objects[index]),
        versions: taken.map(({ page: { mount, answer }, index }) =>
          Row.versionOf(mount, answer.mapping, answer.rows[index]),
        ),
        ...(next !== undefined && { next }),
        sources: statesByMount(
          outcomes.map(({ state, page }) => ({
            ...state,
            truncated: state.truncated || unlimited || (capped && page !== undefined && hasMore(page)),
          })),
        ),
      };
    }),
  };
};

type Root = {
  filter: QueryAST.Filter;
  /** The answer holds objects of another type than the filter selects. */
  traversed: boolean;
};

/** The filter that names the types a query starts from. */
const findRoot = (query: QueryAST.Query): Root | undefined => {
  switch (query.type) {
    case 'select':
      return { filter: query.filter, traversed: false };
    case 'filter': {
      const root = findRoot(query.selection);
      return !root || root.traversed
        ? root
        : { ...root, filter: { type: 'and', filters: [root.filter, query.filter] } };
    }
    case 'order':
    case 'limit':
    case 'skip':
    case 'options':
    case 'aggregate':
    case 'from':
      return findRoot(query.query);
    case 'reference-traversal':
    case 'incoming-references':
    case 'relation':
    case 'relation-traversal':
    case 'hierarchy-traversal': {
      const root = findRoot(query.anchor);
      return root && { ...root, traversed: true };
    }
    case 'union': {
      const roots = query.queries.map(findRoot).filter((root) => root !== undefined);
      return {
        filter: { type: 'or', filters: roots.map(({ filter }) => filter) },
        traversed: roots.some(({ traversed }) => traversed),
      };
    }
    case 'set-difference':
      return findRoot(query.source);
  }
};

/** Whether a filter names objects by id alone. */
const filtersById = (filter: QueryAST.Filter): boolean => {
  switch (filter.type) {
    case 'object':
      return filter.typename === null && (filter.id?.length ?? 0) > 0;
    case 'and':
    case 'or':
      return filter.filters.some(filtersById);
    default:
      return false;
  }
};

/** The legs of a query, in the order that breaks ties between their rows. */
const route = (query: QueryAST.Query, mounts: readonly Mount.Mount[], resolveId: ResolveId): Leg[] => {
  const root = findRoot(query);
  if (!root) {
    return [];
  }
  return [...mounts]
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
    .flatMap((mount): Leg[] => {
      const mappings = filterMappings(root.filter, { mount, resolveId }) ?? [];
      if (mappings.length === 0) {
        return [];
      }
      // An adapter reads one table per query.
      return mappings.length === 1 || root.traversed
        ? [{ key: mount.name, mount, query }]
        : mappings.map((mapping) => ({
            key: `${mount.name}/${mapping.table}`,
            mount,
            query: narrow(query, mapping),
          }));
    });
};

/** The part of a query that selects rows of `mapping`. */
const narrow = (query: QueryAST.Query, mapping: Mount.TypeMapping): QueryAST.Query => {
  switch (query.type) {
    case 'select': {
      const typename = DXN.make(mapping.typename, mapping.version);
      return { ...query, filter: { type: 'and', filters: [{ type: 'object', typename, props: {} }, query.filter] } };
    }
    case 'filter':
      return { ...query, selection: narrow(query.selection, mapping) };
    case 'order':
    case 'limit':
    case 'skip':
    case 'options':
    case 'aggregate':
    case 'from':
      return { ...query, query: narrow(query.query, mapping) };
    default:
      return query;
  }
};

/** The most rows a query's own `limit` and `skip` clauses leave it, over all pages. */
const totalLimit = (query: QueryAST.Query): number | undefined => {
  switch (query.type) {
    case 'limit':
      return Math.min(totalLimit(query.query) ?? query.limit, query.limit);
    case 'skip': {
      const inner = totalLimit(query.query);
      // A skip outside a limit drops rows of that window.
      return inner === undefined ? undefined : inner - Math.max(0, Math.trunc(query.skip));
    }
    case 'filter':
      return totalLimit(query.selection);
    case 'order':
    case 'options':
    case 'from':
      return totalLimit(query.query);
    default:
      return undefined;
  }
};

const toPage = (
  mount: Mount.Mount,
  answer: SourceAdapter.SourceAnswer,
  limit: number,
): Effect.Effect<Page, SourceAdapter.SourceError> => {
  const positions = answer.positions.filter((position) => isPosition(position));
  if (positions.length < answer.positions.length) {
    return Effect.fail(
      new SourceAdapter.SourceError({ mount: mount.name, message: 'A sort value does not fit in a cursor' }),
    );
  }
  // The key values that end a position only tell rows of one table apart.
  const terms = answer.order.slice(0, answer.order.length - answer.mapping.id.columns.length);
  return Effect.succeed({
    mount,
    answer,
    positions,
    sortKeys: positions.map((position) => terms.map(({ integer }, slot) => toSortKey(position[slot], integer))),
    open: positions.length > 0 && (positions.length >= limit || answer.state.truncated),
    taken: 0,
  });
};

const hasMore = ({ positions, taken, open }: Page): boolean => open || taken < positions.length;

/**
 * Takes the first rows of all pages in order, advancing `taken` of each.
 * `full` is set when the page stopped at its byte cap.
 */
const merge = (pages: readonly Page[], limit: number): { taken: { page: Page; index: number }[]; full: boolean } => {
  const encoder = new TextEncoder();
  const taken: { page: Page; index: number }[] = [];
  let bytes = 0;
  while (taken.length < limit) {
    // The next row of a source cut short is unknown, and could come before every row left.
    if (pages.some((page) => page.open && page.taken === page.positions.length)) {
      break;
    }
    const [first, ...others] = pages.filter((page) => page.taken < page.positions.length);
    if (!first) {
      break;
    }
    // Only a smaller row displaces an earlier page, so ties go by the order of the legs.
    const page = others.reduce((best, candidate) => (compareHeads(candidate, best) < 0 ? candidate : best), first);
    bytes += encoder.encode(JSON.stringify(page.answer.objects[page.taken])).length;
    if (bytes > MAX_PAGE_BYTES && taken.length > 0) {
      return { taken, full: true };
    }
    taken.push({ page, index: page.taken });
    page.taken++;
  }
  return { taken, full: false };
};

const compareHeads = (left: Page, right: Page): number => {
  const rightKeys = right.sortKeys[right.taken];
  for (const [slot, key] of left.sortKeys[left.taken].entries()) {
    const result = compareSortKeys(key, rightKeys[slot]);
    if (result !== 0) {
      return left.answer.order[slot].direction === 'desc' ? -result : result;
    }
  }
  return 0;
};

/** Text becomes its UTF-8 bytes, which SQLite's `BINARY` collation compares; JS compares UTF-16 units. */
const toSortKey = (value: Position[number], integer: boolean): SortKey => {
  if (typeof value !== 'string') {
    return value;
  }
  return integer ? BigInt(value) : new TextEncoder().encode(value);
};

/** Ascending, in SQLite's order of types: null, numbers, text. */
const compareSortKeys = (left: SortKey, right: SortKey): number => {
  if (left === null || right === null) {
    return Number(left !== null) - Number(right !== null);
  }
  if (left instanceof Uint8Array || right instanceof Uint8Array) {
    return left instanceof Uint8Array && right instanceof Uint8Array
      ? compareBytes(left, right)
      : Number(left instanceof Uint8Array) - Number(right instanceof Uint8Array);
  }
  return left < right ? -1 : left > right ? 1 : 0;
};

const compareBytes = (left: Uint8Array, right: Uint8Array): number => {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index++) {
    if (left[index] !== right[index]) {
      return left[index] - right[index];
    }
  }
  return left.length - right.length;
};

const emptyState = ({ name }: Mount.Mount, state: SourceAdapter.SourceState['state']): SourceAdapter.SourceState => ({
  mount: name,
  state,
  truncated: false,
  scan: false,
  sqlMs: 0,
});

/** One state per mount, which is not `ok` when any of its legs is not. */
const statesByMount = (states: readonly SourceAdapter.SourceState[]): SourceAdapter.SourceState[] => {
  const byMount = new Map<string, SourceAdapter.SourceState>();
  for (const state of states) {
    const other = byMount.get(state.mount);
    byMount.set(
      state.mount,
      other
        ? {
            mount: state.mount,
            state: other.state === 'ok' ? state.state : other.state,
            truncated: other.truncated || state.truncated,
            scan: other.scan || state.scan,
            sqlMs: other.sqlMs + state.sqlMs,
          }
        : state,
    );
  }
  return [...byMount.values()];
};

const hashQuery = (query: QueryAST.Query): Effect.Effect<string> =>
  Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(query)))).pipe(
    Effect.map((digest) => Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')),
  );

const readCursor = (encoded: string, queryHash: string): Effect.Effect<Cursor, QueryRefusedError> =>
  decodeCursor(encoded).pipe(
    Effect.mapError(() => new QueryRefusedError({ reason: 'cursor', message: 'Cursor is malformed' })),
    Effect.filterOrFail(
      (cursor) => cursor.queryHash === queryHash,
      () => new QueryRefusedError({ reason: 'cursor', message: 'Cursor belongs to another query' }),
    ),
  );
