//
// Copyright 2024 DXOS.org
//

import { type DocumentId } from '@automerge/automerge-repo';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import type * as SqlClient from 'effect/sql/SqlClient';
import * as EffectStream from 'effect/Stream';

import { DeferredTask, scheduleMicroTask, scheduleTask, synchronized, yieldBehindQueuedTasks } from '@dxos/async';
import { Context, Resource } from '@dxos/context';
import { raise } from '@dxos/debug';
import { Query } from '@dxos/echo';
import { QueryAST } from '@dxos/echo-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';
import type * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { type FeedStore } from '@dxos/feed';
import { type IndexEngine } from '@dxos/index-core';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { QueryReactivity } from '@dxos/protocols/buf/dxos/echo/query_pb';
import { QueryService } from '@dxos/protocols/rpc';
import { trace } from '@dxos/tracing';
import { countWork } from '@dxos/util';

import { type AutomergeHost } from '../automerge/index.ts';
import { type ExecutionTrace, QueryExecutor, type QueryExecutorMode } from '../query/index.ts';
import { SLOW_WORK_MS } from '../util.ts';
import { IndexPassFailedError } from './index-scheduler.ts';
import { type InvalidationHint, mergeHints } from './invalidation-hint.ts';
import type { SpaceStateManager } from './space-state-manager.ts';

export type QueryServiceProps = {
  /** Read on each query: the host builds its engine when it opens, after this service is constructed. */
  indexEngine: () => IndexEngine;
  runtime: RuntimeProvider.RuntimeProvider<SqlClient.SqlClient>;
  automergeHost: AutomergeHost;
  spaceStateManager: SpaceStateManager;
  /**
   * Brings the index up to date and resolves once done. Awaited before a feed-scoped query's first
   * execution so that a query issued right after a feed append reads the just-written items instead
   * of racing the host's deferred indexing task. Feed reads have no client-side working-set
   * fallback, so the index is their only source of truth.
   */
  updateIndexes: () => Promise<void>;

  /**
   * True once every indexed object in scope has a snapshot (see `IndexEngine.hasCompleteSnapshots`).
   * The compiled executor reads that store rather than loading documents, so while it is still
   * filling after upgrade a query awaits indexing before its first execution. Ignored on the
   * in-memory path, which loads documents itself.
   */
  hasCompleteSnapshots?: (scope: { spaceIds?: readonly SpaceId[]; feeds: boolean }) => Promise<boolean>;

  /** Evaluation path for every query this service creates; see {@link QueryExecutorMode}. */
  executor?: QueryExecutorMode;
  /** Resolved lazily, like `indexEngine`: the client exists only once the host is open. */
  sql: () => SqlClient.SqlClient;

  /** Overrides {@link DEFAULT_QUERY_DEBOUNCE}. */
  debounce?: QueryDebounceOverrides;

  /** Whether any of a client's data subscriptions holds a document. */
  holdsDocument?: (subscriptionIds: readonly string[], documentId: DocumentId) => boolean;

  /** Read for feeds with indexing disabled and for feed retention; see the query executor's `feedStore`. */
  feedStore?: FeedStore;
};

/**
 * How long a live query waits before re-running, in proportion to what its last run cost, so one
 * heavy query re-executing on every write cannot starve the cheap queries and writes sharing its worker.
 */
export type QueryDebounceOptions = {
  /** Debounce window per millisecond of the last run: at 4 a query spends at most a fifth of the time running. */
  factor: number;
  /** Queries whose last run was cheaper than this (ms) re-run as soon as they are invalidated. */
  minCost: number;
  /** Ceiling on a debounce window (ms), so a very slow query still refreshes. */
  maxDelay: number;
  /** Cost (ms) charged for a run; defaults to its wall-clock time, which tests replace to be deterministic. */
  cost?: (query: QueryAST.Query, measured: number) => number;
  /** Pacing for queries that opt into `priority: 'low'`. */
  lowPriority: LowPriorityOptions;
};

