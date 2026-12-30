//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as SchemaGetter from 'effect/SchemaGetter';
import type * as SqlError from 'effect/sql/SqlError';

import { type QueryAST } from '@dxos/echo-protocol';
import { ATTR_RELATION_SOURCE, ATTR_RELATION_TARGET } from '@dxos/echo/internal';
import { DXN, EID, type SpaceId } from '@dxos/keys';

import * as Limits from './Limits.ts';
import * as Mount from './Mount.ts';
import type * as MountIdStore from './MountIdStore.ts';
import { filterMappings, isRowOf, matchesType, namedIds } from './routing.ts';
import * as Row from './Row.ts';
import * as RowId from './RowId.ts';
import { type SortKey, compareSortKeys, toSortKey } from './sortKey.ts';
import * as SourceAdapter from './SourceAdapter.ts';

export type FederatorOptions = {
  mounts: readonly Mount.Mount[];
  /** By `Mount.source`. */
  adapters: Readonly<Record<string, SourceAdapter.SourceAdapter>>;
  ids: MountIdStore.MountIdStore;
  /** The space of the mounts; with it the refs of a row, and the ref operands of a query, are `echo-fk` addresses. */
  spaceId?: SpaceId;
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
  /**
   * The cursor of the next page; absent on the last one.
   * A source that fails on a page reached by a cursor makes that page return no rows, the state of every
   * source, and the same cursor, so that the caller retries it: the walk never goes past a failed source.
   * A source that fails on the first page is left out of the walk, and is named in `sources` of every page.
   */
  next?: string;
  /**
   * The rows that match over all pages, before the query's own `skip` and `limit`.
   * Absent unless every leg of the query counted its own for this page, so also once one of several has no rows left.
   */
  total?: number;
  /** One state per mount that maps a type of the query, or that could not be searched for an id it names. */
  sources: SourceAdapter.SourceState[];
};

/** A query the federator does not run. */
export class QueryRefusedError extends Data.TaggedError('QueryRefusedError')<{
  reason: 'cursor' | 'hops' | 'unsupported';
  message: string;
}> {}

/** The id store could not record or look up the ids of a query. */
export class IdStoreError extends Data.TaggedError('IdStoreError')<{ message: string; cause: unknown }> {}

/** Answers one query from every source whose mount maps its types. */
export interface Federator {
  /** False for a query that names no mapped type and filters by no id. */
  serves(query: QueryAST.Query): boolean;
  query(request: QueryRequest): Effect.Effect<QueryAnswer, QueryRefusedError | IdStoreError>;
  /**
   * The rows `addresses` name, read by key with no id lookup, in no order of theirs. An address that names no row here
   * is left out; without a `spaceId` none does.
   *
   * Each table is asked once, for at most `Limits.MAX_PAGE_ROWS` rows; a web API adapter sends that in batches of keys,
   * and is asked for no more than `Limits.MAX_REQUESTS` of them. Past `Limits.MAX_PAGE_BYTES` in all, the mounts later by
   * name give nothing. There is no `next`: a source with rows left out is `truncated`, and can be asked for them again.
   *
   * A missing row is gone only when the state of its mount is `ok` and not `truncated`.
   */
  read(
    addresses: readonly string[],
    options?: { /** Reads the fields a mapping marks `detail` too. */ detail?: boolean },
  ): Effect.Effect<QueryAnswer, QueryRefusedError | IdStoreError>;
}

/** One row past the cap tells an answer that is cut from one that just fits. */
const PROBE_LIMIT = Limits.MAX_PAGE_ROWS + 1;

/** JSON has no bigint. */
const BigIntSlot = Schema.Struct({ $big: Schema.BigIntFromString }).pipe(
  Schema.decodeTo(Schema.BigInt, {
    decode: SchemaGetter.transform(({ $big }) => $big),
    encode: SchemaGetter.transform((value) => ({ $big: value })),
  }),
  // A source's integers have 64 bits, and its driver may throw on a wider one.
  Schema.check(Schema.isBetweenBigInt({ minimum: -(2n ** 63n), maximum: 2n ** 63n - 1n })),
);

/** The values a cursor carries without loss, which leaves out blobs and infinities. */
const Position = Schema.Array(Schema.Union([Schema.Null, Schema.String, Schema.Finite, BigIntSlot]));
type Position = Schema.Schema.Type<typeof Position>;

/** The place of a leg that no page has taken a row of. */
const START = 'start';
/** The place of a leg with no rows left. */
const DONE = 'done';

const Place = Schema.Union([Schema.Literals([START, DONE]), Position]);
type Place = Schema.Schema.Type<typeof Place>;

const MissingState = Schema.Literals(['failed', 'timeout', 'unreachable', 'limited']);
type MissingState = Schema.Schema.Type<typeof MissingState>;

const Cursor = Schema.StringFromBase64Url.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({
        queryHash: Schema.String,
        /** The rows of the pages before, which count towards the query's own limit. */
        count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
        /** By leg; one that is absent joined the query later, and is no part of this walk. */
        positions: Schema.Record(Schema.String, Place),
        /** The legs that did not answer the first page. */
        missing: Schema.Record(Schema.String, MissingState),
      }),
    ),
  ),
);
type Cursor = Schema.Schema.Type<typeof Cursor>;

