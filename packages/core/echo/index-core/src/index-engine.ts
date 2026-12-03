//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { type Context } from '@dxos/context';
import { Feed, Type } from '@dxos/echo';
import { ATTR_DELETED, ATTR_META, ATTR_RELATION_SOURCE, ATTR_TYPE } from '@dxos/echo/internal';
import * as SpanAttributes from '@dxos/effect/SpanAttributes';
import { invariant } from '@dxos/invariant';
import { DXN, type EntityId, type SpaceId, type URI } from '@dxos/keys';
import * as SqlMigrations from '@dxos/sql-sqlite/SqlMigrations';

import { ConvergenceKeyIntentStore } from './convergence-key-intent-store.ts';
import { type DataSourceCursor, type IndexDataSource } from './data-source.ts';
import { FeedOptionsIntentStore } from './feed-options-intent-store.ts';
import { type IndexCursor, IndexTracker } from './index-tracker.ts';
import { IndexedObjectSource } from './indexed-object-source.ts';
import { type ConvergenceKeyIntent, type FeedOptionsIntent } from './indexer-intent.ts';
import {
  ActivityIndex,
  type ActivityQuery,
  type ActivityRow,
  type EntityMeta,
  EntityMetaIndex,
  FtsIndex,
  type FtsQuery,
  type FtsQueryResult,
  type Index,
  type IndexerObject,
  ObjectSnapshotIndex,
  type QueueRef,
  type QueueWindow,
  type Referrer,
  ReverseRefIndex,
  type ReverseRefQuery,
} from './indexes/index.ts';
import * as ActivityMigrations from './migrations/activity/index.ts';
import * as ConvergenceKeyIntentMigrations from './migrations/convergence-key-intents/index.ts';
import * as EntityMetaMigrations from './migrations/entity-meta/index.ts';
import * as FeedOptionsIntentMigrations from './migrations/feed-options-intents/index.ts';
import * as FtsMigrations from './migrations/fts/index.ts';
import * as ObjectSnapshotMigrations from './migrations/object-snapshot/index.ts';
import * as ReverseRefMigrations from './migrations/reverse-ref/index.ts';
import * as TrackerMigrations from './migrations/tracker/index.ts';
import { isUnauthorizedFunctionError } from './utils.ts';

/**
 * Result of a single indexing pass over a data source.
 * Carries enough metadata for callers to build targeted invalidation hints.
 */
export type IndexingResult = {
  updated: number;
  done: boolean;
  /**
   * Every change the sources held when the pass read them is now indexed. Unlike `done`, it holds for
   * a pass that indexed something, so writes arriving faster than passes complete can still settle a
   * caller waiting for the writes it made — `done` needs an empty batch, which such a stream never
   * leaves.
   */
  drained: boolean;
  /** Indexed entries whose source moved on, left for a later pass, when the pass counted them; see {@link IndexDataSource.getChangedObjects}. */
  catchUp?: number;
  spaces: ReadonlySet<SpaceId>;
  queues: ReadonlySet<EntityId>;
  documents: ReadonlySet<string>;
  types: ReadonlySet<string>;
  objects: ReadonlySet<EntityId>;
};

type MutableIndexingResult = {
  updated: number;
  done: boolean;
  drained: boolean;
  catchUp?: number;
  spaces: Set<SpaceId>;
  queues: Set<EntityId>;
  documents: Set<string>;
  types: Set<string>;
  objects: Set<EntityId>;
};

const makeEmptyIndexingResult = (): MutableIndexingResult => ({
  updated: 0,
  done: true,
  drained: true,
  spaces: new Set(),
  queues: new Set(),
  documents: new Set(),
  types: new Set(),
  objects: new Set(),
});

const accumulateIndexingResult = (acc: MutableIndexingResult, objects: readonly IndexerObject[]) => {
  for (const obj of objects) {
    acc.spaces.add(obj.spaceId);
    if (obj.queueId) {
      acc.queues.add(obj.queueId);
    }
    if (obj.documentId) {
      acc.documents.add(obj.documentId);
    }
    const t = (obj.data as Record<string, unknown>)[ATTR_TYPE];
    if (t) {
      acc.types.add(String(t));
    }
    if (obj.data.id) {
      acc.objects.add(obj.data.id as EntityId);
    }
  }
};

/**
 * Bounds on one index write transaction. Queries share the database connection the index writes
 * through, so a query arriving mid-pass waits behind at most one of these.
 */
export type IndexTransactionLimits = {
  /** Objects one transaction writes at most. */
  maxObjects: number;
  /** Elapsed time (ms) after which a transaction commits what it has written. */
  maxDurationMs: number;
};

const DEFAULT_INDEX_TRANSACTION_LIMITS: IndexTransactionLimits = { maxObjects: 250, maxDurationMs: 50 };

/** Objects handed to each index per call; the time limit is checked between calls, and the indexes batch statements within one. */
const TRANSACTION_SLICE = 25;

export type IndexEngineOptions = {
  transactionLimits?: Partial<IndexTransactionLimits>;
  /** Runs between two transactions of one batch, while the engine holds no connection, so other work can use it. */
  yieldBetweenTransactions?: () => Promise<void>;
};

/** A batch cursor and the position of the last batch object it covers, the object it commits with. */
type PlacedCursor = { cursor: DataSourceCursor; lastObject: number };

