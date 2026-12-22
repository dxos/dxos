//
// Copyright 2024 DXOS.org
//

import * as Array from 'effect/Array';
import * as EffectContext from 'effect/Context';

import { type CleanupFn, Event, type ReadOnlyEvent, TimeoutError, yieldOrContinue } from '@dxos/async';
import { Context, ContextDisposedError, cancelWithContext } from '@dxos/context';
import { Entity, Feed, type Hypergraph, Obj, Query } from '@dxos/echo';
import { QueryAST } from '@dxos/echo-protocol';
import { ATTR_TYPE, makeDecodedEntityLive, setChangeGuard } from '@dxos/echo/internal';
import { invariant } from '@dxos/invariant';
import { EID, EntityId, SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { RpcClosedError, subscribeStream } from '@dxos/protocols';
import { QueryReactivity } from '@dxos/protocols/buf/dxos/echo/query_pb';
import { QueryService } from '@dxos/protocols/rpc';
import { chunkArray, isNonNullable } from '@dxos/util';

import { getSnapshotState } from '../core-db/snapshot-state.ts';
import { getObjectCore } from '../echo-handler/index.ts';
import { FeedItemWriteError } from '../errors.ts';
import { type FeedHandle } from '../feed/feed-handle.ts';
import { type QuerySourceProvider, recordObjectDiagnostic } from '../hypergraph.ts';
import { DatabaseImpl } from '../proxy-db/index.ts';
import { toDeclaredVersion } from '../proxy-db/version-documents/declared-version.ts';
import {
  type RemoteQuerySource,
  type RemoteRunOptions,
  type SourceEntry,
  getQueryDeletedOption,
  getTargetSpacesForQuery,
  queryTargetsSpacesOrFeeds,
} from '../query/index.ts';

const HYDRATE_RECORDS_PER_YIELD_CHECK = 64;

export type LoadObjectProps = {
  spaceId: SpaceId;
  objectId: string;
  documentId: string | undefined;
};

/**
 * Notification that objects became available (or changed) in the local working set.
 * Plumbed from `DatabaseImpl` update events so reactive index sources can re-hydrate.
 */
export type ObjectUpdate = {
  spaceId: SpaceId;
  objectIds: string[];
};

export interface ObjectLoader {
  loadObject(params: LoadObjectProps): Promise<Entity.Unknown | undefined>;

  /**
   * Fires when objects are added/updated locally. Lets reactive index results re-hydrate
   * index hits that previously failed to load (e.g. timed out before their document arrived).
   */
  readonly updateEvent: ReadOnlyEvent<ObjectUpdate>;

  /** The data subscriptions of the target spaces, whose documents the host leaves unbacked. */
  subscriptionIds?(spaceIds: readonly SpaceId[]): string[];
}

export type IndexQueryProviderProps = {
  service: QueryService.Client;
  runtime: EffectContext.Context<never>;
  objectLoader: ObjectLoader;
  graph: Hypergraph.Hypergraph;
  /**
   * Type URIs of the schema versions the client reads in a space, or in every space it has open when none is
   * named, oldest first; none when absent.
   */
  versionsFor?: (spaceId?: SpaceId) => readonly string[];
  /** Overrides {@link QUERY_SERVICE_TIMEOUT}; tests drive the budget rather than waiting it out. */
  queryTimeout?: number;
  /** Fires as the host's index makes progress; each restarts a one-shot query's index budget. */
  indexProgress?: ReadOnlyEvent<unknown>;
  /** Overrides {@link RECORD_HYDRATION_TIMEOUT}; tests drive the budget rather than waiting it out. */
  hydrationTimeout?: number;
};

/**
 * Budget for the host's index response, and for that alone: it is cleared the moment the host
 * answers, so a query that timed out here genuinely means the index never responded.
 */
const QUERY_SERVICE_TIMEOUT = 20_000;

/**
 * Budget for hydrating ONE index hit into a live object. Hydration reaches document loading, which
 * waits on replication and so has no bound of its own; without this the one-shot budget above was
 * being spent on it, and a single unavailable document failed the whole query as an "index query"
 * timeout. A hit that exceeds it is dropped (reactive queries re-hydrate it once its document
 * arrives, via {@link ObjectLoader.updateEvent}) rather than taking the other hits down with it.
 */
const RECORD_HYDRATION_TIMEOUT = 10_000;

export class IndexQuerySourceProvider implements QuerySourceProvider {
  // TODO(burdon): OK for options, but not params. Pass separately and type readonly here.
  constructor(private readonly _params: IndexQueryProviderProps) {}

  // TODO(burdon): Rename createQuerySource
  create(): RemoteQuerySource {
    return new IndexQuerySource({
      service: this._params.service,
      runtime: this._params.runtime,
      objectLoader: this._params.objectLoader,
      graph: this._params.graph,
      versionsFor: this._params.versionsFor,
      queryTimeout: this._params.queryTimeout,
      hydrationTimeout: this._params.hydrationTimeout,
      indexProgress: this._params.indexProgress,
    });
  }
}

export type IndexQuerySourceProps = {
  service: QueryService.Client;
  runtime: EffectContext.Context<never>;
  objectLoader: ObjectLoader;
  graph: Hypergraph.Hypergraph;
  /**
   * Type URIs of the schema versions the client reads in a space, or in every space it has open when none is
   * named, oldest first; none when absent.
   */
  versionsFor?: (spaceId?: SpaceId) => readonly string[];
  /** Overrides {@link QUERY_SERVICE_TIMEOUT}; tests drive the budget rather than waiting it out. */
  queryTimeout?: number;
  /** Fires as the host's index makes progress; each restarts a one-shot query's index budget. */
  indexProgress?: ReadOnlyEvent<unknown>;
  /** Overrides {@link RECORD_HYDRATION_TIMEOUT}; tests drive the budget rather than waiting it out. */
  hydrationTimeout?: number;
};

/**
 * Runs queries against an index.
 */
export class IndexQuerySource implements RemoteQuerySource {
  changed = new Event<void>();

  readonly kind = 'index';

  /** Host responses received for the current reactive query. */
  #responses = 0;

  /** Host responses whose content is integrated into {@link getResults}; the source's answer count. */
  #integrated = 0;

  /** Whether the current reactive stream failed. */
  #failed = false;

  /** Whether the latest integrated answer left out derivations over its budget. */
  #truncated = false;
  /** Host evaluation time (ms) of the latest response received, and of the answer last integrated. */
  #receivedExecutionTime?: number = undefined;
  #executionTime?: number = undefined;

  private _query?: QueryAST.Query = undefined;
  private _results?: SourceEntry[] = [];
  /** Cleanup for the active reactive query subscription. */
  private _streamCleanup?: () => void = undefined;
  private _open = false;

  /**
   * Raw records from the host's last reactive response. Retained so we can re-hydrate when the
   * objects they reference finish loading locally (see {@link _onObjectsUpdated}). Each record's
   * `documentJson` is dropped once it has been hydrated into a feed handle, since later passes
   * re-resolve the same live object by id from the handle's identity map — retaining it would keep
   * a full copy of every result's document (hundreds of KB per mail message) for the subscription's
   * lifetime.
   */
  private _lastRemoteResults?: readonly QueryService.QueryResult[] = undefined;

  /**
   * Ids of {@link _lastRemoteResults} records whose `documentJson` we released. Tracked explicitly
   * rather than inferred from its absence: a record that never carried JSON is not re-resolvable
   * from a feed handle and must still go through the generic object loader.
   */
  private _releasedDocumentJsonIds = new Set<string>();

  /** queryId of the active reactive stream, kept for log correlation on update-driven re-hydration. */
  private _reactiveQueryId?: number = undefined;

  /** Context of the in-flight hydration pass; disposed on close so its results are dropped. */
  private _hydrationCtx?: Context = undefined;

  /** True while {@link _hydrateLoop} is running, so concurrent triggers coalesce instead of racing. */
  private _hydrating = false;

  /** Whether the reactive stream has answered: its first response hydrated, or the stream failed. */
  private _answered = false;

  /** Set when a new trigger arrives mid-pass, causing {@link _hydrateLoop} to run one more iteration. */
  private _hydratePending = false;

  /** Subscription to local object-load updates (plumbed from `DatabaseImpl`). */
  private _updateSubscription?: CleanupFn = undefined;

  /** Keys of {@link _lastRemoteResults}, rebuilt when that array is replaced. */
  #recordKeys?: { records: readonly QueryService.QueryResult[]; keys: ReadonlySet<string> } = undefined;

  /** Whether a hydration pass requested by an object update is waiting for its microtask. */
  #hydrateQueued = false;

  constructor(private readonly _params: IndexQuerySourceProps) {}

  open(): void {
    this._open = true;
    this._updateSubscription = this._params.objectLoader.updateEvent.on((event) => this._onObjectsUpdated(event));
  }

  close(): void {
    this._open = false;
    this._answered = false;
    this.#responses = 0;
    this.#integrated = 0;
    this.#failed = false;
    this.#truncated = false;
    this._results = undefined;
    this._lastRemoteResults = undefined;
    this._releasedDocumentJsonIds.clear();
    this._reactiveQueryId = undefined;
    this._updateSubscription?.();
    this._updateSubscription = undefined;
    void this._hydrationCtx?.dispose().catch(() => {});
    this._hydrationCtx = undefined;
    this._closeStream();
  }

  getResults(): SourceEntry[] {
    return this._results ?? [];
  }

  isServing(): boolean {
    return this._open && this._query !== undefined && queryTargetsSpacesOrFeeds(this._query);
  }

  answers(): number {
    return this.#integrated;
  }

  isFailed(): boolean {
    return this.#failed;
  }

  isTruncated(): boolean {
    return this.#truncated;
  }

  executionTime(): number | undefined {
    return this.#executionTime;
  }

  isPending(): boolean {
    // A query the index does not serve has nothing outstanding here.
    if (this._query === undefined || !queryTargetsSpacesOrFeeds(this._query)) {
      return false;
    }
    return !this._answered;
  }

  async run(_ctx: Context, query: QueryAST.Query, opts?: RemoteRunOptions): Promise<SourceEntry[]> {
    // The index serves spaces and feeds; a query whose explicit scopes target neither
    // (e.g. registry-only) is answered entirely by other sources. Forwarding it anyway
    // made the whole query fail on edge — the query host rejects space-less queries, and
    // the fail-fast merge in `LocalQueryEngine.run` discarded the registry's results.
    if (!queryTargetsSpacesOrFeeds(query)) {
      return [];
    }
    return new Promise((resolve, reject) => {
      this._runOneShot(query, resolve, reject, opts?.onExecutionTime);
    });
  }

  update(query: QueryAST.Query): void {
    this._query = query;

    this._closeStream();
    this._lastRemoteResults = undefined;
    this._releasedDocumentJsonIds.clear();
    this._reactiveQueryId = undefined;
    // Drop any in-flight hydration pass so it doesn't apply results for the previous query.
    void this._hydrationCtx?.dispose().catch(() => {});
    this._hydrationCtx = undefined;
    this._results = [];
    this._answered = false;
    this.#responses = 0;
    this.#integrated = 0;
    this.#failed = false;
    this.#truncated = false;
    this.#receivedExecutionTime = undefined;
    this.#executionTime = undefined;
    this.changed.emit();

    // Don't start a reactive remote query until the query context is started (calls `open()`).
    // This prevents `.query(...).run()` from accidentally triggering a REACTIVE query in addition to the ONE_SHOT query.
    if (!this._open) {
      return;
    }

    // Same gate as `run`: no space/feed scope means nothing here to watch.
    if (!queryTargetsSpacesOrFeeds(query)) {
      return;
    }

    this._startReactive(query);
  }

  /** Single-use query: resolves with the first host response, then closes the stream. */
  private _runOneShot(
    query: QueryAST.Query,
    resolve: (results: SourceEntry[]) => void,
    reject: (error: Error) => void,
    onExecutionTime?: (executionTime: number) => void,
  ): void {
    const queryId = nextQueryId++;
    log('queryIndex', { queryId, query: Query.pretty(Query.fromAst(query)) });
    const start = Date.now();
    let settled = false;
    let cleanup: (() => void) | undefined;

    const settle = (run: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      unsubscribeProgress?.();
      cleanup?.();
      run();
    };

    // The one-shot query must resolve/reject within a bounded window; the effect stream is
    // otherwise lazy and would hang if the host never responds.
    const queryTimeout = this._params.queryTimeout ?? QUERY_SERVICE_TIMEOUT;
    const hydrationTimeout = this._params.hydrationTimeout ?? RECORD_HYDRATION_TIMEOUT;
    const expire = () => settle(() => reject(new TimeoutError(queryTimeout, 'index query')));
    let timeout = setTimeout(expire, queryTimeout);
    let unsubscribeProgress = this._params.indexProgress?.on(() => {
      clearTimeout(timeout);
      timeout = setTimeout(expire, queryTimeout);
    });

    cleanup = subscribeStream(
      this._params.runtime,
      this._params.service['QueryService.execQuery']({
        query: JSON.stringify(this._withVersions(query)),
        queryId: String(queryId),
        reactivity: QueryReactivity.ONE_SHOT,
        subscriptionIds: this._subscriptionIds(query),
      }),
      {
        onData: (response) => {
          void (async () => {
            try {
              this._assertResultSpaces(query, response);
              if (settled) {
                return;
              }
              // The host has answered, so the index-query budget is spent; hydration below is
              // bounded per record and must not be charged to it — doing so reported a stalled
              // document as an "index query" timeout, naming the wrong subsystem.
              clearTimeout(timeout);
              unsubscribeProgress?.();
              unsubscribeProgress = undefined;
              const { results, stalled } = await this._mapRecords(
                new Context(),
                queryId,
                query,
                start,
                response.results ?? [],
              );
              if (stalled.length > 0) {
                // A one-shot caller gets no second pass, so a short result would read as the whole
                // set; fail instead, naming the objects that did not load.
                throw new TimeoutError(hydrationTimeout, _describeStall(stalled, response.results?.length ?? 0));
              }
              if (response.executionTime !== undefined) {
                onExecutionTime?.(response.executionTime);
              }
              settle(() => resolve(results));
            } catch (err: any) {
              settle(() => reject(err));
            }
          })();
        },
        onError: (err) => {
          settle(() => reject(err));
        },
      },
    );
  }

  /**
   * Reports the current query as answered-with-nothing, so a subscriber waiting on this source stops
   * waiting. Ignored once the query has been replaced or closed.
   */
  private _fail(queryId: number | undefined): void {
    if (queryId === undefined || this._reactiveQueryId !== queryId) {
      return;
    }
    this._answered = true;
    this.#failed = true;
    this.changed.emit();
  }

  /** Reactive query: pushes results on every host response and remembers the raw records. */
  private _startReactive(query: QueryAST.Query): void {
    const queryId = nextQueryId++;
    this._reactiveQueryId = queryId;
    log('queryIndex', { queryId, query: Query.pretty(Query.fromAst(query)) });

    if (this._streamCleanup) {
      log.warn('Query stream already open');
    }

    this._streamCleanup = subscribeStream(
      this._params.runtime,
      this._params.service['QueryService.execQuery']({
        query: JSON.stringify(this._withVersions(query)),
        queryId: String(queryId),
        reactivity: QueryReactivity.REACTIVE,
        subscriptionIds: this._subscriptionIds(query),
      }),
      {
        onData: (response) => {
          try {
            this.#responses++;
            this.#receivedExecutionTime = response.executionTime;
            if (response.unchanged) {
              // The host re-ran and kept its last answer. A pass in flight publishes this count when it lands.
              if (!this._hydrating) {
                this.#integrated = this.#responses;
                this.#executionTime = this.#receivedExecutionTime;
                this.changed.emit();
              }
              return;
            }
            this._assertResultSpaces(query, response);
            this.#truncated = response.truncated !== undefined;
            // Remember the raw host records so a later local object load can re-hydrate them.
            this._lastRemoteResults = response.results ?? [];
            this._releasedDocumentJsonIds.clear();
            this._scheduleHydrate();
          } catch (err: any) {
            log.catch(err);
            this._fail(queryId);
          }
        },
        onError: (err) => {
          if (err != null && !(err instanceof RpcClosedError)) {
            log.catch(err);
          }
          // Nothing more is coming on this stream; a subscriber waiting for the index must not wait
          // for it forever.
          this._fail(queryId);
        },
      },
    );
  }

  /**
   * Re-hydrate the remembered host records when a referenced object loads locally. This lets index
   * hits that previously failed to load (e.g. timed out before their document arrived) appear once
   * their documents become available, without waiting for a host-side index invalidation.
   */
  private _onObjectsUpdated(event: ObjectUpdate): void {
    // Only reactive queries retain remembered records; one-shot results are not refreshed.
    if (!this._open || this._query == null || this._reactiveQueryId == null) {
      return;
    }
    const records = this._lastRemoteResults;
    if (records == null || records.length === 0) {
      return;
    }

    // Re-hydrate only when an updated object is among the records the host returned. Every local write
    // reaches here, so the check costs the update rather than the record count.
    if (this.#recordKeys?.records !== records) {
      this.#recordKeys = { records, keys: new Set(records.map((record) => recordKey(record.spaceId, record.id))) };
    }
    const keys = this.#recordKeys.keys;
    if (!event.objectIds.some((objectId) => keys.has(recordKey(event.spaceId, objectId)))) {
      return;
    }

    log('re-hydrating index results after object update', { queryId: this._reactiveQueryId, spaceId: event.spaceId });
    // A pass is asynchronous anyway; starting it a microtask later lets a burst of synchronous writes share one.
    if (!this.#hydrateQueued) {
      this.#hydrateQueued = true;
      queueMicrotask(() => {
        this.#hydrateQueued = false;
        this._scheduleHydrate();
      });
    }
  }

  /**
   * Coalesce hydration triggers (stream responses and object updates) into a single serialized loop.
   * Rapid bursts of update events would otherwise launch overlapping passes that supersede each other;
   * instead we run one pass at a time and re-run once more if new triggers arrived while it was in flight.
   */
  private _scheduleHydrate(): void {
    if (this._hydrating) {
      this._hydratePending = true;
      return;
    }
    void this._hydrateLoop();
  }

  /** Hydrate the latest remembered records, set `_results`, and emit — repeating while triggers arrive. */
  private async _hydrateLoop(): Promise<void> {
    this._hydrating = true;
    // The query the pass that throws was hydrating, which a replacement installed meanwhile is not.
    let passQueryId: number | undefined;
    try {
      do {
        this._hydratePending = false;

        const query = this._query;
        const queryId = this._reactiveQueryId;
        passQueryId = queryId;
        if (!this._open || query == null || queryId == null) {
          break;
        }
        const records = this._lastRemoteResults ?? [];
        // Only host responses count as answers; a pass re-run by a local object load answers nothing new.
        const responses = this.#responses;
        const executionTime = this.#receivedExecutionTime;

        const ctx = new Context();
        this._hydrationCtx = ctx;
        const { results, stalled } = await this._mapRecords(ctx, queryId, query, Date.now(), records);
        if (stalled.length > 0) {
          // Non-fatal here: a reactive query re-hydrates these once their documents arrive
          // (see `_onObjectsUpdated`), so the pass publishes what it has.
          log.warn('index hits did not hydrate within the budget', { queryId, stalled });
        }

        // Dropped if the source closed (or was re-opened with a new query) during hydration; a pass
        // queued for the new query still runs.
        if (this._hydrationCtx !== ctx) {
          continue;
        }

        this._results = results;
        this._answered = true;
        this.#integrated = Math.max(this.#integrated, responses);
        this.#executionTime = executionTime;
        this.changed.emit();
      } while (this._hydratePending || this.#integrated < this.#responses);
    } catch (err: any) {
      log.catch(err);
      this._fail(passQueryId);
    } finally {
      this._hydrating = false;
      // A trigger that arrived while the failed pass was running, which nothing else would serve.
      if (this._hydratePending && this._open) {
        this._scheduleHydrate();
      }
    }
  }

  /**
   * Hydrate raw host records into query entries, dropping objects that fail to load or validate, and
   * reporting separately the ids whose hydration outran {@link RECORD_HYDRATION_TIMEOUT} — a stall is
   * not a miss, and each caller answers it differently.
   */
  private async _mapRecords(
    ctx: Context,
    queryId: number,
    query: QueryAST.Query,
    start: number,
    records: readonly QueryService.QueryResult[],
  ): Promise<{ results: SourceEntry[]; stalled: string[] }> {
    log('queryIndex raw results', {
      queryId,
      query: Query.pretty(Query.fromAst(query)),
      length: records.length,
    });

    const kept = await this._oneRecordPerObject(ctx, records);
    const load = await this._placeRows(ctx, kept);
    const hydratedIntoFeedHandle = new Set<string>();
    // One timer per pass, not per record: per-record timers cost ~1s of main thread per 30s on large
    // reactive results. Each chunk restarts the budget, as its records' own timers would have.
    const budget = this._params.hydrationTimeout ?? RECORD_HYDRATION_TIMEOUT;
    let deadline = 0;
    let expire = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onTimer = () => {
      const remaining = deadline - performance.now();
      timer = remaining > 0 ? setTimeout(onTimer, remaining) : undefined;
      if (timer === undefined) {
        expire();
      }
    };
    // Chunked so hydrating a large local result set is not one uninterrupted run of microtasks.
    const processedResults: (SourceEntry | null | typeof STALLED)[] = [];
    try {
      for (const chunk of chunkArray(kept, HYDRATE_RECORDS_PER_YIELD_CHECK)) {
        await yieldOrContinue('smooth');
        deadline = performance.now() + budget;
        const stall = new Promise<typeof STALLED>((resolve) => {
          expire = () => resolve(STALLED);
        });
        timer ??= setTimeout(onTimer, budget);
        processedResults.push(
          ...(await Promise.all(
            chunk.map((result) => this._hydrateRecord(ctx, query, start, result, hydratedIntoFeedHandle, load, stall)),
          )),
        );
      }
    } finally {
      clearTimeout(timer);
    }
    const stalled = kept.filter((_, index) => processedResults[index] === STALLED).map((record) => record.id);
    const results = processedResults.filter((entry) => entry !== STALLED).filter(isNonNullable);

    // Only rewrite the set we just hydrated — a newer host response may have replaced it meanwhile.
    if (hydratedIntoFeedHandle.size > 0 && this._lastRemoteResults === records) {
      this._lastRemoteResults = records.map((record) => {
        if (record.documentJson === undefined || !hydratedIntoFeedHandle.has(record.id)) {
          return record;
        }
        this._releasedDocumentJsonIds.add(record.id);
        return { ...record, documentJson: undefined };
      });
    }

    const resultsWithNoSchema = results.filter((_) => _.result && !Entity.getType(_.result));
    if (resultsWithNoSchema.length > 0) {
      log('unable to resolve schema for queried objects', {
        count: resultsWithNoSchema.length,
        types: Array.dedupe(resultsWithNoSchema.map((_) => _.result && Entity.getTypeURI(_.result)?.toString())),
      });
    }

    log('queryIndex processed results', {
      queryId,
      query: Query.pretty(Query.fromAst(query)),
      fetchedFromIndex: records.length,
      loaded: results.length,
      stalled: stalled.length,
    });

    return { results, stalled };
  }

  /**
   * Places every backed document row of every open database, then returns the loader for document
   * rows: no row's dependencies resolve before a row that is one of them is placed.
   */
  private async _placeRows(ctx: Context, records: readonly QueryService.QueryResult[]): Promise<RowLoader> {
    const bySpace = new Map<string, { row: QueryService.QueryResult; documentId: string }[]>();
    for (const row of records) {
      const isDocumentRow = !row.queueId && row.aggregates === undefined && row.recordJson === undefined;
      if (!isDocumentRow || row.documentId === undefined) {
        continue;
      }
      const rows = bySpace.get(row.spaceId) ?? [];
      rows.push({ row, documentId: row.documentId });
      bySpace.set(row.spaceId, rows);
    }

    const placed = new Map<string, { database: DatabaseImpl; entity: Entity.Unknown }>();
    const load: RowLoader = (row) => {
      const hit = placed.get(row.id);
      return hit
        ? hit.database._entityManager.settleEntity(getObjectCore(hit.entity), { allowDeleted: true })
        : this._resolveIndexedObject(row);
    };
    for (const [spaceId, rows] of bySpace) {
      const database = this._params.graph.getDatabase(SpaceId.make(spaceId));
      if (!(database instanceof DatabaseImpl)) {
        continue;
      }
      for (const chunk of chunkArray(rows, HYDRATE_RECORDS_PER_YIELD_CHECK)) {
        await yieldOrContinue('smooth');
        if (ctx.disposed) {
          return load;
        }
        for (const { row, documentId } of chunk) {
          const entity = database._entityManager.placeIndexRow(EntityId.make(row.id), documentId, () =>
            getSnapshotState(row),
          );
          if (entity) {
            placed.set(row.id, { database, entity });
          }
        }
      }
    }
    return load;
  }

  /**
   * Hydrate one record under a bounded budget. Hydration reaches document loading, which waits on
   * replication and never settles while a document is unavailable; left unbounded it held the
   * caller's whole query open for as long as the index-query budget allowed.
   * `stall` settles when the pass's hydration budget runs out.
   */
  private async _hydrateRecord(
    ctx: Context,
    query: QueryAST.Query,
    start: number,
    result: QueryService.QueryResult,
    hydratedIntoFeedHandle: Set<string>,
    load: RowLoader,
    stall: Promise<typeof STALLED>,
  ): Promise<SourceEntry | null | typeof STALLED> {
    try {
      // The race keeps a handler on the abandoned hydration, so its late rejection is not unhandled.
      return await Promise.race([
        this._filterMapResult(ctx, query, start, result, load, hydratedIntoFeedHandle),
        stall,
      ]);
    } catch (err) {
      if (err instanceof ContextDisposedError) {
        return null;
      }
      throw err;
    }
  }

  private _subscriptionIds(query: QueryAST.Query): string[] | undefined {
    const ids = this._params.objectLoader.subscriptionIds?.(getTargetSpacesForQuery(query));
    return ids?.length ? ids : undefined;
  }

  /**
   * One record per object: an object stored once per schema version matches in each version's document when the
   * host could not resolve its versions, so of those the document the database reads it from is kept.
   */
  private async _oneRecordPerObject(
    ctx: Context,
    records: readonly QueryService.QueryResult[],
  ): Promise<QueryService.QueryResult[]> {
    const byObject = new Map<string, QueryService.QueryResult[]>();
    for (const record of records) {
      if (record.documentId !== undefined && !record.queueId) {
        const key = `${record.spaceId}:${record.id}`;
        byObject.set(key, [...(byObject.get(key) ?? []), record]);
      }
    }
    const dropped = new Set<QueryService.QueryResult>();
    for (const group of byObject.values()) {
      const [{ spaceId, id }] = group;
      const database = group.length > 1 ? this._params.graph.getDatabase(SpaceId.make(spaceId)) : undefined;
      if (!(database instanceof DatabaseImpl)) {
        continue;
      }
      // The choice reads the registry an open database holds; the rows' loads wait for the open too.
      try {
        await cancelWithContext(ctx, database.opened.wait());
      } catch (err) {
        if (err instanceof ContextDisposedError) {
          continue;
        }
        throw err;
      }
      const preferred = database._entityManager.preferredDocument(
        id,
        group.flatMap(({ documentId }) => (documentId === undefined ? [] : [documentId])),
      );
      if (preferred === undefined) {
        continue;
      }
      for (const record of group) {
        if (record.documentId !== preferred) {
          dropped.add(record);
        }
      }
    }
    return dropped.size === 0 ? [...records] : records.filter((record) => !dropped.has(record));
  }

  /** Names the schema versions this client reads, so the host returns an object stored per version once. */
  private _withVersions(query: QueryAST.Query): QueryAST.Query {
    const versionsFor = this._params.versionsFor;
    const spaceIds = getTargetSpacesForQuery(query);
    const versions = versionsFor
      ? [...new Set(spaceIds.length > 0 ? spaceIds.flatMap((spaceId) => versionsFor(spaceId)) : versionsFor())]
      : [];
    return versions.length === 0 ? query : { type: 'options', query, options: { versions } };
  }

  private _assertResultSpaces(query: QueryAST.Query, response: QueryService.QueryResponse): void {
    const targetSpaces = getTargetSpacesForQuery(query);
    if (targetSpaces.length > 0) {
      invariant(
        response.results?.every((r) => targetSpaces.includes(SpaceId.make(r.spaceId))),
        'Result spaceId mismatch',
      );
    }
  }

  /**
   * Hydrate one host record into a query entry, or null if it fails to load or validate. Ids
   * hydrated through a feed handle are added to `hydratedIntoFeedHandle` so the caller can release
   * their retained `documentJson`.
   */
  private async _filterMapResult(
    ctx: Context,
    query: QueryAST.Query,
    queryStartTimestamp: number,
    result: QueryService.QueryResult,
    load: RowLoader,
    hydratedIntoFeedHandle?: Set<string>,
  ): Promise<SourceEntry | null> {
    // A collapsed group carries no object, so there is nothing to load: pass its values through.
    if (result.aggregates !== undefined) {
      return {
        id: result.id,
        match: { rank: result.rank },
        resolution: { source: 'index', time: Date.now() - queryStartTimestamp },
        group: _groupFromRemoteResult(result),
        manifest: result.manifest,
      };
    }

    if (result.recordJson !== undefined) {
      return {
        id: result.id,
        match: { rank: result.rank },
        resolution: { source: 'index', time: Date.now() - queryStartTimestamp },
        record: Object.freeze(JSON.parse(result.recordJson)),
      };
    }

    recordObjectDiagnostic(result.id, () => ({
      objectId: result.id,
      spaceId: result.spaceId,
      loadReason: 'query',
      query: JSON.stringify(query),
    }));

    invariant(SpaceId.isValid(result.spaceId), 'Invalid spaceId');
    invariant(EntityId.isValid(result.id), 'Invalid id');

    // For queue items, hydrate using Obj.fromJSON with ref resolver.
    const documentJsonReleased = result.documentJson === undefined && this._releasedDocumentJsonIds.has(result.id);
    if (result.queueId && (result.documentJson !== undefined || documentJsonReleased)) {
      invariant(EntityId.isValid(result.queueId), 'Invalid queueId');
      const queueEchoUri = EID.make({ spaceId: result.spaceId, entityId: result.queueId });
      const refResolver = this._params.graph.createRefResolver({
        context: { space: result.spaceId, feed: queueEchoUri },
      });
      const database = this._params.graph.getDatabase(result.spaceId);
      // A feed item's parent is the Feed object (whose id equals the queue id). Setting it here mirrors
      // the client feed-handle read path so `Obj.getParent` resolves for index-hydrated feed items.
      const parent = database?.getObjectById(result.queueId);
      // Route through the feed handle so index-hydrated results share identity (and live `Obj.update`
      // semantics) with the same object read via polling or `db.appendToFeed`. When no handle is
      // available (feed service not connected, or the Feed object isn't loaded) we still return a
      // *live* object — feed objects must uniformly follow the live type-spec/API; core-tracked
      // identity and background persistence are unavailable in that degraded state, so a change
      // of the object throws rather than be lost.
      let feedHandle: FeedHandle | undefined;
      if (database instanceof DatabaseImpl) {
        if (Obj.instanceOf(Feed.Feed)(parent)) {
          feedHandle = database._getFeedHandleIfAvailable(queueEchoUri, parent.namespace);
          feedHandle?.setParentEntity(parent);
        } else {
          // Parent Feed not loaded — reuse an already-created handle (correct namespace) if present,
          // but don't mint one at a guessed namespace.
          feedHandle = database._tryGetFeedHandle(queueEchoUri);
        }
      }
      // A record whose JSON we already released on an earlier pass: the feed handle holds the live
      // object under the same id, so re-resolving from its identity map is the whole re-hydration.
      if (documentJsonReleased) {
        const cached = feedHandle?.getCachedObjectById(EntityId.make(result.id));
        if (!cached) {
          return null;
        }
        return {
          id: result.id,
          result: cached,
          match: { rank: result.rank },
          resolution: { source: 'index', time: Date.now() - queryStartTimestamp },
          group: _groupFromRemoteResult(result),
          ..._evidenceFromRemoteResult(result),
        };
      }

      invariant(result.documentJson !== undefined);
      const json = JSON.parse(result.documentJson);
      let object;
      try {
        if (feedHandle) {
          object = await feedHandle.upsertFromJSON(json);
        } else {
          const decoded = await Obj.fromJSON(json, {
            refResolver,
            uri: EID.make({ spaceId: result.spaceId, entityId: result.id }),
            database,
            parent,
          });
          // Nothing would persist a change of this object, and one that only its holder sees reads as stored.
          setChangeGuard(
            decoded,
            () =>
              new FeedItemWriteError(
                { objectId: result.id },
                {
                  message:
                    'Feed item cannot be changed: this client has no feed service to store the change. ' +
                    'Change it through a client that has one, or through an operation that writes the feed.',
                },
              ),
          );
          object = makeDecodedEntityLive(decoded);
        }
      } catch (err) {
        const typeDxn = typeof json[ATTR_TYPE] === 'string' ? json[ATTR_TYPE] : '<unknown>';
        if (!emittedSchemaValidationWarnings.has(typeDxn)) {
          emittedSchemaValidationWarnings.add(typeDxn);
          log.warn('object failed schema validation', { type: typeDxn, error: err });
        }
        return null;
      }
      if (!object) {
        return null;
      }
      if (feedHandle) {
        hydratedIntoFeedHandle?.add(result.id);
      }
      const queryResult: SourceEntry = {
        id: result.id,
        result: object,
        match: { rank: result.rank },
        resolution: { source: 'index', time: Date.now() - queryStartTimestamp },
        group: _groupFromRemoteResult(result),
        ..._evidenceFromRemoteResult(result),
      };
      return queryResult;
    }

    const resolved = await load(result);
    const object = resolved ? await toDeclaredVersion(resolved, query) : resolved;
    if (!object) {
      return null;
    }

    if (ctx.disposed) {
      return null;
    }

    // The host's index lags a local delete: its in-flight response still lists the object, and
    // because results are a union across sources any stale entry resurfaces it after the working
    // set has already dropped it. The local flag is authoritative here.
    if (!matchesDeletedOption(object, query)) {
      return null;
    }

    const queryResult: SourceEntry = {
      id: object.id,
      result: object,
      match: { rank: result.rank },
      resolution: { source: 'index', time: Date.now() - queryStartTimestamp },
      group: _groupFromRemoteResult(result),
      ..._evidenceFromRemoteResult(result),
    };
    return queryResult;
  }

  /**
   * Hydrate an index hit via disk-only load; skip objects whose strong deps
   * are permanently unavailable.
   *
   * The load does not settle while the object's document is unavailable (see
   * `query-api-stall.test.ts`), so the caller time-boxes it in {@link _hydrateRecord} rather than
   * here — a budget on this one step could only drop the object silently.
   */
  private async _resolveIndexedObject(result: QueryService.QueryResult): Promise<Entity.Unknown | undefined> {
    const spaceId = SpaceId.make(result.spaceId);

    return this._params.objectLoader.loadObject({
      spaceId,
      objectId: result.id,
      documentId: result.documentId,
    });
  }

  private _closeStream(): void {
    this._streamCleanup?.();
    this._streamCleanup = undefined;
  }
}

/** Marks a record whose hydration outran its budget, as distinct from one that hydrated to nothing. */
const STALLED = Symbol('stalled');

/** Names the stalled objects in the error a one-shot caller sees, rather than just the elapsed time. */
const _describeStall = (stalled: readonly string[], total: number): string =>
  `index query result hydration (${stalled.length} of ${total} objects did not load: ${stalled.slice(0, 5).join(', ')}${stalled.length > 5 ? ', …' : ''})`;

/**
 * Used for logging.
 */
let nextQueryId = 1;

/**
 * Keyed by the type DXN.
 */
const emittedSchemaValidationWarnings = new Set<string>();

/**
 * Builds the group membership from a wire record; present iff the query has a `groupBy` clause.
 * The host always sends `groupCount` alongside `groupKey`; the `?? 1` floor (a present record
 * implies at least one member) is defensive and matches the working-set source's fallback.
 */
const _groupFromRemoteResult = (result: QueryService.QueryResult): SourceEntry['group'] =>
  result.groupKey !== undefined
    ? {
        key: JSON.parse(result.groupKey),
        count: result.groupCount ?? 1,
        ...(result.aggregates !== undefined ? { aggregates: JSON.parse(result.aggregates) } : {}),
      }
    : undefined;

/** What the host says it evaluated a row at and how it reached it, which the engine revalidates the row against. */
const _evidenceFromRemoteResult = (result: QueryService.QueryResult): Pick<SourceEntry, 'version' | 'paths'> => ({
  ...(result.version && { version: result.version }),
  ...(result.paths && { paths: result.paths }),
});

const recordKey = (spaceId: string, objectId: string): string => `${spaceId}:${objectId}`;

/** Loads the object of a document row. */
type RowLoader = (row: QueryService.QueryResult) => Promise<Entity.Unknown | undefined>;

/** Whether a hydrated object's local deleted flag satisfies the query's `deleted` option. */
const matchesDeletedOption = (object: Entity.Unknown, query: QueryAST.Query): boolean => {
  const deleted = Entity.isDeleted(object);
  switch (getQueryDeletedOption(query)) {
    case 'exclude':
      return !deleted;
    case 'only':
      return deleted;
    case 'include':
      return true;
  }
};