const isPosition = Schema.is(Position);
const decodeCursor = Schema.decodeUnknownEffect(Cursor);
const encodeCursor = Schema.encodeEffect(Cursor);

type ResolveId = SourceAdapter.SourceQuery['resolveId'];

/** One query to one source, over one mapped type. */
type Leg = {
  key: string;
  mount: Mount.Mount;
  /** The type of the rows it answers with. */
  mapping: Mount.TypeMapping;
  query: QueryAST.Query;
};

type Constraint = NonNullable<SourceAdapter.SourceQuery['constrain']>;

type Traversal = QueryAST.QueryReferenceTraversalClause | QueryAST.QueryIncomingReferencesClause;

/** A ref mapping that a traversal follows from the rows of `anchor` to those of `target`. */
type Link = {
  anchor: Leg;
  target: { mount: Mount.Mount; mapping: Mount.TypeMapping };
  field: Extract<Mount.FieldMapping, { kind: 'ref' }>;
};

/** A traversal whose anchor is read first, for the keys that constrain the legs. */
type Hop = {
  traversal: Traversal;
  anchors: readonly Leg[];
  links: readonly Link[];
  /** Some target is in another mount than its anchor. */
  crosses: boolean;
};

type Plan = { legs: readonly Leg[]; hop?: Hop };

/** The rows a leg answered with, of which the merge takes the first `taken`. */
type Page = {
  leg: Leg;
  answer: SourceAdapter.SourceAnswer;
  positions: readonly Position[];
  sortKeys: readonly (readonly SortKey[])[];
  /** The source may hold rows past these. */
  open: boolean;
  taken: number;
};

/** One row of a page that the merge took. */
type Taken = { page: Page; index: number };

type Outcome = {
  leg: Leg;
  state: SourceAdapter.SourceState;
  page?: Page;
  unsupported?: string;
  /** Set when the source was asked and did not answer. */
  failure?: MissingState;
};

/** A relation of a mapped type, and the leg that reads the rows it comes from. */
type Holder = {
  mount: Mount.Mount;
  mapping: Mount.TypeMapping;
  relation: Mount.RelationMapping;
  field: Extract<Mount.FieldMapping, { kind: 'ref' }>;
  /** Asks for the type with the relation as a ref of it, since an adapter reads refs and no relations. */
  leg: Leg;
};

type AskOptions = { place?: Place; limit: number; resolveId: ResolveId; constrain?: Constraint; detail?: boolean };