/**
 * Commits a document's cursor with its last object, so a batch cut short between transactions never
 * marks a document indexed while some of its objects are unwritten. A cursor no object maps to (a
 * feed namespace, the secondary source's counter) commits with the batch's last object.
 */
const placeCursors = (objects: readonly IndexerObject[], cursors: readonly DataSourceCursor[]): PlacedCursor[] => {
  const lastObjectByDocument = new Map<string, number>();
  objects.forEach((obj, position) => {
    if (obj.documentId) {
      lastObjectByDocument.set(obj.documentId, position);
    }
  });
  return cursors.map((cursor) => ({
    cursor,
    lastObject:
      (cursor.resourceId === null ? undefined : lastObjectByDocument.get(cursor.resourceId)) ?? objects.length - 1,
  }));
};

/**
 * The convergence key an indexed object contributes to the merge trigger, if any.
 *
 * Queue (feed) entities are out of merge scope — they have no automerge document to merge — and
 * relations are excluded: they are not merge subjects (endpoints would not be reconciled). The
 * empty string is not a key; grouping on it would merge unrelated entities.
 */
const convergenceKeyOf = (obj: IndexerObject): string | undefined => {
  if (!obj.documentId || (obj.data as Record<string, unknown>)[ATTR_RELATION_SOURCE] !== undefined) {
    return undefined;
  }
  const convergenceKey = (obj.data[ATTR_META] as { convergenceKey?: string } | undefined)?.convergenceKey;
  return typeof convergenceKey === 'string' && convergenceKey.length > 0 ? convergenceKey : undefined;
};

/** Convergence keys carried by `objects`, once per space. */
const convergenceKeyIntents = (objects: readonly IndexerObject[]): ConvergenceKeyIntent[] => {
  const intents: ConvergenceKeyIntent[] = [];
  const seen = new Set<string>();
  for (const obj of objects) {
    const convergenceKey = convergenceKeyOf(obj);
    if (convergenceKey !== undefined) {
      const composite = JSON.stringify([obj.spaceId, convergenceKey]);
      if (!seen.has(composite)) {
        seen.add(composite);
        intents.push({ kind: 'convergence-key', spaceId: obj.spaceId, convergenceKey });
      }
    }
  }
  return intents;
};

const FEED_TYPENAME = Type.getTypename(Feed.Feed);

const DEFAULT_FEED_NAMESPACE = 'data';

/** One options field of a Feed object, or absent when the object holds none or an invalid one. */
const decodeOption = <T>(schema: Schema.Decoder<T>, value: unknown, onInvalid: () => void): T | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const decoded = Schema.decodeUnknownOption(schema)(value);
  if (Option.isNone(decoded)) {
    onInvalid();
  }
  return Option.getOrUndefined(decoded);
};

/**
 * Feed-options intents for the live Feed objects among `objects`, with the ids of those whose
 * options were partly invalid. Feed items (`queueId` set) are out of scope: a Feed object nested in
 * a feed names no feed of the space's store.
 */
const feedOptionsIntents = (
  objects: readonly IndexerObject[],
): { intents: FeedOptionsIntent[]; invalid: { spaceId: SpaceId; feedId: string }[] } => {
  const intents: FeedOptionsIntent[] = [];
  const invalid: { spaceId: SpaceId; feedId: string }[] = [];
  for (const obj of objects) {
    const data = obj.data;
    const type = data[ATTR_TYPE];
    if (
      !obj.documentId ||
      data[ATTR_DELETED] === true ||
      typeof type !== 'string' ||
      !DXN.isDXN(type) ||
      DXN.getName(type) !== FEED_TYPENAME
    ) {
      continue;
    }
    const feedId = obj.data.id;
    let isValid = true;
    const markInvalid = () => {
      isValid = false;
    };
    const indexing = decodeOption(Feed.IndexingOptions, data.indexing, markInvalid);
    const retention = decodeOption(Feed.RetentionOptions, data.retention, markInvalid);
    if (!isValid) {
      invalid.push({ spaceId: obj.spaceId, feedId });
    }
    intents.push({
      kind: 'feed-options',
      spaceId: obj.spaceId,
      feedId,
      // Replicated data may carry any string; only a namespace the Feed schema admits names a feed's storage.
      namespace: Option.getOrElse(
        Schema.decodeUnknownOption(Feed.Namespace)(data.namespace),
        () => DEFAULT_FEED_NAMESPACE,
      ),
      options: {
        ...(indexing !== undefined ? { indexing } : {}),
        ...(retention !== undefined ? { retention } : {}),
      },
    });
  }
  return { intents, invalid };
};

/** Name every index tracks its cursor under; a new name retires the old cursor and rebuilds. */
const INDEX_NAMES = {
  objectSnapshot: 'objectSnapshot',
  // Bumped for `propPathNormalized`, which the compiled query path matches reference paths on.
  reverseRef: 'reverseRef3',
  fts: 'fts7',
  activity: 'activity',
} as const;

/** `json_type(x, path)`, which the compiled query path relies on, returns NULL for a missing path only from here. */
const MIN_SQLITE_VERSION = [3, 45, 0] as const;

const compareVersions = (version: string, minimum: readonly number[]): number => {
  const parts = version.split('.').map((part) => Number.parseInt(part, 10));
  for (let index = 0; index < minimum.length; index++) {
    const actual = parts[index] ?? 0;
    if (actual !== minimum[index]) {
      return actual < minimum[index] ? -1 : 1;
    }
  }
  return 0;
};