/** Partial {@link QueryDebounceOptions}, down to the low-priority pacing. */
export type QueryDebounceOverrides = Partial<Omit<QueryDebounceOptions, 'lowPriority'>> & {
  lowPriority?: Partial<LowPriorityOptions>;
};

/**
 * Pacing for `priority: 'low'` queries: every re-run waits `factor` times its last cost, clamped to
 * [`minInterval`, `maxDelay`], whatever the cost, since the query has said it may lag behind writes.
 */
export type LowPriorityOptions = {
  /** At 10 a low-priority query spends at most a tenth of the worker's time running. */
  factor: number;
  /** Shortest gap (ms) between two runs, so a cheap low-priority query still coalesces a burst of writes. */
  minInterval: number;
  /** Longest gap (ms) between two runs, and how long a pending run may give way to batches before it runs anyway. */
  maxDelay: number;
};

/** Longest stretch (ms) a batch runs queries before yielding, so answers and incoming requests are not held for the whole batch. */
const QUERY_SLICE_MS = 16;

export const DEFAULT_QUERY_DEBOUNCE: QueryDebounceOptions = {
  factor: 4,
  minCost: 16,
  maxDelay: 5_000,
  lowPriority: {
    factor: 10,
    minInterval: 250,
    maxDelay: 10_000,
  },
};

/**
 * Represents an active query (stream and query state connected to that stream).
 */
type ActiveQuery = {
  executor: QueryExecutor;
  /**
   * Schedule re-execution of the query if true.
   */
  dirty: boolean;

  open: boolean;

  firstResult: boolean;

  /** Query reads from at least one feed scope, so its first result must await indexing. */
  feedScoped: boolean;

  /** Answered once and never re-run; its stream ends after the first response. */
  oneShot: boolean;

  /** Cost (ms) of the last run; 0 until the query has run. */
  cost: number;

  /** `performance.now()` before which an invalidated query is left dirty rather than re-run. */
  debouncedUntil: number;

  /** Opted into `priority: 'low'`: runs after the batch, never inside it. */
  lowPriority: boolean;

  /** `performance.now()` when the query last went from clean to dirty. */
  dirtySince: number;

  sendResults: (results: QueryService.QueryResult[], executionTime: number, truncated?: 'paths' | 'manifest') => void;
  /** Reports a re-run whose result matched the last one sent. */
  sendUnchanged: (executionTime: number) => void;
  onError: (err: Error) => void;

  close: () => Promise<void>;
};

type QueryInvalidationStats = {
  totalInvalidations: number;
  catchAllInvalidations: number;
  hintedInvalidations: number;
  totalDirtyQueriesExecuted: number;
  totalExecutionBatches: number;
  averageDirtyPerBatch: number;
  averageQueriesActive: number;
  /** Times a dirty query was left for a later batch because its debounce window was still open. */
  totalDebounced: number;
  /** Runs of `priority: 'low'` queries. */
  totalLowPriorityRuns: number;
  /** Times a due low-priority query gave way to a newly queued batch. */
  totalLowPriorityYields: number;
};

export class QueryServiceImpl extends Resource implements QueryService.Handlers {
  // TODO(dmaretskyi): We need to implement query deduping. Idle composer has 80 queries with only 10 being unique.
  private readonly '_queries' = new Set<ActiveQuery>();

  private '_updateQueries'!: DeferredTask;

  /** Reactive queries currently registered, across every space. */
  get activeQueryCount(): number {
    return this._queries.size;
  }

  getQueryTraces(): ExecutionTrace[] {
    return Array.from(this._queries, (query) => query.executor.trace);
  }

  readonly #snapshotsKnownComplete = new Set<string>();

  readonly #snapshotsChecks = new Map<string, Promise<boolean>>();