/** A federator over `mounts`, each read through the adapter of its source; throws when two have one name. */
export const make = ({ mounts, adapters, ids, spaceId }: FederatorOptions): Federator => {
  const findAdapter = ({ source }: Mount.Mount): SourceAdapter.SourceAdapter | undefined =>
    Object.hasOwn(adapters, source) ? adapters[source] : undefined;

  const isJoinless = (mount: Mount.Mount): boolean => findAdapter(mount)?.joinless === true;

  const [issue] = Mount.validateSet(mounts);
  if (issue) {
    throw new Error(issue.message);
  }

  const ask = (
    leg: Leg,
    { place = START, limit, resolveId, constrain, detail }: AskOptions,
  ): Effect.Effect<Outcome> => {
    const { mount, query } = leg;
    // No key means no row, and saves the source a statement.
    if (place === DONE || constrain?.keys.length === 0) {
      return Effect.succeed({ leg, state: emptyState(mount, 'ok') });
    }
    const adapter = findAdapter(mount);
    if (!adapter) {
      return Effect.succeed({ leg, state: emptyState(mount, 'unreachable'), failure: 'unreachable' });
    }
    const after = place === START ? undefined : place;
    return adapter
      .query({ mount, mounts, spaceId, query, limit, after, constrain, resolveId, ...(detail && { detail }) })
      .pipe(
        Effect.flatMap(
          (answer): Effect.Effect<Outcome, SourceAdapter.SourceError | SourceAdapter.UnsupportedQueryError> => {
            const { state } = answer.state;
            if (state !== 'ok') {
              // Rows of a cut-off answer cannot be told from a whole one, so none are kept.
              return Effect.succeed({ leg, state: emptyState(mount, state), failure: state });
            }
            return after === undefined || fitsOrder(after, answer.order)
              ? Effect.map(toPage(leg, answer, limit), (page) => ({ leg, state: page.answer.state, page }))
              : Effect.fail(
                  new SourceAdapter.UnsupportedQueryError({ message: 'Position does not fit the order of the query' }),
                );
          },
        ),
        Effect.tapError((error) => Effect.logWarning(`Source did not answer: ${mount.name}`, error)),
        Effect.catchTags({
          SourceError: () => Effect.succeed<Outcome>({ leg, state: emptyState(mount, 'failed'), failure: 'failed' }),
          UnsupportedQueryError: ({ message }) =>
            Effect.succeed<Outcome>({
              leg,
              state: emptyState(mount, 'failed'),
              failure: 'failed',
              unsupported: message,
            }),
        }),
      );
  };

  /** Asks the legs that answered the first page of the walk; the others keep the state they had on it. */
  const askAll = (legs: readonly Leg[], cursor: Cursor | undefined, options: (leg: Leg) => AskOptions) => {
    const missing = new Map(Object.entries(cursor?.missing ?? {}));
    return Effect.forEach(
      legs,
      (leg): Effect.Effect<Outcome> => {
        const state = missing.get(leg.key);
        return state ? Effect.succeed({ leg, state: emptyState(leg.mount, state) }) : ask(leg, options(leg));
      },
      { concurrency: 'unbounded' },
    );
  };

  /** Finds the rows of `named`: by arithmetic, then in the id store, then in the tables whose ids are a column. */
  const resolveIds = Effect.fnUntraced(function* (named: readonly string[], cursor: Cursor | undefined) {
    const resolved = new Map(yield* ids.resolve(mounts, named).pipe(Effect.mapError(toIdStoreError)));
    const unknown = [...new Set(named)].filter((id) => !resolved.has(id));
    const tables = mounts.flatMap((mount) =>
      mount.types
        .filter((mapping) => mapping.id.kind === 'column')
        .map((mapping): Leg => ({
          key: `probe:${legKey(mount, mapping)}`,
          mount,
          mapping,
          query: selectType(mapping),
        })),
    );
    // A table that did not answer the first page stays in the states of every page.
    const probed = tables.filter(({ key }) => unknown.length > 0 || Object.hasOwn(cursor?.missing ?? {}, key));
    const probes = yield* askAll(probed, cursor, () => ({
      limit: PROBE_LIMIT,
      resolveId: () => undefined,
      constrain: { keys: unknown.map((id) => [id]) },
    }));
    for (const { answer, leg } of probes.flatMap(({ page }) => page ?? [])) {
      for (const [index, { id }] of answer.objects.entries()) {
        if (!resolved.has(id)) {
          resolved.set(id, { mount: leg.mount, mapping: leg.mapping, key: Row.keyOf(leg.mapping, answer.rows[index]) });
        }
      }
    }
    const resolveId: ResolveId = (id) => resolved.get(id);
    return { resolveId, probes };
  });

  /** Reads the anchor of a hop, up to the page cap, for the keys its legs are constrained to. */
  const readAnchor = Effect.fnUntraced(function* (
    { traversal, anchors, links }: Hop,
    cursor: Cursor | undefined,
    resolveId: ResolveId,
  ) {
    // A source cuts a longer skip to the cap, so its rows would be ones the skip leaves out.
    const skipsPastCap = totalSkip(traversal.anchor) > Limits.MAX_SKIP;
    const window = skipsPastCap ? 0 : Math.max(0, Math.trunc(totalLimit(traversal.anchor) ?? Number.POSITIVE_INFINITY));
    const limit = Math.min(window, PROBE_LIMIT);
    const outcomes = yield* askAll(anchors, cursor, () => ({ limit, resolveId }));
    yield* checkSupported(outcomes, cursor);
    const { taken } = merge(
      outcomes.flatMap(({ page }) => page ?? []),
      Math.min(window, Limits.MAX_PAGE_ROWS),
    );

    const incoming = traversal.type === 'incoming-references';
    const constraints = new Map<string, { field?: string; keys: Map<string, RowId.RowKey> }>();
    for (const { page, index } of taken) {
      const { answer, leg } = page;
      for (const { anchor, target, field } of links) {
        const keys =
          anchor.key !== leg.key
            ? []
            : incoming
              ? [Row.keyOf(answer.mapping, answer.rows[index])]
              : Row.refTargetsOf([leg.mount, ...mounts], field, answer.rows[index]).map((decoded) => decoded.key);
        for (const key of keys) {
          // `Row` shows no ref to a row keyed by several columns.
          if (key.length !== 1) {
            continue;
          }
          const targetKey = legKey(target.mount, target.mapping);
          const constraint = constraints.get(targetKey) ?? {
            field: incoming ? field.field : undefined,
            keys: new Map(),
          };
          constraint.keys.set(String(key[0]), key);
          constraints.set(targetKey, constraint);
        }
      }
    }

    return {
      outcomes: outcomes.map(({ state, page, ...outcome }): Outcome => ({
        ...outcome,
        page,
        state: {
          ...state,
          truncated: state.truncated || skipsPastCap || (taken.length < window && page !== undefined && hasMore(page)),
        },
      })),
      constrain: ({ key }: Leg): Constraint => {
        const constraint = constraints.get(key);
        return { field: constraint?.field, keys: [...(constraint?.keys.values() ?? [])] };
      },
    };
  });

  /** Records the ids that carry no key of their own, of the rows of `pages` and of the rows their refs name. */
  const recordIds = Effect.fnUntraced(function* (pages: readonly Page[]) {
    const entries = new Map<string, MountIdStore.Entry>();
    const add = (id: string, { mount, mapping, key }: RowId.Decoded) =>
      entries.set(id, { id, mount: mount.name, table: mapping.table, key });
    for (const {
      leg: { mount },
      answer: { mapping, objects, rows },
    } of pages) {
      const refs = mapping.fields.filter((field) => field.kind === 'ref');
      for (const [index, { id }] of objects.entries()) {
        if (mapping.id.kind !== 'integer') {
          add(id, { mount, mapping, key: Row.keyOf(mapping, rows[index]) });
        }
        for (const field of refs) {
          for (const target of Row.refTargetsOf([mount, ...mounts], field, rows[index])) {
            if (target.mapping.id.kind !== 'integer') {
              add(yield* RowId.encode(target.mount, target.mapping, target.key), target);
            }
          }
        }
      }
    }
    if (entries.size > 0) {
      yield* ids.record([...entries.values()]).pipe(Effect.mapError(toIdStoreError));
    }
  });

  /** The relation between the row with `sourceKey` and `target`; its id is a hash of its type and both keys. */
  const toRelationJson = Effect.fnUntraced(function* (
    { mount, mapping, relation }: Holder,
    sourceKey: RowId.RowKey,
    target: RowId.Decoded,
  ) {
    const identity: Mount.TypeMapping = {
      ...mapping,
      table: relation.typename,
      id: { kind: 'hash', columns: [...mapping.id.columns, ...target.mapping.id.columns] },
    };
    const key = [...sourceKey, ...target.key];
    const toEnd = ({ mount, mapping, key }: RowId.Decoded) =>
      spaceId
        ? Effect.succeed<string>(RowId.address(spaceId, mount, mapping, key))
        : Effect.map(RowId.encode(mount, mapping, key), (entityId): string => EID.make({ entityId }));
    const json: Row.EchoJson = {
      'id': yield* RowId.encode(mount, identity, key),
      '@type': DXN.make(relation.typename, relation.version),
      '@meta': { keys: [{ source: mount.name, id: RowId.foreignId(identity, key) }] },
      [ATTR_RELATION_SOURCE]: yield* toEnd({ mount, mapping, key: sourceKey }),
      [ATTR_RELATION_TARGET]: yield* toEnd(target),
    };
    return json;
  });

  /**
   * The mapped relations that the rows an anchor names by id are an end of, in one page: a source lists the rows a
   * relation comes from, so nothing says where a later page of relations would start.
   */
  const queryRelations = Effect.fnUntraced(function* (clause: QueryAST.QueryRelationClause, limit: number) {
    const ids = namedIds(clause.anchor, spaceId);
    const { resolveId, probes } = yield* resolveIds(ids, undefined);
    const anchors = [...new Set(ids)].flatMap((id) => resolveId(id) ?? []);
    const keysOf = (end: { mount: Mount.Mount; mapping: Mount.TypeMapping } | undefined): RowId.RowKey[] =>
      end ? anchors.filter((row) => isRowOf(row, end.mount, end.mapping)).map(({ key }) => key) : [];

    const holders = findHolders(clause, mounts);
    const asks = holders.flatMap((holder) => {
      const sources = clause.direction === 'incoming' ? [] : keysOf(holder);
      const targets =
        clause.direction === 'outgoing'
          ? []
          : keysOf(Mount.findRefTarget([holder.mount, ...mounts], holder.relation.target));
      return [
        ...(sources.length > 0 ? [{ holder, constrain: { keys: sources }, among: undefined }] : []),
        ...(targets.length > 0
          ? [
              {
                holder,
                constrain: { field: Mount.RELATION_FIELD, keys: targets },
                among: new Set(targets.map(([value]) => String(value))),
              },
            ]
          : []),
      ];
    });
    const outcomes = yield* Effect.forEach(
      asks,
      ({ holder, constrain }) =>
        // The keys are known, so the query names no id.
        ask(holder.leg, { limit, resolveId: () => undefined, constrain }),
      { concurrency: 'unbounded' },
    );
    yield* checkSupported(outcomes, undefined);
    yield* recordIds(outcomes.flatMap(({ page }) => page ?? []));

    const rows: Row.EchoJson[] = [];
    const versions: Row.RowVersion[] = [];
    const seen = new Set<string>();
    let cut = false;
    for (const [index, { page }] of outcomes.entries()) {
      const { holder, among } = asks[index];
      for (const row of page?.answer.rows ?? []) {
        const sourceKey = Row.keyOf(holder.mapping, row);
        for (const target of Row.refTargetsOf([holder.leg.mount, ...mounts], holder.field, row)) {
          // A row names every target of its own, and only those asked for are an end of the anchor.
          if ((among && !among.has(String(target.key[0]))) || !RowId.isAddressable([...sourceKey, ...target.key])) {
            continue;
          }
          const json = yield* toRelationJson(holder, sourceKey, target);
          // A row may name one target twice, and two asks may reach one relation.
          if (seen.has(json.id)) {
            continue;
          }
          if (rows.length >= limit) {
            cut = true;
            continue;
          }
          seen.add(json.id);
          rows.push(json);
          versions.push(Row.versionOf(holder.mount, holder.mapping, row));
        }
      }
    }

    return {
      rows,
      versions,
      sources: statesByMount([
        ...holders.map(({ mount }) => emptyState(mount, 'ok')),
        ...probes.filter(({ state }) => state.state !== 'ok' || state.truncated).map(({ state }) => state),
        ...outcomes.map(({ state, page }) => ({ ...state, truncated: state.truncated || cut || page?.open === true })),
      ]),
    };
  });

  return {
    serves: (query) => {
      const clause = findRelationClause(query);
      if (clause) {
        return selectsByIdAlone(clause.anchor) && findHolders(clause, mounts).length > 0;
      }
      const root = findRoot(query);
      const resolveId: ResolveId = (id) => RowId.decodeInteger(mounts, id);
      return (
        root !== undefined &&
        (filtersById(root.filter) ||
          mounts.some((mount) => (filterMappings(root.filter, { mount, resolveId }) ?? []).length > 0))
      );
    },

    query: Effect.fnUntraced(function* ({ query, cursor: encoded, limit: requestLimit }) {
      const clause = findRelationClause(query);
      if (clause) {
        if (!selectsByIdAlone(clause.anchor)) {
          return yield* new QueryRefusedError({
            reason: 'unsupported',
            message: 'A relation is read from the rows that ids alone name',
          });
        }
        if (encoded !== undefined) {
          return yield* new QueryRefusedError({ reason: 'cursor', message: 'Relations are read in one page' });
        }
        const own = totalLimit(query);
        const most = requestLimit === undefined ? own : Math.min(requestLimit, own ?? requestLimit);
        const asked = Math.max(0, Math.trunc(most ?? Limits.DEFAULT_LIMIT));
        return yield* queryRelations(clause, Math.min(asked, Limits.MAX_PAGE_ROWS));
      }
      // A relation below a clause that is not read through, as `skip`, would be planned as no rows.
      if (findCore(query).type === 'relation') {
        return yield* new QueryRefusedError({
          reason: 'unsupported',
          message: 'A relation is read whole or cut by a limit, and by no other clause',
        });
      }

      const queryHash = yield* hashQuery(query);
      const cursor = encoded === undefined ? undefined : yield* readCursor(encoded, queryHash);
      const { resolveId, probes } = yield* resolveIds(namedIds(query, spaceId), cursor);
      const plan = yield* makePlan(query, mounts, resolveId, isJoinless);

      const positions = new Map(Object.entries(cursor?.positions ?? {}));
      const missing = new Map(Object.entries(cursor?.missing ?? {}));
      if ([...positions.keys()].some((key) => !plan.legs.some((leg) => leg.key === key))) {
        return yield* new QueryRefusedError({ reason: 'cursor', message: 'Cursor names a source the query does not' });
      }
      const legs = cursor ? plan.legs.filter(({ key }) => positions.has(key) || missing.has(key)) : plan.legs;

      const count = cursor?.count ?? 0;
      const total = totalLimit(query);
      const remaining = Math.max(0, (total ?? Number.POSITIVE_INFINITY) - count);
      const requested = Math.max(0, Math.trunc(Math.min(requestLimit ?? total ?? Limits.DEFAULT_LIMIT, remaining)));
      const limit = Math.min(requested, Limits.MAX_PAGE_ROWS);

      const anchor = plan.hop && (yield* readAnchor(plan.hop, cursor, resolveId));
      const outcomes = yield* askAll(legs, cursor, (leg) => ({
        place: positions.get(leg.key),
        limit,
        resolveId,
        constrain: anchor?.constrain(leg),
      }));
      yield* checkSupported(outcomes, cursor);

      const anchors = anchor?.outcomes ?? [];
      const lookups = [...probes, ...anchors];
      const lookupStates = [
        // A probe that succeeds says nothing about the sources of the query.
        ...probes.filter(({ state }) => state.state !== 'ok' || state.truncated),
        ...anchors,
      ].map(({ state }) => state);
      const failures = [...lookups, ...outcomes].filter(({ failure }) => failure !== undefined);
      if (cursor && failures.length > 0) {
        // Rows past a failed source would put its own rows out of order once it answers.
        return {
          rows: [],
          versions: [],
          next: encoded,
          sources: statesByMount([...lookupStates, ...outcomes.map(({ state }) => state)]),
        };
      }

      const pages = outcomes.flatMap(({ page }) => page ?? []);
      yield* recordIds([...lookups.flatMap(({ page }) => page ?? []), ...pages]);
      const { taken, full } = merge(pages, limit);

      for (const { leg, failure } of failures) {
        if (failure) {
          missing.set(leg.key, failure);
        }
      }
      for (const { leg, page } of outcomes) {
        if (missing.has(leg.key)) {
          continue;
        }
        if (!page || !hasMore(page)) {
          positions.set(leg.key, DONE);
        } else if (page.taken > 0) {
          positions.set(leg.key, page.positions[page.taken - 1]);
        } else if (!positions.has(leg.key)) {
          positions.set(leg.key, START);
        }
      }
      const next =
        pages.some(hasMore) && taken.length < remaining
          ? yield* encodeCursor({
              queryHash,
              count: count + taken.length,
              positions: Object.fromEntries(positions),
              missing: Object.fromEntries(missing),
            }).pipe(Effect.orDie)
          : undefined;

      const totals = outcomes.flatMap(({ page }) => page?.answer.total ?? []);
      // A lookup that is cut leaves out keys, and so rows that the sources did not count.
      const isCounted =
        totals.length > 0 &&
        totals.length === outcomes.length &&
        lookupStates.every(({ state, truncated }) => state === 'ok' && !truncated);

      const unlimited = requestLimit === undefined && total === undefined;
      const capped = full || requested > limit;
      return {
        ...toRows(taken),
        ...(next !== undefined && { next }),
        ...(isCounted && { total: totals.reduce((sum, matched) => sum + matched, 0) }),
        sources: statesByMount([
          ...lookupStates,
          ...outcomes.map(({ state, page }) => ({
            ...state,
            truncated: state.truncated || ((unlimited || capped) && page !== undefined && hasMore(page)),
          })),
        ]),
      };
    }),

    read: Effect.fnUntraced(function* (addresses, { detail } = {}) {
      const named = new Map<string, { leg: Leg; keys: RowId.RowKey[] }>();
      for (const address of new Set(addresses)) {
        const row = spaceId && RowId.decodeAddress(mounts, spaceId, address);
        if (row) {
          const { mount, mapping, key } = row;
          const name = legKey(mount, mapping);
          const table = named.get(name) ?? { leg: { key: name, mount, mapping, query: selectType(mapping) }, keys: [] };
          table.keys.push(key);
          named.set(name, table);
        }
      }

      const tables = [...named.values()]
        .sort((left, right) => compareLegs(left.leg, right.leg))
        .map(({ leg, keys }) => {
          const { maxKeys = Number.POSITIVE_INFINITY } = findAdapter(leg.mount)?.limits() ?? {};
          return { leg, keys: keys.slice(0, Math.min(maxKeys, Limits.MAX_PAGE_ROWS)), total: keys.length };
        });
      const outcomes = yield* Effect.forEach(
        tables,
        ({ leg, keys }) =>
          ask(leg, {
            limit: PROBE_LIMIT,
            // The query names no id, as the keys are known.
            resolveId: () => undefined,
            constrain: { keys },
            detail,
          }),
        { concurrency: 'unbounded' },
      );
      yield* checkSupported(outcomes, undefined);
      // Rows in no order need not wait for those a source left out.
      const pages = outcomes.flatMap(({ page }) => (page ? { ...page, open: false } : []));
      yield* recordIds(pages);
      const { taken } = merge(pages, Number.POSITIVE_INFINITY);
      const cut = new Set(pages.filter(hasMore).map(({ leg }) => leg));
      return {
        ...toRows(taken),
        sources: statesByMount(
          outcomes.map(({ leg, state }, index) => ({
            ...state,
            truncated: state.truncated || tables[index].keys.length < tables[index].total || cut.has(leg),
          })),
        ),
      };
    }),
  };
};