const movedCursors = (
  sourceName: string,
  previous: readonly IndexCursor[],
  updated: readonly DataSourceCursor[],
): DataSourceCursor[] => {
  if (updated.length === 0) {
    return [];
  }
  const positions = new Map(
    previous
      .filter((cursor) => cursor.sourceName === sourceName)
      .map((cursor) => [`${cursor.spaceId}/${cursor.resourceId}`, cursor.cursor]),
  );
  return updated.filter((cursor) => positions.get(`${cursor.spaceId}/${cursor.resourceId}`) !== cursor.cursor);
};

/** Whether two indexes stand at the same position on every resource, and so would read the same batch. */
const samePositions = (left: readonly IndexCursor[], right: readonly IndexCursor[]): boolean => {
  if (left.length !== right.length) {
    return false;
  }
  const positions = new Map(left.map((cursor) => [`${cursor.spaceId}/${cursor.resourceId}`, cursor.cursor]));
  return right.every((cursor) => positions.get(`${cursor.spaceId}/${cursor.resourceId}`) === cursor.cursor);
};

/** One index a batch is written into, under the name its cursor is tracked by. */
type IndexLeg = { index: Index; indexName: string };

export class IndexEngine {
  /** Indexes every source object passes through, under the names their cursors are tracked by. */
  static readonly primaryIndexNames: readonly string[] = [INDEX_NAMES.objectSnapshot, INDEX_NAMES.reverseRef];

  readonly #sql: SqlClient.SqlClient;

  // The engine owns its stores outright; a caller that wants to read one constructs its own
  // against the same client.
  readonly #tracker: IndexTracker;
  readonly #objectMetaIndex: EntityMetaIndex;
  readonly #ftsIndex: FtsIndex;
  readonly #objectSnapshotIndex: ObjectSnapshotIndex;
  readonly #reverseRefIndex: ReverseRefIndex;
  readonly #activityIndex: ActivityIndex;
  readonly #convergenceKeyIntents: ConvergenceKeyIntentStore;
  readonly #feedOptionsIntents: FeedOptionsIntentStore;
  readonly #indexedObjectSource: IndexedObjectSource;
  readonly #transactionLimits: IndexTransactionLimits;
  readonly #yieldBetweenTransactions: (() => Promise<void>) | undefined;