  async #snapshotsComplete(executor: QueryExecutor): Promise<boolean> {
    const hasCompleteSnapshots = this._params.hasCompleteSnapshots;
    if (!hasCompleteSnapshots) {
      return true;
    }
    const spaceIds = executor.spaceIds ? [...executor.spaceIds].sort() : undefined;
    const feeds = executor.readsFeeds;
    const key = `${spaceIds?.join(',') ?? '*'}:${feeds}`;
    if (this.#snapshotsKnownComplete.has(key)) {
      return true;
    }
    let check = this.#snapshotsChecks.get(key);
    if (!check) {
      check = hasCompleteSnapshots({ spaceIds, feeds }).finally(() => this.#snapshotsChecks.delete(key));
      this.#snapshotsChecks.set(key, check);
    }
    if (await check) {
      this.#snapshotsKnownComplete.add(key);
      return true;
    }
    return false;
  }

  // 'all' = catch-all; null = no pending hint.
  #pendingHint: InvalidationHint | 'all' | null = null;

  // Diagnostic counters.
  #stats: QueryInvalidationStats = {
    totalInvalidations: 0,
    catchAllInvalidations: 0,
    hintedInvalidations: 0,
    totalDirtyQueriesExecuted: 0,
    totalExecutionBatches: 0,
    averageDirtyPerBatch: 0,
    averageQueriesActive: 0,
    totalDebounced: 0,
    totalLowPriorityRuns: 0,
    totalLowPriorityYields: 0,
  };

  readonly #debounce: QueryDebounceOptions;

  /** Set by {@link awaitQueryUpdates}: the next batch runs debounced queries too. */
  #flushDebounced = false;

  /** Owns the wake-up for the earliest debounce window; disposed to cancel it. */
  #wakeCtx: Context | undefined;
  #wakeAt = Infinity;

  // TODO(burdon): OK for options, but not params. Pass separately and type readonly here.
  constructor(private readonly _params: QueryServiceProps) {
    super();
    this.#debounce = {
      ...DEFAULT_QUERY_DEBOUNCE,
      ..._params.debounce,
      lowPriority: { ...DEFAULT_QUERY_DEBOUNCE.lowPriority, ..._params.debounce?.lowPriority },
    };

    trace.diagnostic({
      id: 'active-queries',
      name: 'Active Queries',
      fetch: () => {
        return Array.from(this._queries).map((query) => {
          return {
            query: JSON.stringify(query.executor.query),
            plan: JSON.stringify(query.executor.plan),
            trace: JSON.stringify(query.executor.trace),
          };
        });
      },
    });

    trace.diagnostic<QueryInvalidationStats>({
      id: 'query-invalidation',
      name: 'Query Invalidation',
      fetch: async () => ({ ...this.#stats }),
    });
  }

  override async _open(): Promise<void> {
    this._updateQueries = new DeferredTask(this._ctx, () => this._executeQueries(this._ctx));
  }

  @synchronized
  override async _close(): Promise<void> {
    this.#clearWake();
    await this._updateQueries.join();
    await Promise.all(Array.from(this._queries).map((query) => query.close()));
  }

  /**
   * @deprecated No longer needed with SQL-based indexing.
   */
  ['QueryService.setConfig'](_request: QueryService.IndexConfig): Effect.Effect<void, Error> {
    // No-op: SQL indexer doesn't need explicit configuration.
    return Effect.void;
  }

  /**
   * @deprecated No longer needed with SQL-based indexing.
   */
  ['QueryService.reindex'](): Effect.Effect<void, Error> {
    // No-op: SQL indexer handles re-indexing automatically.
    return Effect.sync(() => log.warn('reindex() is deprecated and no longer has any effect'));
  }

  ['QueryService.execQuery'](
    request: QueryService.QueryRequest,
  ): EffectStream.Stream<QueryService.QueryResponse, Error> {
    const stream = EffectEx.streamFromEmitter<QueryService.QueryResponse, Error>((emit) => {
      const ctx = Context.default();
      const queryEntry = this._createQuery(
        ctx,
        request,
        (response) => void emit.single(response),
        (err) => void emit.fail(err),
        () => void emit.end(),
      );
      scheduleMicroTask(ctx, async () => {
        await queryEntry.executor.open();
        const readsSnapshotStore = queryEntry.executor.compiled;
        if (queryEntry.feedScoped || (readsSnapshotStore && !(await this.#snapshotsComplete(queryEntry.executor)))) {
          // A failed pass is logged and retried by the scheduler; the query answers from the index as it stands.
          await this._params.updateIndexes().catch((error) => {
            if (!(error instanceof IndexPassFailedError)) {
              throw error;
            }
          });
        }
        if (!this._queries.has(queryEntry)) {
          return;
        }
        if (queryEntry.oneShot && queryEntry.executor.selectsById) {
          await this.#runQuery(queryEntry);
          return;
        }
        queryEntry.open = true;
        this._updateQueries.schedule();
      });
      return Effect.promise(async () => {
        await queryEntry.close();
        await ctx.dispose();
      });
    });
    // The client settles on the first response; ending the stream there runs the finalizer above.
    return request.reactivity === QueryReactivity.ONE_SHOT ? stream.pipe(EffectStream.take(1)) : stream;
  }

  /**
   * Schedule re-execution of queries, optionally guided by a targeted hint.
   * When called without a hint, all queries are marked dirty (catch-all invalidation).
   */
  invalidateQueries(hint?: InvalidationHint): void {
    this.#stats.totalInvalidations++;
    if (!hint) {
      this.#pendingHint = 'all';
      this.#stats.catchAllInvalidations++;
    } else {
      this.#stats.hintedInvalidations++;
      if (this.#pendingHint !== 'all') {
        this.#pendingHint = this.#pendingHint ? mergeHints(this.#pendingHint, hint) : hint;
      }
    }
    this._updateQueries.schedule();
  }

  /**
   * Resolves once every query invalidated so far has re-run and sent its results, so a caller that
   * waited for the index also sees the queries it changed. Debounced queries run now rather than
   * when their window closes.
   */
  async awaitQueryUpdates(): Promise<void> {
    await this._updateQueries.join();
    const pending =
      this._updateQueries.scheduled ||
      this.#pendingHint !== null ||
      Array.from(this._queries).some((query) => query.open && query.dirty);
    if (pending) {
      this.#flushDebounced = true;
      await this._updateQueries.runBlocking();
    }
  }

  private _createQuery(
    ctx: Context,
    request: QueryService.QueryRequest,
    onResults: (respose: QueryService.QueryResponse) => void,
    onError: (err: Error) => void,
    onClose: () => void,
  ): ActiveQuery {
    const parsedQuery = QueryAST.Query.pipe(Schema.decodeUnknownSync)(JSON.parse(request.query));
    const subscriptionIds = request.subscriptionIds ?? [];
    const queryEntry: ActiveQuery = {
      executor: new QueryExecutor({
        indexEngine: this._params.indexEngine(),
        runtime: this._params.runtime,
        automergeHost: this._params.automergeHost,
        queryId: request.queryId ?? raise(new Error('query id required')),
        query: parsedQuery,
        reactivity: request.reactivity,
        executor: this._params.executor,
        sql: this._params.sql(),
        spaceStateManager: this._params.spaceStateManager,
        holds: (documentId) => this._params.holdsDocument?.(subscriptionIds, documentId) ?? false,
        feedStore: this._params.feedStore,
      }),
      dirty: true,
      open: false,
      firstResult: true,
      feedScoped: queryHasFeedScope(parsedQuery),
      oneShot: request.reactivity === QueryReactivity.ONE_SHOT,
      cost: 0,
      debouncedUntil: 0,
      lowPriority: request.reactivity !== QueryReactivity.ONE_SHOT && queryPriority(parsedQuery) === 'low',
      dirtySince: performance.now(),
      sendResults: (results, executionTime, truncated) => {
        if (ctx.disposed) {
          return;
        }
        onResults({ queryId: request.queryId, results, executionTime, ...(truncated && { truncated }) });
      },
      sendUnchanged: (executionTime) => {
        if (ctx.disposed) {
          return;
        }
        onResults({ queryId: request.queryId, unchanged: true, executionTime });
      },
      onError,
      close: async () => {
        // Cleared first so a batch that has not reached this query yet skips it instead of running a closed executor.
        queryEntry.open = false;
        onClose();
        await queryEntry.executor.close();
        this._queries.delete(queryEntry);
      },
    };
    this._queries.add(queryEntry);
    return queryEntry;
  }

  @trace.span({ showInBrowserTimeline: true, showInRemoteTracing: false })
  private async _executeQueries(_ctx: Context) {
    const hint = this.#pendingHint;
    this.#pendingHint = null;
    const markDirty = (query: ActiveQuery) => {
      if (!query.dirty) {
        query.dirty = true;
        query.dirtySince = performance.now();
      }
    };

    // Apply hint to determine which queries need re-execution.
    for (const query of this._queries) {
      if (!query.open) {
        continue;
      }
      if (query.firstResult) {
        // First run is always executed regardless of hint.
        query.dirty = true;
        continue;
      }
      if (query.oneShot) {
        continue;
      }
      if (hint === 'all') {
        markDirty(query);
        continue;
      }
      if (hint && query.executor.matchesHint(hint)) {
        markDirty(query);
      }
    }

    const flush = this.#flushDebounced;
    this.#flushDebounced = false;

    const begin = performance.now();
    const activeCount = this._queries.size;
    const ready: ActiveQuery[] = [];
    const lowPriority: ActiveQuery[] = [];
    const deferred: ActiveQuery[] = [];
    for (const query of this._queries) {
      if (!query.dirty || !query.open) {
        continue;
      }
      if (!flush && !query.firstResult && query.debouncedUntil > begin) {
        deferred.push(query);
      } else if (query.lowPriority) {
        lowPriority.push(query);
      } else {
        ready.push(query);
      }
    }
    this.#stats.totalDebounced += deferred.length;

    // One at a time, cheapest first: SQLite runs synchronously, so interleaved queries would all finish with the
    // slowest and each run's measured time would include the others' statements.
    ready.sort((left, right) => left.cost - right.cost);
    let sliceStart = performance.now();
    let executing = 0;
    for (const query of ready) {
      if (!query.open) {
        continue;
      }
      const queryStart = performance.now();
      await this.#runQuery(query);
      executing += performance.now() - queryStart;
      // Without a turn the whole batch is one task, and its answers and the requests queued behind it wait for the last query.
      if (performance.now() - sliceStart >= QUERY_SLICE_MS) {
        await yieldBehindQueuedTasks();
        sliceStart = performance.now();
      }
    }
    const dirtyCount = ready.length;

    // Low-priority queries fill the gap after the batch, each behind a turn of the event loop, and give way as soon as
    // a write queues another batch; a first result, or one pending longer than `maxDelay`, runs anyway so a steady
    // stream of writes cannot leave the view empty or stale.
    lowPriority.sort((left, right) => left.dirtySince - right.dirtySince);
    for (const query of lowPriority) {
      if (!flush) {
        await yieldBehindQueuedTasks();
        if (
          this._updateQueries.scheduled &&
          !query.firstResult &&
          performance.now() - query.dirtySince < this.#debounce.lowPriority.maxDelay
        ) {
          this.#stats.totalLowPriorityYields++;
          continue;
        }
      }
      if (!query.open || !query.dirty) {
        continue;
      }
      await this.#runQuery(query);
      this.#stats.totalLowPriorityRuns++;
      log.verbose('executed low-priority query', {
        cost: query.cost,
        nextIn: query.debouncedUntil - performance.now(),
      });
    }

    this.#scheduleWake(deferred);

    this.#stats.totalExecutionBatches++;
    this.#stats.totalDirtyQueriesExecuted += dirtyCount;
    this.#stats.averageDirtyPerBatch = this.#stats.totalDirtyQueriesExecuted / this.#stats.totalExecutionBatches;
    this.#stats.averageQueriesActive =
      (this.#stats.averageQueriesActive * (this.#stats.totalExecutionBatches - 1) + activeCount) /
      this.#stats.totalExecutionBatches;

    // Judged on time spent in queries: the wall-clock `duration` also counts the slice yields, which wait behind
    // whatever else the worker is doing (indexing at boot) and make a batch of fast queries look slow.
    const duration = performance.now() - begin;
    if (executing >= SLOW_WORK_MS) {
      const slowest = ready.reduce<ActiveQuery | undefined>(
        (max, query) => (max && max.cost >= query.cost ? max : query),
        undefined,
      );
      log.warn('slow query batch', {
        dirty: dirtyCount,
        active: activeCount,
        executing,
        duration,
        slowest: slowest && Query.pretty(Query.fromAst(slowest.executor.query)),
        slowestCost: slowest?.cost,
      });
    } else {
      log.verbose('executed queries', { dirty: dirtyCount, active: activeCount, executing, duration });
    }
  }

  async #runQuery(query: ActiveQuery): Promise<void> {
    try {
      const begin = performance.now();
      const { changed } = await query.executor.execQuery();
      const finishedAt = performance.now();
      countWork('echo.queryExecutions');
      query.cost = this.#debounce.cost?.(query.executor.query, finishedAt - begin) ?? finishedAt - begin;
      query.debouncedUntil = finishedAt + this.#debounceWindow(query);
      query.dirty = false;
      if (changed || query.firstResult) {
        query.firstResult = false;
        const results = await query.executor.getResults();
        countWork('echo.queryResultsSent');
        countWork('echo.queryResultRows', results.length);
        query.sendResults(results, performance.now() - begin, query.executor.truncated);
      } else if (!query.oneShot) {
        // A client that holds local writes against this query waits for a re-run to know its answer is current.
        query.sendUnchanged(finishedAt - begin);
      }
    } catch (err) {
      log.catch(err, {
        queryId: query.executor.queryId,
        query: JSON.stringify(query.executor.query),
      });
      query.onError(err as Error);
    }
  }

  /** How long (ms) after a run an invalidation of the query is left pending. */
  #debounceWindow(query: ActiveQuery): number {
    if (query.lowPriority) {
      const { factor, minInterval, maxDelay } = this.#debounce.lowPriority;
      return Math.min(Math.max(factor * query.cost, minInterval), maxDelay);
    }
    return query.cost < this.#debounce.minCost
      ? 0
      : Math.min(this.#debounce.factor * query.cost, this.#debounce.maxDelay);
  }

  /** Arms a wake-up for the earliest deferred query, so its pending invalidation is not lost. */
  #scheduleWake(deferred: ActiveQuery[]): void {
    let wakeAt = Infinity;
    for (const query of deferred) {
      if (query.open && query.dirty) {
        wakeAt = Math.min(wakeAt, query.debouncedUntil);
      }
    }
    if (wakeAt === Infinity || wakeAt >= this.#wakeAt || this._ctx.disposed) {
      return;
    }
    this.#clearWake();
    this.#wakeAt = wakeAt;
    const wakeCtx = this._ctx.derive();
    this.#wakeCtx = wakeCtx;
    scheduleTask(
      wakeCtx,
      () => {
        this.#clearWake();
        this._updateQueries.schedule();
      },
      Math.max(0, wakeAt - performance.now()),
    );
  }

  #clearWake(): void {
    void this.#wakeCtx?.dispose();
    this.#wakeCtx = undefined;
    this.#wakeAt = Infinity;
  }
}

/**
 * The query's `priority` option, from any options clause in it.
 */
const queryPriority = (query: QueryAST.Query): QueryAST.QueryOptions['priority'] => {
  let priority: QueryAST.QueryOptions['priority'];
  QueryAST.visit(query, (node) => {
    if (node.type === 'options' && node.options.priority !== undefined) {
      priority ??= node.options.priority;
    }
  });
  return priority;
};

/**
 * True when the query's `from` clause carries at least one feed scope (`Scope.feed(...)`).
 */
const queryHasFeedScope = (query: QueryAST.Query): boolean => {
  let found = false;
  QueryAST.visit(query, (node) => {
    if (node.type === 'from' && node.from._tag === 'scope' && node.from.scopes.some((scope) => scope._tag === 'feed')) {
      found = true;
    }
  });
  return found;
};