const toIdStoreError = (cause: SqlError.SqlError) => new IdStoreError({ message: cause.message, cause });

/** Fails when no source that was reached can translate the query, or when a cursor asks for what one cannot. */
const checkSupported = (
  outcomes: readonly Outcome[],
  cursor: Cursor | undefined,
): Effect.Effect<void, QueryRefusedError> => {
  const reached = outcomes.filter(({ state }) => state.state !== 'unreachable');
  const refused = reached.flatMap(({ unsupported }) => unsupported ?? []);
  // A source that answered the first page supports the query, so on a later one the cursor is at fault.
  return refused.length > 0 && (cursor || refused.length === reached.length)
    ? Effect.fail(new QueryRefusedError({ reason: cursor ? 'cursor' : 'unsupported', message: refused[0] }))
    : Effect.void;
};

/** Whether a position starts with values for `order`; what follows them is for its own source to check. */
const fitsOrder = (position: Position, order: SourceAdapter.SourceAnswer['order']): boolean =>
  position.length >= order.length &&
  order.every(({ integer }, slot) => {
    const value = position[slot];
    return !integer || value === null || typeof value === 'bigint' || /^-?\d+$/.test(String(value));
  });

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
    // Relations are held by the space, not by a source, so the space answers a traversal over them.
    case 'relation':
    case 'relation-traversal':
      return undefined;
    case 'reference-traversal':
    case 'incoming-references':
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