  constructor(sql: SqlClient.SqlClient, options: IndexEngineOptions = {}) {
    this.#transactionLimits = { ...DEFAULT_INDEX_TRANSACTION_LIMITS, ...options.transactionLimits };
    invariant(
      Number.isInteger(this.#transactionLimits.maxObjects) && this.#transactionLimits.maxObjects > 0,
      'maxObjects must be a positive integer',
    );
    this.#yieldBetweenTransactions = options.yieldBetweenTransactions;
    this.#sql = sql;
    this.#tracker = new IndexTracker(sql);
    this.#objectMetaIndex = new EntityMetaIndex(sql);
    this.#ftsIndex = new FtsIndex(sql);
    this.#objectSnapshotIndex = new ObjectSnapshotIndex(sql);
    this.#reverseRefIndex = new ReverseRefIndex(sql);
    this.#activityIndex = new ActivityIndex(sql);
    this.#convergenceKeyIntents = new ConvergenceKeyIntentStore(sql);
    this.#feedOptionsIntents = new FeedOptionsIntentStore(sql);
    this.#indexedObjectSource = new IndexedObjectSource(this.#objectSnapshotIndex);
  }

  /** Applies every store's pending migrations; `onProgress` receives the running count applied. */
  migrate(opts: { onProgress?: (applied: number) => void } = {}) {
    return Effect.gen({ self: this }, function* () {
      const sql = yield* SqlClient.SqlClient;
      const version = yield* sql<{ version: string }>`SELECT sqlite_version() AS version`.pipe(
        Effect.map(([row]) => row.version),
        // Durable Object SQLite denies `sqlite_version()`, and its bundled SQLite is well past the minimum.
        Effect.catchIf(isUnauthorizedFunctionError, () => Effect.succeed(undefined)),
      );
      if (version !== undefined && compareVersions(version, MIN_SQLITE_VERSION) < 0) {
        return yield* Effect.die(
          new Error(`SQLite ${version} is below the ${MIN_SQLITE_VERSION.join('.')} the index requires`),
        );
      }
      let applied = 0;
      for (const { migrations, table, migrate } of this.#stores()) {
        const pending = opts.onProgress ? (yield* SqlMigrations.pending(migrations, table)).length : 0;
        yield* migrate();
        if (pending > 0) {
          applied += pending;
          opts.onProgress?.(applied);
        }
      }
    });
  }

  /**
   * How many index migrations {@link migrate} would apply. Read before migrating, so a host can say
   * an upgrade is about to rewrite the index rather than appear to hang.
   */
  pendingMigrations(): Effect.Effect<number, SqlError.SqlError, SqlClient.SqlClient> {
    return Effect.gen({ self: this }, function* () {
      let count = 0;
      for (const { migrations, table } of this.#stores()) {
        count += (yield* SqlMigrations.pending(migrations, table)).length;
      }
      return count;
    });
  }

  #stores() {
    return [
      { ...TrackerMigrations, migrate: () => this.#tracker.migrate() },
      { ...EntityMetaMigrations, migrate: () => this.#objectMetaIndex.migrate() },
      { ...FtsMigrations, migrate: () => this.#ftsIndex.migrate() },
      { ...ObjectSnapshotMigrations, migrate: () => this.#objectSnapshotIndex.migrate() },
      { ...ReverseRefMigrations, migrate: () => this.#reverseRefIndex.migrate() },
      { ...ActivityMigrations, migrate: () => this.#activityIndex.migrate() },
      { ...ConvergenceKeyIntentMigrations, migrate: () => this.#convergenceKeyIntents.migrate() },
      { ...FeedOptionsIntentMigrations, migrate: () => this.#feedOptionsIntents.migrate() },
    ].map(({ MIGRATIONS, MIGRATIONS_TABLE, migrate }) => ({
      migrations: MIGRATIONS,
      table: MIGRATIONS_TABLE,
      migrate,
    }));
  }

  /**
   * Query text index and return full object metadata with rank.
   *
   * Reads the index as it stands: this is a query, not an indexing pass. A caller that has just
   * written and needs its own write matched drains first, via `Database.flush({ secondaryIndexes:
   * true })`.
   */
  queryText(query: FtsQuery): Effect.Effect<readonly FtsQueryResult[], SqlError.SqlError> {
    return this.#ftsIndex.query(query);
  }

  queryReverseRef(query: ReverseRefQuery) {
    // TODO(mykola): Join with metadata table here.
    return this.#reverseRefIndex.query(query);
  }

  queryActivity(query: ActivityQuery): Effect.Effect<readonly ActivityRow[], SqlError.SqlError> {
    return this.#activityIndex.query(query);
  }

  /**
   * Referrers of one target in one space, joined to the object metadata for the referrer's
   * document (see {@link ReverseRefIndex.queryReferrers}).
   */
  queryReferrers(spaceId: SpaceId, targetDXN: URI.URI): Effect.Effect<readonly Referrer[], SqlError.SqlError> {
    return this.#reverseRefIndex.queryReferrers({ spaceId, targetDXN });
  }

  queryAll(query: {
    spaceIds: readonly SpaceId[];
    includeAllQueues?: boolean;
    queues?: readonly QueueRef[] | null;
    window?: QueueWindow;
  }): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.queryAll(query);
  }

  /**
   * True once every `objectMeta` row in scope has a snapshot: rows of `spaceIds` (every space when
   * omitted), and feed rows only when `feeds` is not false.
   *
   * `objectSnapshot` is filled by the indexing pass, so a database that predates it holds rows
   * without one, and the store fills over several passes after upgrade. The compiled query path
   * reads that store directly instead of loading documents, so until it is complete a query there
   * would silently return fewer objects than exist — not stale data, missing data. The query
   * service gates a compiled query's first execution on this for the rows the query can read, and
   * caches `true` once seen, since it never goes back to false. The in-memory path loads documents
   * itself and is not gated.
   */
  hasCompleteSnapshots(
    opts: { spaceIds?: readonly SpaceId[]; feeds?: boolean } = {},
  ): Effect.Effect<boolean, SqlError.SqlError, SqlClient.SqlClient> {
    return this.#objectSnapshotIndex.countMissingSnapshots(opts).pipe(Effect.map((missing) => missing === 0));
  }

  /**
   * Query snapshots by recordIds.
   * Used to load queue objects from indexed snapshots.
   */
  querySnapshotsJSON(recordIds: number[]) {
    return this.#objectSnapshotIndex.querySnapshotsJSON(recordIds);
  }

  /** Each document object's JSON text with its version and backing heads; see {@link ObjectSnapshotIndex.querySnapshots}. */
  querySnapshots(recordIds: readonly number[]) {
    return this.#objectSnapshotIndex.querySnapshots(recordIds);
  }

  /** Each document object's JSON text with the heads it was read at, and stored bytes; see {@link ObjectSnapshotIndex.queryBackings}. */
  queryBackings(recordIds: readonly number[]) {
    return this.#objectSnapshotIndex.queryBackings(recordIds);
  }

  /**
   * Indexes one batch into every secondary index — those sourced from the index itself rather than
   * from automerge or a feed (see {@link IndexedObjectSource}). `done` reports an empty batch, so a
   * caller wanting the whole backlog loops until it is set, exactly as with {@link update}.
   *
   * A batch defaults to one transaction's worth of objects, so the source's counter cursor advances
   * with every transaction and a caller can yield between batches.
   */
  updateSecondaryIndexes(ctx: Context, opts?: { limit?: number }): Effect.Effect<IndexingResult, SqlError.SqlError> {
    return Effect.gen({ self: this }, function* () {
      const result = makeEmptyIndexingResult();
      const cursors = yield* this.#tracker.queryCursorsBySource({ sourceName: this.#indexedObjectSource.sourceName });

      const { updated, done, drained, objects } = yield* this.#update(
        ctx,
        [{ index: this.#ftsIndex, indexName: INDEX_NAMES.fts }],
        this.#indexedObjectSource,
        {
          spaceId: null,
          limit: opts?.limit ?? this.#transactionLimits.maxObjects,
          cursors: cursors.get(INDEX_NAMES.fts) ?? [],
        },
      );
      result.updated += updated;
      result.done = result.done && done;
      result.drained = result.drained && drained;
      accumulateIndexingResult(result, objects);

      return result as IndexingResult;
    }).pipe(Effect.withSpan('IndexEngine.updateSecondaryIndexes'));
  }

  /** How many objects {@link updateSecondaryIndexes} has yet to index. */
  countSecondaryBacklog(): Effect.Effect<number, SqlError.SqlError> {
    return Effect.gen({ self: this }, function* () {
      const cursors = yield* this.#tracker.queryCursorsBySource({ sourceName: this.#indexedObjectSource.sourceName });
      return yield* this.#indexedObjectSource.countChangedObjects(cursors.get(INDEX_NAMES.fts) ?? []);
    });
  }

  /**
   * Live rows carrying any of the given convergence keys in one space — the detection point-lookup
   * for convergence-key merging.
   */
  queryByConvergenceKeys(
    spaceId: SpaceId,
    convergenceKeys: readonly string[],
  ): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.queryByConvergenceKeys(spaceId, convergenceKeys);
  }

  /**
   * Pending convergence-key merge intents (see {@link ConvergenceKeyIntentStore.record}).
   */
  takeConvergenceKeyIntents(): Effect.Effect<{ maxId: number; intents: Map<SpaceId, Set<string>> }, SqlError.SqlError> {
    return this.#convergenceKeyIntents.take();
  }

  /**
   * Clear a serviced convergence-key intent up to the id returned by {@link takeConvergenceKeyIntents}.
   */
  clearConvergenceKeyIntents(
    spaceId: SpaceId,
    convergenceKey: string,
    upToId: number,
  ): Effect.Effect<void, SqlError.SqlError> {
    return this.#convergenceKeyIntents.clear(spaceId, convergenceKey, upToId);
  }

  /**
   * Pending feed-options intents, the newest per feed (see {@link FeedOptionsIntentStore.take}).
   */
  takeFeedOptionsIntents(): Effect.Effect<{ maxId: number; intents: FeedOptionsIntent[] }, SqlError.SqlError> {
    return this.#feedOptionsIntents.take();
  }

  /**
   * Clear a feed's applied feed-options intents up to the id returned by {@link takeFeedOptionsIntents}.
   */
  clearFeedOptionsIntents(spaceId: SpaceId, feedId: string, upToId: number): Effect.Effect<void, SqlError.SqlError> {
    return this.#feedOptionsIntents.clear(spaceId, feedId, upToId);
  }

  queryType(query: Pick<EntityMeta, 'spaceId' | 'typeDXN'>): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.query(query);
  }

  /**
   * Query children by parent object ids.
   */
  queryChildren(query: {
    spaceId: SpaceId[];
    parentIds: EntityId[];
  }): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.queryChildren(query);
  }

  queryTypes(query: {
    spaceIds: readonly SpaceId[];
    typeDxns: readonly EntityMeta['typeDXN'][];
    inverted?: boolean;
    includeAllQueues?: boolean;
    queues?: readonly QueueRef[] | null;
    window?: QueueWindow;
  }): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.queryTypes(query);
  }
  queryByTimeRange(query: {
    spaceIds: readonly string[];
    updatedAfter?: number;
    updatedBefore?: number;
    createdAfter?: number;
    createdBefore?: number;
    includeAllQueues?: boolean;
    queues?: readonly QueueRef[] | null;
  }): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.queryByTimeRange(query);
  }

  queryRelations(query: {
    endpoint: 'source' | 'target';
    anchorDxns: readonly string[];
  }): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.queryRelations(query);
  }
  lookupByRecordIds(recordIds: number[]): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.lookupByRecordIds(recordIds);
  }

  lookupByObjectId(query: {
    objectId: string;
    spaceId: string;
    queueId: string;
  }): Effect.Effect<EntityMeta | null, SqlError.SqlError> {
    return this.#objectMetaIndex.lookupByObjectId(query);
  }

  queryObjectIds(query: {
    spaceIds: readonly SpaceId[];
    objectIds: readonly EntityMeta['objectId'][];
  }): Effect.Effect<readonly EntityMeta[], SqlError.SqlError> {
    return this.#objectMetaIndex.queryObjectIds(query);
  }

  /**
   * The ids among `documentIds` the index holds under a space other than `spaceId`: the indexer attributes a document
   * to the spaces whose directories link it, so these belong to another space too.
   */
  queryDocumentsIndexedElsewhere(query: {
    spaceId: SpaceId;
    documentIds: readonly string[];
  }): Effect.Effect<Set<string>, SqlError.SqlError> {
    return this.#objectMetaIndex.queryDocumentsIndexedElsewhere(query);
  }

  /**
   * Delete index rows for garbage-collected documents and objects: whole documents (all their
   * rows) plus individual objects removed from a surviving document. Cascades from `objectMeta`
   * (by record id) into the snapshot store and the FTS and reverse-ref indexes, and drops the
   * tracker cursors for wiped documents. See `docs/GARBAGE_COLLECTION.md` in `@dxos/echo-host`.
   *
   * @returns Number of `objectMeta` rows deleted.
   */
  deleteObjects(opts: {
    spaceId: SpaceId;
    documentIds: readonly string[];
    objects: readonly { documentId: string; objectId: string }[];
  }): Effect.Effect<number, SqlError.SqlError> {
    return Effect.gen({ self: this }, function* () {
      const sql = this.#sql;
      return yield* sql.withTransaction(
        Effect.gen({ self: this }, function* () {
          const recordIds = yield* this.#objectMetaIndex.selectRecordIdsForRemoval({
            spaceId: opts.spaceId,
            documentIds: opts.documentIds,
            objects: opts.objects,
          });
          yield* this.#deleteRecords(recordIds);
          if (opts.documentIds.length > 0) {
            yield* this.#tracker.deleteCursors({ spaceId: opts.spaceId, resourceIds: opts.documentIds });
          }
          return recordIds.length;
        }),
      );
    }).pipe(Effect.withSpan('IndexEngine.deleteObjects'), SpanAttributes.annotateSpace(opts.spaceId));
  }

  /**
   * Deletes every index row of one feed's items, as when the feed's indexing is disabled. Feed items
   * carry no document activity, so the activity index holds nothing of theirs.
   *
   * @returns Number of `objectMeta` rows deleted.
   */
  deleteFeedObjects(opts: { spaceId: SpaceId; queueId: string }): Effect.Effect<number, SqlError.SqlError> {
    return this.#sql
      .withTransaction(
        Effect.gen({ self: this }, function* () {
          const recordIds = yield* this.#objectMetaIndex.selectFeedRecordIds(opts);
          yield* this.#deleteRecords(recordIds);
          return recordIds.length;
        }),
      )
      .pipe(Effect.withSpan('IndexEngine.deleteFeedObjects'), SpanAttributes.annotateSpace(opts.spaceId));
  }

  /**
   * Deletes the index rows of one feed's items that are on a branch other than main, as when the
   * feed's index mode changes from all branches to the main branch only.
   *
   * @returns Number of `objectMeta` rows deleted.
   */
  deleteFeedBranchObjects(opts: { spaceId: SpaceId; queueId: string }): Effect.Effect<number, SqlError.SqlError> {
    return this.#sql
      .withTransaction(
        Effect.gen({ self: this }, function* () {
          const recordIds = yield* this.#objectMetaIndex.selectFeedBranchRecordIds(opts);
          yield* this.#deleteRecords(recordIds);
          return recordIds.length;
        }),
      )
      .pipe(Effect.withSpan('IndexEngine.deleteFeedBranchObjects'), SpanAttributes.annotateSpace(opts.spaceId));
  }

  /**
   * Deletes the index rows of a feed's items whose current block is among the trimmed `blocks`. A row
   * a newer block of the same object backs is kept, since a live feed object re-appends whole under
   * one id and retention may trim only its older blocks.
   *
   * @returns Number of `objectMeta` rows deleted.
   */
  purgeFeedBlocks(opts: {
    spaceId: SpaceId;
    queueId: string;
    blocks: readonly { insertionId: number; position: number | null }[];
  }): Effect.Effect<number, SqlError.SqlError> {
    return this.#sql
      .withTransaction(
        Effect.gen({ self: this }, function* () {
          const recordIds = yield* this.#objectMetaIndex.selectRecordIdsForBlocks(opts);
          yield* this.#deleteRecords(recordIds);
          return recordIds.length;
        }),
      )
      .pipe(Effect.withSpan('IndexEngine.purgeFeedBlocks'), SpanAttributes.annotateSpace(opts.spaceId));
  }

  /**
   * Writes a source cursor for every primary index, so the next {@link update} reads that resource from
   * `cursor`; a host uses it to start a one-off read of one resource, such as a feed backfill.
   */
  seedCursor(cursor: DataSourceCursor & { sourceName: string }): Effect.Effect<void, SqlError.SqlError> {
    return this.#sql.withTransaction(
      this.#tracker.updateCursors(
        IndexEngine.primaryIndexNames.map((indexName): IndexCursor => ({
          indexName,
          spaceId: cursor.spaceId,
          sourceName: cursor.sourceName,
          resourceId: cursor.resourceId,
          cursor: cursor.cursor,
        })),
      ),
    );
  }

  /**
   * Deletes a source's cursors on `resourceIds` that stand at `cursor`, the value a source writes once
   * a one-off read seeded by {@link seedCursor} has finished; a cursor still reading is kept.
   */
  deleteFinishedCursors(opts: {
    sourceName: string;
    spaceId: SpaceId;
    resourceIds: readonly string[];
    cursor: string;
  }): Effect.Effect<void, SqlError.SqlError> {
    return this.#tracker.deleteCursorsAt(opts);
  }

  /** Cascades from `objectMeta` record ids into every index keyed by them. Runs in the caller's transaction. */
  #deleteRecords(recordIds: readonly number[]): Effect.Effect<void, SqlError.SqlError> {
    return Effect.gen({ self: this }, function* () {
      if (recordIds.length === 0) {
        return;
      }
      yield* this.#ftsIndex.deleteByRecordIds(recordIds);
      yield* this.#objectSnapshotIndex.deleteByRecordIds(recordIds);
      yield* this.#reverseRefIndex.deleteByRecordIds(recordIds);
      yield* this.#objectMetaIndex.deleteByRecordIds(recordIds);
    });
  }

  update(
    ctx: Context,
    dataSource: IndexDataSource,
    opts: { spaceId: SpaceId | null; limit?: number; countCatchUp?: boolean },
  ): Effect.Effect<IndexingResult, SqlError.SqlError> {
    return Effect.gen({ self: this }, function* () {
      const result = makeEmptyIndexingResult();

      dataSource.beginPass?.();

      // One cursor read serves every index in this pass; the per-index diff still uses its own slice.
      const cursorsByIndex = yield* this.#tracker.queryCursorsBySource({
        sourceName: dataSource.sourceName,
        // Pass undefined to get all cursors when spaceId is null.
        spaceId: opts.spaceId ?? undefined,
      });

      // The full-text index is not a leg of this pass: it is a secondary index, sourced from what
      // this one writes (see `updateSecondaryIndexes`).
      const snapshotCursors = cursorsByIndex.get(INDEX_NAMES.objectSnapshot) ?? [];
      const reverseRefCursors = cursorsByIndex.get(INDEX_NAMES.reverseRef) ?? [];
      const snapshotLeg: IndexLeg = { index: this.#objectSnapshotIndex, indexName: INDEX_NAMES.objectSnapshot };
      const reverseRefLeg: IndexLeg = { index: this.#reverseRefIndex, indexName: INDEX_NAMES.reverseRef };
      // Legs at the same position share one batch and one transaction: each transaction rewrites every
      // page it dirties, and writing the batch twice re-stamped every `objectMeta` row it touched.
      const batches: { legs: IndexLeg[]; cursors: IndexCursor[] }[] = samePositions(snapshotCursors, reverseRefCursors)
        ? [{ legs: [snapshotLeg, reverseRefLeg], cursors: snapshotCursors }]
        : [
            { legs: [snapshotLeg], cursors: snapshotCursors },
            { legs: [reverseRefLeg], cursors: reverseRefCursors },
          ];
      for (const { legs, cursors } of batches) {
        if (ctx.disposed) {
          break;
        }
        const { updated, done, drained, catchUp, objects } = yield* this.#update(ctx, legs, dataSource, {
          spaceId: opts.spaceId,
          limit: opts.limit,
          countCatchUp: opts.countCatchUp,
          cursors,
        });
        result.updated += updated;
        result.done = result.done && done;
        result.drained = result.drained && drained;
        if (catchUp !== undefined) {
          result.catchUp = Math.max(result.catchUp ?? 0, catchUp);
        }
        accumulateIndexingResult(result, objects);
      }

      // A pass closed mid-batch writes nothing more; the next one resumes from the cursors.
      if (ctx.disposed) {
        result.done = false;
        result.drained = false;
        return result as IndexingResult;
      }

      const activity = yield* this.#updateActivity(ctx, dataSource, {
        spaceId: opts.spaceId,
        limit: opts.limit,
        cursors: cursorsByIndex.get(INDEX_NAMES.activity) ?? [],
      });
      result.updated += activity.updated;
      result.done = result.done && activity.done;
      result.drained = result.drained && activity.drained;
      for (const { spaceId, documentId } of activity.documents) {
        result.spaces.add(spaceId);
        result.documents.add(documentId);
      }

      return result as IndexingResult;
    }).pipe(
      // The snapshot must be dropped even when a pass fails, or the next pass would diff against
      // stale heads and silently skip documents changed in between.
      Effect.ensuring(Effect.sync(() => dataSource.endPass?.())),
      Effect.withSpan('IndexEngine.update'),
      SpanAttributes.annotateSpace(opts.spaceId),
    );
  }

  /**
   * Indexes one batch from a source into each of the given indexes. The indexes must stand at the
   * same position (`opts.cursors`), since they share the batch read from it.
   *
   * The batch is written over transactions bounded by {@link IndexTransactionLimits}, yielding
   * between them, and each cursor advances in the transaction that writes its last object (see
   * {@link placeCursors}): a pass interrupted between transactions redoes only what it had not
   * finished. A query running between two transactions can see a document partly indexed, as it
   * already sees the index behind the documents; the pass invalidates queries when it ends.
   *
   * A source feeding a primary index carries objects that may be new, so the batch is first written
   * to `objectMeta` — which stamps each object's `version` and yields the `recordId` the index
   * keys on. A source reading the index back (`indexed`) skips that: the rows are already there,
   * and re-stamping them would bump the very counter the source reads.
   */
  #update(
    ctx: Context,
    legs: readonly IndexLeg[],
    source: IndexDataSource,
    opts: { spaceId: SpaceId | null; limit?: number; countCatchUp?: boolean; cursors: IndexCursor[] },
  ): Effect.Effect<
    {
      updated: number;
      done: boolean;
      drained: boolean;
      catchUp?: number;
      objects: readonly IndexerObject[];
    },
    SqlError.SqlError
  > {
    return Effect.gen({ self: this }, function* () {
      const sql = this.#sql;

      // Reads run OUTSIDE the transaction: getChangedObjects may call RuntimeProvider.runPromise
      // internally (e.g. listDocumentHeads), which creates a fresh Effect fiber with no
      // TransactionConnection context. If those reads ran inside withTransaction, they would
      // try to acquire the same semaphore that the transaction already holds — causing a deadlock.
      const {
        objects,
        cursors: updatedCursors,
        more,
        catchUp,
        positions = [],
      } = yield* source.getChangedObjects(ctx, opts.cursors, {
        limit: opts.limit,
        countCatchUp: opts.countCatchUp,
      });
      // Before the cursors that read them advance; applied twice, they set the same values.
      if (positions.length > 0) {
        yield* sql.withTransaction(
          this.#objectMetaIndex
            .setQueuePositions(positions)
            .pipe(Effect.flatMap((rows) => this.#objectSnapshotIndex.setQueuePositions(rows))),
        );
      }

      if (objects.length === 0) {
        const moved = movedCursors(source.sourceName, opts.cursors, updatedCursors);
        if (moved.length > 0) {
          yield* sql.withTransaction(
            this.#tracker.updateCursors(
              legs.flatMap(({ indexName }) =>
                moved.map((cursor): IndexCursor => ({
                  indexName,
                  spaceId: cursor.spaceId,
                  sourceName: source.sourceName,
                  resourceId: cursor.resourceId,
                  cursor: cursor.cursor,
                })),
              ),
            ),
          );
          return {
            updated: 0,
            done: false,
            drained: more === false,
            catchUp,
            objects: [] as readonly IndexerObject[],
          };
        }
        return { updated: 0, done: true, drained: true, catchUp, objects: [] as readonly IndexerObject[] };
      }

      const cursors = placeCursors(objects, updatedCursors);
      let written = 0;
      while (written < objects.length) {
        if (written > 0) {
          const yieldBetweenTransactions = this.#yieldBetweenTransactions;
          if (yieldBetweenTransactions) {
            yield* Effect.promise(yieldBetweenTransactions);
          }
          if (ctx.disposed) {
            const indexed = objects.slice(0, written);
            return {
              updated: indexed.length * legs.length,
              done: false,
              drained: false,
              catchUp,
              objects: indexed,
            };
          }
        }
        written = yield* sql.withTransaction(this.#writeTransaction(legs, source, objects, written, cursors));
      }
      return {
        updated: objects.length * legs.length,
        done: false,
        drained: more === false,
        catchUp,
        objects,
      };
    }).pipe(Effect.withSpan('IndexEngine.#update'), SpanAttributes.annotateSpace(opts.spaceId));
  }

  /**
   * Writes `objects` from `start` into every leg until a transaction limit is reached, with the
   * cursors whose last object it wrote, and returns the position it stopped at. Runs inside the
   * caller's transaction.
   */
  #writeTransaction(
    legs: readonly IndexLeg[],
    source: IndexDataSource,
    objects: readonly IndexerObject[],
    start: number,
    cursors: readonly PlacedCursor[],
  ): Effect.Effect<number, SqlError.SqlError> {
    return Effect.gen({ self: this }, function* () {
      const startedAt = performance.now();
      const stop = Math.min(objects.length, start + this.#transactionLimits.maxObjects);
      let end = start;
      while (end < stop && (end === start || performance.now() - startedAt < this.#transactionLimits.maxDurationMs)) {
        const slice = objects.slice(end, Math.min(stop, end + TRANSACTION_SLICE));
        if (!source.indexed) {
          // Ensure objects exist in EntityMetaIndex.
          yield* this.#objectMetaIndex.update(slice);

          // Look up recordIds for the objects.
          yield* this.#objectMetaIndex.lookupRecordIds(slice);

          // Durable merge intents commit with their objects, so no later than the cursor advance
          // that would otherwise be the only record these writes were seen. A source reading the
          // index has already contributed them, and would otherwise re-raise the same merge. Feed-options
          // intents commit here for the same reason.
          yield* this.#convergenceKeyIntents.record(convergenceKeyIntents(slice));
          const feedOptions = feedOptionsIntents(slice);
          if (feedOptions.invalid.length > 0) {
            yield* Effect.logWarning('Feed object carries invalid options; applying the valid ones').pipe(
              Effect.annotateLogs({ feeds: feedOptions.invalid }),
            );
          }
          yield* this.#feedOptionsIntents.record(feedOptions.intents);
        }

        for (const { index } of legs) {
          yield* index.update(slice);
        }
        end += slice.length;
      }

      const committed = cursors.filter(({ lastObject }) => lastObject >= start && lastObject < end);
      yield* this.#tracker.updateCursors(
        legs.flatMap(({ indexName }) =>
          committed.map(({ cursor }): IndexCursor => ({
            indexName,
            spaceId: cursor.spaceId,
            sourceName: source.sourceName,
            resourceId: cursor.resourceId,
            cursor: cursor.cursor,
          })),
        ),
      );
      return end;
    });
  }

  #updateActivity(
    ctx: Context,
    source: IndexDataSource,
    opts: { spaceId: SpaceId | null; limit?: number; cursors: IndexCursor[] },
  ): Effect.Effect<
    {
      updated: number;
      done: boolean;
      drained: boolean;
      documents: readonly { spaceId: SpaceId; documentId: string }[];
    },
    SqlError.SqlError
  > {
    return Effect.gen({ self: this }, function* () {
      const sql = this.#sql;

      const {
        cursors: updatedCursors,
        activity = [],
        more,
      } = yield* source.getChangedObjects(ctx, opts.cursors, {
        limit: opts.limit,
        activity: true,
        objects: false,
      });

      if (updatedCursors.length === 0) {
        return { updated: 0, done: true, drained: true, documents: [] };
      }

      return yield* sql.withTransaction(
        Effect.gen({ self: this }, function* () {
          yield* this.#activityIndex.record(activity);
          yield* this.#tracker.updateCursors(
            updatedCursors.map((_): IndexCursor => ({
              indexName: INDEX_NAMES.activity,
              spaceId: _.spaceId,
              sourceName: source.sourceName,
              resourceId: _.resourceId,
              cursor: _.cursor,
            })),
          );
          const updated = activity.reduce((sum, entry) => sum + entry.changes.length, 0);
          const done = movedCursors(source.sourceName, opts.cursors, updatedCursors).length === 0;
          return { updated, done, drained: done || more === false, documents: activity };
        }),
      );
    }).pipe(Effect.withSpan('IndexEngine.#updateActivity'), SpanAttributes.annotateSpace(opts.spaceId));
  }
}