/** The relation clause of a query that only scopes and cuts it; a filter or an order over relations is not translated. */
const findRelationClause = (query: QueryAST.Query): QueryAST.QueryRelationClause | undefined => {
  switch (query.type) {
    case 'limit':
    case 'options':
    case 'from':
      return findRelationClause(query.query);
    case 'relation':
      return query;
    default:
      return undefined;
  }
};

/** The mapped relations a clause asks for: those of its type, or all when it names none. */
const findHolders = ({ filter }: QueryAST.QueryRelationClause, mounts: readonly Mount.Mount[]): Holder[] => {
  // No column is mapped onto a property of a relation, so a filter on one matches none.
  if (filter && (filter.type !== 'object' || Object.keys(filter.props).length > 0 || (filter.id?.length ?? 0) > 0)) {
    return [];
  }
  const typename = filter?.typename ?? null;
  return mounts.flatMap((mount) =>
    mount.types.flatMap((mapping) =>
      (mapping.relations ?? [])
        .filter((relation) => typename === null || matchesType(relation, typename))
        .map((relation): Holder => {
          const field = Mount.relationRef(relation);
          const asked = { ...mapping, fields: [...mapping.fields, field] };
          return {
            mount,
            mapping,
            relation,
            field,
            leg: {
              key: `relation:${legKey(mount, mapping)}:${relation.typename}`,
              mount: { ...mount, types: mount.types.map((type) => (type === mapping ? asked : type)) },
              mapping: asked,
              query: selectType(mapping),
            },
          };
        }),
    ),
  );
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

/** Whether a query selects rows by id and nothing else: an anchor's other filters and its window are not applied. */
const selectsByIdAlone = (query: QueryAST.Query): boolean => {
  switch (query.type) {
    case 'options':
    case 'from':
      return selectsByIdAlone(query.query);
    case 'select': {
      const { filter } = query;
      return (
        filter.type === 'object' &&
        filter.typename === null &&
        (filter.id?.length ?? 0) > 0 &&
        Object.keys(filter.props).length === 0
      );
    }
    default:
      return false;
  }
};

const legKey = (mount: Mount.Mount, mapping: Mount.TypeMapping): string => `${mount.name}/${mapping.table}`;

/** A cursor tells the anchor of a hop from a leg over the same table. */
const toAnchor = (leg: Leg): Leg => ({ ...leg, key: `anchor:${leg.key}` });

/** The order that breaks ties between the rows of two legs, which must be the same on every page. */
const compareLegs = (left: Leg, right: Leg): number =>
  compareText(left.mount.name, right.mount.name) || compareText(left.mapping.table, right.mapping.table);

const compareText = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const selectType = ({ typename, version }: Mount.TypeMapping): QueryAST.QuerySelectClause => ({
  type: 'select',
  filter: { type: 'object', typename: DXN.make(typename, version), props: {} },
});

/** Which sources to ask, and what; a traversal is left to a source that holds both of its ends, when it can answer alone. */
const makePlan = (
  query: QueryAST.Query,
  mounts: readonly Mount.Mount[],
  resolveId: ResolveId,
  isJoinless: (mount: Mount.Mount) => boolean,
): Effect.Effect<Plan, QueryRefusedError> =>
  Effect.gen(function* () {
    const traversal = findCore(query);
    if (traversal.type !== 'reference-traversal' && traversal.type !== 'incoming-references') {
      return { legs: route(query, mounts, resolveId) };
    }

    const { legs: anchors, hop } = yield* makePlan(traversal.anchor, mounts, resolveId, isJoinless);
    const links = findLinks(traversal, anchors, mounts);
    const crosses = links.some(({ anchor, target }) => anchor.mount.name !== target.mount.name);
    if (hop) {
      return yield* crosses && hop.crosses
        ? new QueryRefusedError({ reason: 'hops', message: 'Query crosses sources more than once' })
        : new QueryRefusedError({
            reason: 'unsupported',
            message: `Query clause is not supported after a traversal joined across sources: ${traversal.type}`,
          });
    }

    // Each source would apply the limit to its own anchors alone; a skip does count per source.
    const shared =
      links.length > 0 &&
      totalLimit(traversal.anchor) !== undefined &&
      anchors.some(({ mount }) => mount.name !== anchors[0].mount.name);
    // A source that follows no ref has its two types joined here, as two sources are.
    const joined = crosses || links.some(({ anchor }) => isJoinless(anchor.mount));
    if (!joined && !shared) {
      // With no link at all, the source says what is wrong with the traversal.
      const linked = anchors.filter((leg) => links.length === 0 || links.some(({ anchor }) => anchor === leg));
      return {
        legs: linked
          .filter((leg, index) => linked.findIndex(({ mount }) => mount.name === leg.mount.name) === index)
          .map((leg) => ({
            ...leg,
            mapping: links.find(({ anchor }) => anchor === leg)?.target.mapping ?? leg.mapping,
            query,
          })),
      };
    }

    const targets = new Map<string, Link>();
    for (const link of links) {
      const key = legKey(link.target.mount, link.target.mapping);
      const other = targets.get(key);
      if (traversal.type === 'incoming-references' && other && other.field.field !== link.field.field) {
        return yield* new QueryRefusedError({
          reason: 'unsupported',
          message: `Query must name one ref property of ${link.target.mapping.typename} to cross sources`,
        });
      }
      targets.set(key, link);
    }
    return {
      legs: Array.from(targets, ([key, { target }]): Leg => ({
        key,
        ...target,
        query: replaceCore(query, () => selectType(target.mapping)),
      })).sort(compareLegs),
      hop: {
        traversal,
        crosses,
        links: links.map((link) => ({ ...link, anchor: toAnchor(link.anchor) })),
        // A window counts the rows of every anchor, while without one an anchor no ref names adds nothing.
        anchors: anchors
          .filter((leg) => totalLimit(traversal.anchor) !== undefined || links.some(({ anchor }) => anchor === leg))
          .map(toAnchor),
      },
    };
  });

/** The refs a traversal follows from the rows of `anchors`. */
const findLinks = (traversal: Traversal, anchors: readonly Leg[], mounts: readonly Mount.Mount[]): Link[] =>
  anchors.flatMap((anchor): Link[] => {
    if (traversal.type === 'reference-traversal') {
      const field = anchor.mapping.fields.find((candidate) => candidate.field === traversal.property);
      const target = field?.kind === 'ref' && Mount.findRefTarget([anchor.mount, ...mounts], field.target);
      return field?.kind === 'ref' && target ? [{ anchor, target, field }] : [];
    }
    const { property, typename } = traversal;
    return mounts.flatMap((mount) =>
      mount.types
        .filter((mapping) => typename === null || matchesType(mapping, typename))
        .flatMap((mapping) =>
          mapping.fields
            .filter((field) => field.kind === 'ref')
            .filter((field) => {
              const target = Mount.findRefTarget([mount, ...mounts], field.target);
              return (
                (property === null || field.field === property) &&
                target?.mount.name === anchor.mount.name &&
                target.mapping.typename === anchor.mapping.typename
              );
            })
            .map((field) => ({ anchor, target: { mount, mapping }, field })),
        ),
    );
  });

/** One leg per mapped type a query selects, since an adapter reads one table per query. */
const route = (query: QueryAST.Query, mounts: readonly Mount.Mount[], resolveId: ResolveId): Leg[] => {
  const root = findRoot(query);
  if (!root) {
    return [];
  }
  return mounts
    .flatMap((mount) => {
      const mappings = filterMappings(root.filter, { mount, resolveId }) ?? [];
      return mappings.map((mapping): Leg => ({
        key: legKey(mount, mapping),
        mount,
        mapping,
        query: mappings.length === 1 ? query : narrow(query, mapping),
      }));
    })
    .sort(compareLegs);
};

/** The part of a query that selects rows of `mapping`. */
const narrow = (query: QueryAST.Query, mapping: Mount.TypeMapping): QueryAST.Query =>
  replaceCore(query, (core) =>
    core.type === 'select'
      ? { ...core, filter: { type: 'and', filters: [selectType(mapping).filter, core.filter] } }
      : core,
  );

/** The clause a query's rows come from, below those that filter, order and cut them. */
const findCore = (query: QueryAST.Query): QueryAST.Query => {
  switch (query.type) {
    case 'filter':
      return findCore(query.selection);
    case 'order':
    case 'limit':
    case 'skip':
    case 'options':
    case 'aggregate':
    case 'from':
      return findCore(query.query);
    default:
      return query;
  }
};

const replaceCore = (query: QueryAST.Query, replace: (core: QueryAST.Query) => QueryAST.Query): QueryAST.Query => {
  switch (query.type) {
    case 'filter':
      return { ...query, selection: replaceCore(query.selection, replace) };
    case 'order':
    case 'limit':
    case 'skip':
    case 'options':
    case 'aggregate':
    case 'from':
      return { ...query, query: replaceCore(query.query, replace) };
    default:
      return replace(query);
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

/** The rows a query's own `skip` clauses leave out of each source. */
const totalSkip = (query: QueryAST.Query): number => {
  switch (query.type) {
    case 'skip':
      return totalSkip(query.query) + Math.max(0, Math.trunc(query.skip));
    case 'filter':
      return totalSkip(query.selection);
    case 'order':
    case 'limit':
    case 'options':
    case 'from':
      return totalSkip(query.query);
    default:
      return 0;
  }
};

const toPage = (
  leg: Leg,
  answer: SourceAdapter.SourceAnswer,
  limit: number,
): Effect.Effect<Page, SourceAdapter.SourceError> => {
  const positions = answer.positions.filter((position) => isPosition(position));
  if (positions.length < answer.positions.length) {
    return Effect.fail(
      new SourceAdapter.SourceError({ mount: leg.mount.name, message: 'A sort value does not fit in a cursor' }),
    );
  }
  // The key values that end a position only tell rows of one table apart.
  const terms = answer.order.slice(0, answer.order.length - answer.mapping.id.columns.length);
  return Effect.succeed({
    leg,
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
const merge = (pages: readonly Page[], limit: number): { taken: Taken[]; full: boolean } => {
  const encoder = new TextEncoder();
  const taken: Taken[] = [];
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
    if (bytes > Limits.MAX_PAGE_BYTES && taken.length > 0) {
      return { taken, full: true };
    }
    taken.push({ page, index: page.taken });
    page.taken++;
  }
  return { taken, full: false };
};

const toRows = (taken: readonly Taken[]): Pick<QueryAnswer, 'rows' | 'versions'> => ({
  rows: taken.map(({ page, index }) => page.answer.objects[index]),
  versions: taken.map(({ page: { leg, answer }, index }) =>
    Row.versionOf(leg.mount, answer.mapping, answer.rows[index]),
  ),
});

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

const emptyState = ({ name }: Mount.Mount, state: SourceAdapter.SourceState['state']): SourceAdapter.SourceState => ({
  mount: name,
  state,
  truncated: false,
  scan: false,
  sourceOrder: false,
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
            sourceOrder: other.sourceOrder || state.sourceOrder,
            sqlMs: other.sqlMs + state.sqlMs,
          }
        : state,
    );
  }
  return [...byMount.values()].sort((left, right) => compareText(left.mount, right.mount));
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
