//
// Copyright 2022 DXOS.org
//

import { type CleanupFn, Event } from '@dxos/async';
import { type BlobBackend } from '@dxos/blob';
import { Context } from '@dxos/context';
import { StackTrace } from '@dxos/debug';
import { type Database, type Entity, Feed, Filter, type Hypergraph, Query, Ref, type Registry, Type } from '@dxos/echo';
import { QueryAST } from '@dxos/echo-protocol';
import {
  type AnyProperties,
  type RefResolverRequest,
  type RefSource,
  TypeSchema,
  batchEvents,
  getStrongDependencies,
  isInstanceOf,
  resolveMergeRedirect,
  setRefResolver,
} from '@dxos/echo/internal';
import { DXN, EFK, EID, EntityId, type SpaceId, type URI } from '@dxos/keys';
import { log } from '@dxos/log';
import { trace } from '@dxos/tracing';
import { entry } from '@dxos/util';

import { BlobManager } from './blob/index.ts';
import { type ItemsUpdatedEvent } from './core-db/index.ts';
import { type LoadBackend, type LoadOpState, LoadOpTable, type LoadResult } from './core-db/load-op.ts';
import { RequestImpl } from './core-db/ref-resolver-request.ts';
import { getObjectCore, isEchoObject } from './echo-handler/index.ts';
import { type DatabaseImpl } from './proxy-db/index.ts';
import {
  LocalQueryEngine,
  type QueryContext,
  QueryResultCache,
  QueryResultImpl,
  type RemoteQuerySource,
} from './query/index.ts';
import { RegistryImpl, type RegistrySource } from './registry/index.ts';

const TRACE_REF_RESOLUTION = false;

/** Milliseconds an entity waits for a registry source to supply its type before it is surfaced without one. */
const REGISTRY_LOAD_TIMEOUT = 5_000;

/**
 * A space database's answer for one id: the live entity, and whether its index holds the id at all — a
 * tombstone of a deleted or merged-away entity counts, so nothing is left for a feed scan to find.
 */
type DatabaseResolution = { readonly entity?: Entity.Unknown; readonly indexed: boolean };

/** A load handed to a space's fallback backend; `backend` and `invocation` are unset once its answers no longer count. */
type FallbackLoad = {
  readonly uri: URI.URI;
  readonly source: RefSource;
  readonly set: Parameters<LoadBackend['load']>[2];
  backend?: LoadBackend;
  /** Tells one call of `backend.load` from another, as a backend can be registered again. */
  invocation?: object;
  state: LoadOpState;
  cancel?: () => void;
};

/** A read of `ref.target` by address: the load it holds, and the refs to notify once that load is answered. */
type AddressRead = {
  request: RefResolverRequest;
  readonly listeners: Set<() => void>;
};

/**
 * Manages cross-space database interactions.
 */
export class HypergraphImpl implements Hypergraph.Hypergraph {
  private readonly _databases = new Map<SpaceId, DatabaseImpl>();

  // TODO(burdon): Space dependency?
  private readonly _owningObjects = new Map<SpaceId, unknown>();
  private readonly _registry: RegistryImpl;
  private readonly _updateEvent = new Event<ItemsUpdatedEvent>();
  private readonly _resolveEvents = new Map<SpaceId, Map<string, Event<Entity.Any>>>();
  private readonly _queryContexts = new Set<LocalQueryEngine>();
  private readonly _querySourceProviders: QuerySourceProvider[] = [];

  // Shares one QueryResult instance (and its subscription) across repeated calls with the same
  // serialized query. Covers both graph and database queries since `DatabaseImpl.query`
  // normalizes scope and delegates here.
  //
  // Replaced (not mutated) on every database registration change: each `QueryResultImpl` embeds
  // a `LocalQueryEngine` snapshot of the database set at creation time. Active (subscribed)
  // results stay valid because `_registerDatabase` adds the new database to `_queryContexts`.
  // Idle (unsubscribed) cached results would not receive those updates and would miss newly
  // registered databases, so we discard them on every topology change.
  #queryResultCache = new QueryResultCache();

  // Coalesced per-URI body loading shared by all resolution requests. Routed to a backend by URI
  // kind / space; closure satisfaction lives in the per-call `RequestImpl`s.
  readonly #loadOpTable = new LoadOpTable((uri) => this.#routeBackend(uri));
  readonly #spaceBackends = new Map<SpaceId, LoadBackend>();
  readonly #fallbackBackends = new Map<SpaceId, LoadBackend>();
  readonly #fallbackLoads = new Map<SpaceId, Set<FallbackLoad>>();
  readonly #addressReads = new Map<EFK.EFK, AddressRead>();
  readonly #blobManager = new BlobManager();

  /** Malformed `echo:` and `echo-fk:` URIs already warned about; a ref is read on every render, so one warning each. */
  readonly #reportedMalformedUris = new Set<string>();

  constructor() {
    this._registry = new RegistryImpl({});
    this._registry.add([Type.Type]);
  }

  get registry(): Registry.Registry {
    return this._registry;
  }

  /**
   * Register a database.
   * @param spaceId Space id.
   * @param spaceKey Space key.
   * @param database Database backend.
   * @param owningObject Database owner, usually a space.
   */
  _registerDatabase(
    spaceId: SpaceId,
    /** @deprecated Use spaceId */
    database: DatabaseImpl,
    owningObject?: unknown,
  ): void {
    this._databases.set(spaceId, database);
    this._owningObjects.set(spaceId, owningObject);
    database._updateEvent.on(this._onUpdate.bind(this));

    const map = this._resolveEvents.get(spaceId);
    if (map) {
      for (const [id, event] of map) {
        const obj = database.getObjectById(id);
        if (obj) {
          log('resolve', { spaceId, objectId: id });
          event.emit(obj);
          map.delete(id);
        }
      }
    }

    for (const context of this._queryContexts.values()) {
      context.addDatabase(database);
    }
    this.#queryResultCache = new QueryResultCache();
  }

  /**
   * @internal
   */
  _unregisterDatabase(spaceId: SpaceId): void {
    // TODO(dmaretskyi): Remove db from query contexts.
    this._databases.delete(spaceId);
    this.#queryResultCache = new QueryResultCache();
  }

  _getOwningObject(spaceId: SpaceId): unknown | undefined {
    return this._owningObjects.get(spaceId);
  }

  // Odd way to define methods types from a typedef.
  declare query: Database.QueryFn;
  static {
    this.prototype.query = this.prototype._query;
  }

  private _query(queryOrFilter: Query.Any | Filter.Any) {
    const selected = Filter.is(queryOrFilter) ? Query.select(queryOrFilter) : queryOrFilter;
    const query = this.#bindAllSpacesScope(selected);
    return this.#queryResultCache.getOrCreate(
      query,
      () => new QueryResultImpl(this._createLiveObjectQueryContext(), query),
    );
  }

  /**
   * Names every registered space on a `from('all-accessible-spaces')` clause, which carries no
   * scopes of its own.
   *
   * The index host answers a space-less query with nothing, so such a query would otherwise see
   * only what the working set already holds — a space nobody has read from in this process
   * contributes no results at all, silently.
   */
  #bindAllSpacesScope(query: Query.Any): Query.Any {
    const spaceIds = [...this._databases.keys()];
    if (spaceIds.length === 0 || !isAllSpacesScope(query.ast)) {
      return query;
    }
    return Query.fromAst(
      bindAllSpacesScope(
        query.ast,
        spaceIds.map((spaceId) => ({ _tag: 'space' as const, spaceId })),
      ),
    );
  }

  /**
   * Creates a reference to an existing object in the database.
   *
   * NOTE: The reference may be dangling if the object is not present in the database.
   *
   * ## Difference from `Ref.fromURI`
   *
   * `Ref.fromURI(dxn)` returns an unhydrated reference. The `.load` and `.target` APIs will not work.
   * `graph.ref(dxn)` is preferable in cases with access to the database.
   *
   */
  makeRef<T extends AnyProperties = any>(uri: URI.URI): Ref.Ref<T> {
    const ref = Ref.fromURI(uri);
    setRefResolver(ref, this.createRefResolver({}));
    return ref;
  }

  /**
   * @internal Reached by `DatabaseImpl` to dispatch blob reads/writes.
   */
  get blobManager(): BlobManager {
    return this.#blobManager;
  }

  registerBlobBackend(name: string, backend: BlobBackend, options?: { default?: boolean }): CleanupFn {
    return this.#blobManager.registerBackend(name, backend, options);
  }

  get defaultBlobStorage(): string {
    return this.#blobManager.defaultStorage;
  }

  getDatabase(spaceId: SpaceId): DatabaseImpl | undefined {
    return this._databases.get(spaceId);
  }

  /**
   * @param hostDb Host database for reference resolution.
   * @param middleware Called with the loaded object. The caller may change the object.
   * @returns Result of `onLoad`.
   */
  createRefResolver({ context = {} }: Hypergraph.RefResolverOptions): Ref.Resolver {
    // TODO(dmaretskyi): Rewrite resolution algorithm with tracks for absolute and relative DXNs.

    // A resolved reference that points at a persisted (db-backed) schema object surfaces as the
    // registered `Type.Type` entity rather than the raw stored object, so consumers see a stable
    // type entity. Other entities pass through unchanged.
    const materializeStoredSchema = (obj: AnyProperties): AnyProperties => {
      if (context.space != null && isInstanceOf(TypeSchema, obj) && Type.getDatabase(obj) != null) {
        return this.getDatabase(context.space)?._getOrRegisterPersistentSchema(obj) ?? obj;
      }
      return obj;
    };

    return {
      resolve: (uri: URI.URI, { source }: { source: RefSource }): RefResolverRequest => {
        const root = this.#loadOpTable.acquire(this.#qualifyToContext(uri, context), source);
        return new RequestImpl(this.#loadOpTable, root, source);
      },

      // TODO(dmaretskyi): Respect `load` flag.
      resolveSync: (uri: URI.URI, load: boolean, onLoad?: () => void) => {
        // Parsed rather than prefix-checked: a malformed `echo:` URI in stored data resolves to nothing
        // instead of throwing out of every caller that walks an object's refs.
        const eid = EID.tryParse(uri);
        if (eid) {
          const res = this._resolveSync(eid, context, onLoad);
          return res ? materializeStoredSchema(res) : undefined;
        }
        const address = EFK.tryParse(uri);
        if (address) {
          return this.#resolveAddressSync(address, load, onLoad);
        }
        if (EID.isEID(uri) || EFK.isEFK(uri)) {
          if (!this.#reportedMalformedUris.has(uri)) {
            this.#reportedMalformedUris.add(uri);
            log.warn('malformed echo reference', { uri, space: context.space });
          }
          return undefined;
        }

        // Registry refs (DXNs) resolve to the entity held in the registry — a type entity by
        // typename DXN, or a keyed entity (operation, skill, etc.) by its key DXN.
        if (DXN.isDXN(uri)) {
          const entity = this._registry.getByURI(uri.toString());
          return entity ? materializeStoredSchema(entity) : undefined;
        }

        return undefined; // Unsupported URI kind.
      },

      resolveLegacy: async (uri, options) => {
        const obj = EFK.isEFK(uri)
          ? await this.#resolveAddressAsync(uri)
          : await this._resolveAsync(uri, context, options);
        return obj ? materializeStoredSchema(obj) : undefined;
      },

      resolveSchema: async (uri) => {
        const beginTime = TRACE_REF_RESOLUTION ? performance.now() : 0;
        let status: string = '';
        try {
          // Static/runtime types are held in the registry (DXN-form, typename-based).
          // Persisted (db-backed) types are resolved from the owning space db (echo-form URIs).
          const typeEntity =
            this.#resolveRegistryType(uri) ??
            (await this._resolveTypeFromDatabase(uri, context)) ??
            (await this.#resolveTypeFromSources(uri));
          if (typeEntity != null) {
            status = 'resolved';
            return Type.getSchema(typeEntity);
          }
          status = 'missing';
          return undefined;
        } finally {
          if (TRACE_REF_RESOLUTION) {
            log.info('resolveSchema', {
              uri: uri.toString(),
              status,
              time: performance.now() - beginTime,
            });
          }
        }
      },

      // Parallel to resolveSchema, but returns the Type.AnyEntity entity itself
      // rather than its underlying Effect Schema. Used by `Obj.fromJSON` (queue
      // and serializer paths) so deserialized objects stamp a TypeEntityId
      // back-reference resolvable via `Obj.getType` / `Entity.getType`.
      resolveType: async (uri) => {
        return (
          this.#resolveRegistryType(uri) ??
          (await this._resolveTypeFromDatabase(uri, context)) ??
          (await this.#resolveTypeFromSources(uri))
        );
      },
    } satisfies Ref.Resolver;
  }

  /**
   * Qualifies a space-less (relative) `echo:` URI with the resolving context's space. Same-space
   * references are persisted relative; cross-space references are persisted absolute (stamped at
   * write time). Routing is by fully-qualified URI, so a relative URI is resolved against the
   * context that requested it. Non-`echo:` and already-qualified URIs pass through unchanged.
   */
  #qualifyToContext(uri: URI.URI, context: Hypergraph.RefResolutionContext): URI.URI {
    const eid = EID.tryParse(uri);
    if (eid == null || !EID.isLocal(eid) || context.space == null) {
      return uri;
    }
    const entityId = EID.getEntityId(eid);
    return entityId != null ? EID.make({ spaceId: context.space, entityId }) : uri;
  }

  /**
   * Route a URI to its resolution backend: registry for `dxn:` and a single-space backend for a
   * space-qualified `echo:` EID. An `echo-fk:` address goes to the fallback backend of the space it
   * names alone, whichever space the ref is in, as a space's own objects are never what it names. A
   * space-less EID is unroutable here — callers qualify relative URIs to a space (via
   * {@link #qualifyToContext} for request roots, or the owning space for discovered strong-dependency
   * edges) before routing.
   */
  #routeBackend(uri: URI.URI): LoadBackend | undefined {
    if (DXN.isDXN(uri)) {
      return this.#registryBackend;
    }
    const address = EFK.tryParse(uri);
    if (address) {
      return this.#registeredFallback(EFK.getSpaceId(address));
    }
    const eid = EID.tryParse(uri);
    if (!eid || EID.getEntityId(eid) == null) {
      return undefined;
    }
    const spaceId = EID.getSpaceId(eid);
    if (spaceId == null) {
      return undefined;
    }
    return this.#entityBackend(spaceId);
  }

  // Registry backend — fully in-memory; effectively `working-set`.
  readonly #registryBackend: LoadBackend = {
    probe: (uri) => {
      const entity = this._registry.getByURI(uri.toString());
      return entity ? { result: entity as AnyProperties, strongDeps: [] } : undefined;
    },
    load: (uri, source, set) => {
      // A registry source is remote, so only a network-ceiling load reaches it; otherwise a probe miss is permanent.
      // Settled synchronously, so without a source an entity of an unknown type surfaces at once.
      if (source !== 'network' || !this._registry.hasSources) {
        set('unavailable', undefined);
        return () => {};
      }
      let cancelled = false;
      // A stalled source must not withhold the entities waiting on it.
      const timer = setTimeout(() => {
        log.warn('registry source did not answer in time', { uri });
        set('unavailable', undefined);
      }, REGISTRY_LOAD_TIMEOUT);
      void this._registry.resolve(uri).then((entity) => {
        clearTimeout(timer);
        if (cancelled) {
          return;
        }
        if (entity === undefined) {
          set('unavailable', undefined);
        } else {
          set('ready', { result: entity as AnyProperties, strongDeps: [] });
        }
      });
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    },
  };

  /**
   * Backend resolving an entity by id within a single space. Cached per space so its identity is
   * stable for the table.
   */
  #entityBackend(spaceId: SpaceId): LoadBackend {
    return entry(this.#spaceBackends, spaceId).orInsert({
      probe: (uri) => this.#probeEntity(uri, spaceId) ?? this.#fallbackBackends.get(spaceId)?.probe(uri),
      load: (uri, source, set) => {
        let cancelled = false;
        let cancelFallback: (() => void) | undefined;
        const cancel = this.#loadEntity(
          uri,
          source,
          (state, result) => {
            const fallback = state === 'unavailable' ? this.#fallbackBackends.get(spaceId) : undefined;
            if (fallback) {
              cancelFallback = this.#loadFromFallback(spaceId, fallback, uri, source, set);
              // A synchronous answer can release the load before its cancellation is known.
              if (cancelled) {
                cancelFallback();
              }
            } else {
              set(state, result);
            }
          },
          spaceId,
        );
        return () => {
          cancelled = true;
          cancel();
          cancelFallback?.();
        };
      },
    }).value;
  }

  /**
   * Registers a backend that resolves the ids of `spaceId` the space's own database and feeds do not hold.
   * It is asked only after they settle `unavailable`, so it adds no cost to an object the space holds.
   * An `echo-fk:` address of the space is asked of it at once, and of nothing else.
   * A space has one: registering another replaces it, and withdraws the rows the earlier one gave by address.
   */
  registerFallbackLoadBackend(spaceId: SpaceId, backend: LoadBackend): void {
    const previous = this.#fallbackBackends.get(spaceId);
    this.#fallbackBackends.set(spaceId, backend);
    const replaced = previous !== undefined && previous !== backend ? previous : undefined;
    if (replaced) {
      this.#withdrawRows(spaceId);
    }
    this.#loadOpTable.retryUnavailable(this.#registeredFallback(spaceId), (uri) => {
      const address = EFK.tryParse(uri);
      if (address) {
        return EFK.getSpaceId(address) === spaceId;
      }
      const eid = EID.tryParse(uri);
      return eid !== undefined && EID.getSpaceId(eid) === spaceId;
    });
    if (replaced) {
      this.#detachFallbackLoads(spaceId, replaced);
    }
  }

  /**
   * Settles `unavailable` each load the backend has not answered, and each it answered by address, so that a ref
   * to a row of a removed mount dangles. A load it answered by id keeps its result.
   * Does nothing when another backend has replaced `backend`.
   */
  unregisterFallbackLoadBackend(spaceId: SpaceId, backend: LoadBackend): void {
    if (this.#fallbackBackends.get(spaceId) === backend) {
      this.#fallbackBackends.delete(spaceId);
      this.#withdrawRows(spaceId);
      this.#detachFallbackLoads(spaceId, backend);
    }
  }

  /** The fallback backend of a space, looked up on each call, since a callback of one load may register another. */
  #registeredFallback(spaceId: SpaceId): LoadBackend {
    return {
      probe: (uri) => this.#fallbackBackends.get(spaceId)?.probe(uri),
      load: (uri, source, set) => {
        const current = this.#fallbackBackends.get(spaceId);
        if (!current) {
          set('unavailable', undefined);
          return () => {};
        }
        return this.#loadFromFallback(spaceId, current, uri, source, set);
      },
    };
  }

  /**
   * Resolves an address from memory and, with `load`, starts a load that calls `onLoad` once answered. The load
   * stays held, so a read of a missing row asks its backend once and a backend registered later answers it.
   */
  #resolveAddressSync(address: EFK.EFK, load: boolean, onLoad?: () => void): AnyProperties | undefined {
    // The ceiling of `ref.load`, which a caller may start in the same tick and which then shares this load.
    const source: RefSource = load ? 'network' : 'working-set';
    const request = new RequestImpl(this.#loadOpTable, this.#loadOpTable.acquire(address, source), source);
    const result = request.getResult();
    if (result || !load) {
      request.abort();
      return result;
    }

    const held = this.#addressReads.get(address);
    const read: AddressRead = { request, listeners: held?.listeners ?? new Set() };
    this.#addressReads.set(address, read);
    held?.request.abort();
    if (onLoad) {
      read.listeners.add(onLoad);
    }
    request.stateChanged.on(() => {
      if (request.state !== 'ready') {
        return;
      }
      const listeners = [...read.listeners];
      read.listeners.clear();
      batchEvents(() => listeners.forEach((listener) => listener()));
      // Held on only for a backend that keeps no row in memory, where the next read would load again.
      if (
        this.#addressReads.get(address) === read &&
        this.#registeredFallback(EFK.getSpaceId(address)).probe(address)
      ) {
        this.#addressReads.delete(address);
        request.abort();
      }
    });
    return undefined;
  }

  async #resolveAddressAsync(address: EFK.EFK): Promise<AnyProperties | undefined> {
    // Held loads keep a failure, so an explicit load asks again.
    const root = this.#loadOpTable.acquire(address, 'network', { retry: true });
    const request = new RequestImpl(this.#loadOpTable, root, 'network');
    try {
      return await request.wait();
    } finally {
      request.abort();
    }
  }

  /** Withdraws every row a backend of the space gave by address, so that nothing serves a row without its mount. */
  #withdrawRows(spaceId: SpaceId): void {
    for (const [address, { request, listeners }] of this.#addressReads) {
      // One with listeners has yet to tell them, so it stays held for the next backend to answer.
      if (EFK.getSpaceId(address) === spaceId && request.state === 'ready' && listeners.size === 0) {
        this.#addressReads.delete(address);
        request.abort();
      }
    }
    this.#loadOpTable.withdrawReady((uri) => {
      const address = EFK.tryParse(uri);
      return address !== undefined && EFK.getSpaceId(address) === spaceId;
    });
  }

  /** Loads from a fallback backend, whose answers count only while it stays registered. */
  #loadFromFallback(
    spaceId: SpaceId,
    backend: LoadBackend,
    uri: URI.URI,
    source: RefSource,
    set: FallbackLoad['set'],
  ): () => void {
    const loads = entry(this.#fallbackLoads, spaceId).orInsert(new Set()).value;
    const load: FallbackLoad = { uri, source, set, state: 'requesting' };
    loads.add(load);
    this.#startFallbackLoad(load, backend);
    return () => {
      loads.delete(load);
      this.#stopFallbackLoad(load);
    };
  }

  #startFallbackLoad(load: FallbackLoad, backend: LoadBackend): void {
    const invocation = {};
    load.backend = backend;
    load.invocation = invocation;
    const cancel = backend.load(load.uri, load.source, (state, result) => {
      if (load.invocation === invocation) {
        load.state = state;
        load.set(state, result);
      }
    });
    // A synchronous answer can release the load before its cancellation is known.
    if (load.invocation === invocation) {
      load.cancel = cancel;
    } else {
      cancel();
    }
  }

  #stopFallbackLoad(load: FallbackLoad): void {
    const cancel = load.cancel;
    load.backend = undefined;
    load.invocation = undefined;
    load.cancel = undefined;
    cancel?.();
  }

  /** Stops the loads `backend` held; the backend registered now takes each it has not answered. */
  #detachFallbackLoads(spaceId: SpaceId, backend: LoadBackend): void {
    for (const load of [...(this.#fallbackLoads.get(spaceId) ?? [])]) {
      // A callback run earlier in this loop may have registered it again.
      if (this.#fallbackBackends.get(spaceId) === backend) {
        return;
      }
      // A listener of a load settled earlier in this loop may have released this one.
      if (load.backend !== backend) {
        continue;
      }
      this.#stopFallbackLoad(load);
      if (load.state === 'ready' || load.state === 'unavailable') {
        continue;
      }
      // Looked up for each load, as a callback run in this loop may have registered another.
      const current = this.#fallbackBackends.get(spaceId);
      const probed = current?.probe(load.uri);
      if (probed) {
        load.set('ready', probed);
      } else if (current) {
        this.#startFallbackLoad(load, current);
      } else {
        load.set('unavailable', undefined);
      }
    }
  }

  /**
   * Synchronous working-set probe for an entity within its space: the local db, then its known feed
   * queues. Resolves regardless of the deleted flag — deletion is filtered by the query pipeline,
   * not by resolution (gating a deleted object's own satisfaction would hide it from deleted-only
   * queries and break re-add).
   */
  #probeEntity(uri: URI.URI, spaceId: SpaceId): LoadResult | undefined {
    const eid = EID.tryParse(uri);
    const entityId = eid ? EID.getEntityId(eid) : undefined;
    if (entityId == null) {
      return undefined;
    }

    for (const candidateSpaceId of [spaceId]) {
      const db = this._databases.get(candidateSpaceId);
      if (db) {
        const core = db.getObjectCoreById(entityId, { load: false });
        if (core != null) {
          const obj = db.getObjectById(entityId, { deleted: true });
          if (obj != null) {
            return { result: obj as AnyProperties, strongDeps: core.getStrongDependencies() };
          }
        }
      }

      if (db) {
        for (const handle of db._knownFeedHandles()) {
          const item = handle.getCachedObjectById(entityId);
          if (item != null) {
            return { result: item as AnyProperties, strongDeps: getStrongDependencies(item) };
          }
        }
      }
    }

    return undefined;
  }

  /**
   * Load an entity's body at the given ceiling across candidate spaces: each local db document
   * (disk-bound unless `network`) and/or its feed queues. Queue items have no definitive "absent"
   * signal, so when at least one known queue could hold the item the op stays `requesting` and polls
   * for replication rather than settling `unavailable`.
   */
  #loadEntity(
    uri: URI.URI,
    source: RefSource,
    set: (state: 'pending' | 'requesting' | 'ready' | 'unavailable', result: LoadResult | undefined) => void,
    spaceId: SpaceId,
  ): () => void {
    const eid = EID.tryParse(uri);
    const entityId = eid ? EID.getEntityId(eid) : undefined;
    if (entityId == null) {
      set('unavailable', undefined);
      return () => {};
    }

    let settled = false;
    let cancelled = false;
    const cleanups: Array<() => void> = [];
    const cleanupAll = () => {
      for (const cleanup of cleanups.splice(0)) {
        cleanup();
      }
    };
    const finishReady = (result: AnyProperties, strongDeps: URI.URI[]) => {
      if (settled || cancelled) {
        return;
      }
      settled = true;
      cleanupAll();
      set('ready', { result, strongDeps });
    };

    const candidateSpaceIds = [spaceId];
    let pendingDb = 0;
    let pendingQueue = 0;
    let queuePolling = false;
    const maybeUnavailable = () => {
      if (!settled && !cancelled && pendingDb === 0 && pendingQueue === 0 && !queuePolling) {
        settled = true;
        cleanupAll();
        set('unavailable', undefined);
      }
    };

    const done = () => settled || cancelled;
    const diskOnly = source !== 'network';
    for (const candidateSpaceId of candidateSpaceIds) {
      const db = this._databases.get(candidateSpaceId);
      let dbAttempt: Promise<unknown> = Promise.resolve();
      if (db) {
        pendingDb++;
        dbAttempt = db
          .loadObjectCoreById(entityId, { diskOnly, returnWithUnsatisfiedDeps: true })
          .then((core) => {
            pendingDb--;
            if (!cancelled && core != null) {
              const obj = db.getObjectById(entityId, { deleted: true });
              if (obj != null) {
                finishReady(obj as AnyProperties, core.getStrongDependencies());
                return;
              }
            }
            maybeUnavailable();
          })
          .catch(() => {
            pendingDb--;
            maybeUnavailable();
          });
      }

      if (db) {
        // An object of the database wins over a feed item with its id.
        const handles = db.hasObject(entityId) ? [] : [...db._knownFeedHandles()];
        if (handles.length > 0) {
          pendingQueue++;
          // A disk load misses definitively, and most ids name document objects, so the feeds (each
          // read whole on a miss) are searched only once the database has not answered.
          void this.#searchFeedHandles(candidateSpaceId, entityId, handles, {
            before: diskOnly ? dbAttempt : undefined,
            done,
          })
            .then((item) => {
              pendingQueue--;
              // Settled by the database: polling now would outlive the cleanup that already ran.
              if (done()) {
                return;
              }
              if (item != null) {
                finishReady(item as AnyProperties, getStrongDependencies(item));
                return;
              }
              // Poll known feed handles so replicated items surface without a fresh request.
              if (handles.length > 0) {
                queuePolling = true;
                for (const handle of handles) {
                  cleanups.push(handle.beginPolling());
                  cleanups.push(
                    handle.updated.on(() => {
                      const cached = handle.getCachedObjectById(entityId);
                      if (cached != null) {
                        finishReady(cached as AnyProperties, getStrongDependencies(cached));
                      }
                    }),
                  );
                }
              }
              maybeUnavailable();
            })
            .catch(() => {
              pendingQueue--;
              maybeUnavailable();
            });
        }
      }
    }

    maybeUnavailable();

    return () => {
      cancelled = true;
      cleanupAll();
    };
  }

  async #searchFeedHandles(
    spaceId: SpaceId,
    entityId: EntityId,
    handles: ReturnType<DatabaseImpl['_knownFeedHandles']>,
    { before, done }: { before?: Promise<unknown>; done?: () => boolean } = {},
  ): Promise<Entity.Unknown | undefined> {
    for (const handle of handles) {
      const cached = handle.getCachedObjectById(entityId);
      if (cached != null) {
        return cached;
      }
    }
    await before;
    for (const handle of handles) {
      if (done?.()) {
        return undefined;
      }
      const [item] = await handle.getObjectsById([entityId]);
      if (item != null) {
        return item;
      }
    }
    if (done?.()) {
      return undefined;
    }
    return this._resolveObjectInSpaceFeeds(spaceId, entityId);
  }

  /**
   * Registers a source that the registry's queries and registry-URI resolution consult for what the registry does not
   * hold, e.g. EDGE's registry of published plugins; what it returns is added to the registry, so it is fetched once.
   * @returns A cleanup function that unregisters the source.
   */
  registerRegistrySource(source: RegistrySource): CleanupFn {
    return this._registry.addSource(source);
  }

  /** A type from the registry, or else from its sources ({@link registerRegistrySource}), which register what they return. */
  async #resolveTypeFromSources(uri: URI.URI): Promise<Type.AnyEntity | undefined> {
    const entity = await this._registry.resolve(uri);
    return entity !== undefined && Type.isType(entity) ? entity : undefined;
  }

  /**
   * Resolve a type entity from the registry by URI, narrowing out any non-type entity that
   * happens to share the URI.
   */
  #resolveRegistryType(uri: URI.URI): Type.AnyEntity | undefined {
    const entity = this._registry.getByURI(uri.toString());
    return entity != null && Type.isType(entity) ? entity : undefined;
  }

  /**
   * @param db
   * @param ref
   * @param onResolve will be weakly referenced.
   */
  private _resolveSync(
    uri: URI.URI,
    context: Hypergraph.RefResolutionContext,
    onResolve?: (obj: Entity.Any) => void,
  ): Entity.Any | undefined {
    const parsedEchoUri = EID.tryParse(uri);
    if (!parsedEchoUri) {
      throw new Error('Unsupported URI kind');
    }

    const spaceId = EID.getSpaceId(parsedEchoUri) ?? context.space;
    const objectId = EID.getEntityId(parsedEchoUri);
    if (spaceId === undefined || objectId === undefined) {
      throw new Error(`Unable to determine the Space to resolve the reference: ${uri}`);
    }

    const db = this._databases.get(spaceId);
    if (db) {
      // Resolve remote reference. Feeds are regular ECHO objects, so a feed URI resolves here.
      const obj = db.getObjectById(objectId);
      if (obj) {
        return obj;
      }
      const survivor = this.#followMergeRedirect(db, objectId);
      if (survivor) {
        return survivor;
      }
    }

    // TODO(dmaretskyi): Consider throwing if space not found.

    recordObjectDiagnostic(objectId, () => ({
      spaceId,
      objectId,
      loadReason: 'reference access',
      loadedStack: new StackTrace().getStack(),
    }));

    if (onResolve) {
      entry(this._resolveEvents, spaceId)
        .orInsert(new Map())
        .deep(objectId)
        .orInsert(new Event())
        .value.on(new Context(), onResolve);
    }
  }

  /**
   * Follow a convergence-key merge redirect to the surviving entity, within the working set.
   *
   * The synchronous counterpart of {@link _followMergeRedirectAsync}: it only sees entities
   * already loaded, so a miss here falls through to the resolve trap rather than being final.
   */
  #followMergeRedirect(db: DatabaseImpl, objectId: EntityId): Entity.Any | undefined {
    const survivor = this.#resolveMergeSurvivorId(db, objectId);
    return survivor !== objectId ? db.getObjectById(survivor) : undefined;
  }

  /** The live end of `objectId`'s redirect chain over the working set — `objectId` itself when none. */
  #resolveMergeSurvivorId(db: DatabaseImpl, objectId: EntityId): EntityId {
    return resolveMergeRedirect(objectId, (id) => {
      const entity = db.getObjectById(id, { deleted: true });
      return entity && isEchoObject(entity) ? getObjectCore(entity).getMergedInto() : undefined;
    });
  }

  private async _resolveAsync(
    uri: URI.URI,
    context: Hypergraph.RefResolutionContext,
    options?: Ref.LoadOptions,
  ): Promise<Entity.Unknown | undefined> {
    const beginTime = TRACE_REF_RESOLUTION ? performance.now() : 0;
    let status: string = '';
    try {
      const parsedEchoUri = EID.tryParse(uri);
      if (parsedEchoUri) {
        const echoUri = EID.getEntityId(parsedEchoUri);
        const echoSpaceId = EID.getSpaceId(parsedEchoUri);
        if (!echoUri) {
          status = 'error';
          throw new Error(`Invalid EID: ${uri}`);
        }
        // Mirrors `_resolveSync`: a cross-space target resolves in its own space's database when that
        // database is open here, and is missing otherwise.
        if (!EID.isLocal(parsedEchoUri) && echoSpaceId !== undefined && echoSpaceId !== context.space) {
          const { entity: obj } = await this._resolveDatabaseObjectAsync(echoSpaceId, echoUri, options);
          status = obj ? 'resolved' : 'missing';
          return obj;
        }

        const feedEchoId = context.feed ? EID.tryParse(context.feed) : undefined;
        if (feedEchoId) {
          const feedSpaceId = EID.getSpaceId(feedEchoId) ?? context.space;
          const queueId = EID.getEntityId(feedEchoId);
          if (feedSpaceId && queueId) {
            const feedEchoUri = EID.make({ spaceId: feedSpaceId, entityId: queueId });
            // An object of the database wins over a feed item with its id, as it does for `Ref.target`.
            if (this._databases.get(feedSpaceId)?.hasObject(echoUri)) {
              const { entity } = await this._resolveDatabaseObjectAsync(feedSpaceId, echoUri, options);
              status = entity ? 'resolved' : 'missing';
              return entity;
            }
            const obj = await this._resolveFeedObjectAsync(feedEchoUri, echoUri);
            if (obj) {
              status = 'resolved';
              return obj;
            }
          }
        }

        if (!context.space) {
          status = 'error';
          throw new Error('Resolving context-free references is not supported');
        }

        // (1) Search space automerge docs first.
        const { entity: obj, indexed } = await this._resolveDatabaseObjectAsync(context.space, echoUri, options);
        if (obj) {
          status = 'resolved';
          return obj;
        }
        // A tombstone means the object was deleted, not that the index has yet to see it, and the feed
        // fallback below downloads every feed in the space whole to find nothing.
        if (indexed) {
          status = 'missing';
          return undefined;
        }

        // (2) Search known feeds in this space for an item with this id.
        const feedObj = await this._resolveObjectInKnownFeeds(context.space, echoUri);
        if (feedObj) {
          status = 'resolved';
          return feedObj;
        }

        status = 'missing';
        return undefined;
      } else if (DXN.isDXN(uri)) {
        // Registry refs (DXNs) resolve to the entity held in the registry — a type entity by
        // typename DXN, or a keyed entity (operation, skill, etc.) by its key DXN — or else from its sources.
        const entity = await this._registry.resolve(uri);
        status = entity ? 'resolved' : 'missing';
        return entity;
      } else {
        status = 'error';
        throw new Error(`Unsupported URI kind: ${uri}`);
      }
    } finally {
      if (TRACE_REF_RESOLUTION) {
        log.info('resolve', {
          uri,
          status,
          time: performance.now() - beginTime,
        });
      }
    }
  }

  /**
   * Search feed-backed handles in this space for an object with the given id.
   * Feed items use ECHO URIs (`echo://spaceId/itemId`) without feed routing, so cross-db refs
   * must resolve without `context.feed`.
   */
  private async _resolveObjectInKnownFeeds(spaceId: SpaceId, objectId: EntityId): Promise<Entity.Unknown | undefined> {
    const db = this._databases.get(spaceId);
    if (!db) {
      return undefined;
    }

    for (const feed of db._knownFeedHandles()) {
      const [obj] = await feed.getObjectsById([objectId]);
      if (obj) {
        return obj;
      }
    }

    return this._resolveObjectInSpaceFeeds(spaceId, objectId);
  }

  /**
   * Fallback: scan persisted {@link Feed.Feed} objects when the SQL index has no entry yet.
   */
  private async _resolveObjectInSpaceFeeds(spaceId: SpaceId, objectId: EntityId): Promise<Entity.Unknown | undefined> {
    const db = this._databases.get(spaceId);
    if (!db) {
      return undefined;
    }

    const feeds = await db.query(Filter.type(Feed.Feed)).run();
    for (const feed of feeds) {
      const feedDXN = Feed.getFeedUri(feed);
      if (!feedDXN) {
        continue;
      }

      try {
        const handle = db._getOrCreateFeedHandle(feedDXN, feed.namespace);
        const [obj] = await handle.getObjectsById([objectId]);
        if (obj) {
          return obj;
        }
      } catch (error) {
        log.warn('failed to resolve object from feed', { spaceId, objectId, feed: feedDXN.toString(), error });
      }
    }

    return undefined;
  }

  private async _resolveDatabaseObjectAsync(
    spaceId: SpaceId,
    objectId: EntityId,
    options?: Ref.LoadOptions,
  ): Promise<DatabaseResolution> {
    const db = this._databases.get(spaceId);
    if (!db) {
      return { indexed: false };
    }
    // A query for an object that is already loaded searches every feed, to answer with the same object.
    const live = this.#getLoadedObject(spaceId, objectId);
    if (live) {
      return { entity: live, indexed: true };
    }
    const select = Query.select(Filter.id(objectId));
    const scoped = options?.deleted === 'include' ? select.options({ deleted: 'include' }) : select;
    const inDatabase = db.hasObject(objectId);
    const [obj] = await db.query(scoped.from(db, { includeFeeds: !inDatabase })).run();
    // A merged-away loser is a redirect, not a tombstone to hand back, so it follows the chain even
    // when the caller asked for deleted entities.
    if (obj && !(isEchoObject(obj) && getObjectCore(obj).getMergedInto() != null)) {
      return { entity: obj, indexed: true };
    }
    const { entity, indexed } = await this._followMergeRedirectAsync(db, objectId);
    return { entity, indexed: indexed || inDatabase };
  }

  /**
   * The database object a query for `objectId` would answer with, when the working set already holds it. Undefined for
   * a deleted or merged-away object and for one whose strong dependencies are not loaded, which the query settles.
   */
  #getLoadedObject(spaceId: SpaceId, objectId: EntityId): Entity.Unknown | undefined {
    const db = this._databases.get(spaceId);
    const core = db?.getObjectCoreById(objectId, { load: false });
    if (!db || !core || core.getMergedInto() != null || !db.areStrongDepsSatisfied(core)) {
      return undefined;
    }
    return db.getObjectById(objectId);
  }

  /**
   * Follow a convergence-key merge redirect to the surviving entity, loading tombstones as needed.
   *
   * A merged-away loser is tombstoned but keeps replicating precisely so a reference that was
   * never rewritten still reaches the winner. An entity that is merely deleted carries no
   * redirect and resolves to nothing, as before.
   */
  private async _followMergeRedirectAsync(db: DatabaseImpl, objectId: EntityId): Promise<DatabaseResolution> {
    let current = objectId;
    let indexed = false;
    for (;;) {
      const [tombstone] = await db
        .query(
          Query.select(Filter.id(current))
            .options({ deleted: 'include' })
            .from(db, { includeFeeds: !db.hasObject(current) }),
        )
        .run();
      indexed ||= tombstone !== undefined;
      const next = tombstone && isEchoObject(tombstone) ? getObjectCore(tombstone).getMergedInto() : undefined;
      // An edge that fails to decrease the id ends the chain, so cycles and forward references
      // terminate without trusting the data.
      if (next === undefined || next >= current) {
        return { indexed };
      }
      const [live] = await db
        .query(Query.select(Filter.id(next)).from(db, { includeFeeds: !db.hasObject(next) }))
        .run();
      if (live) {
        return { entity: live, indexed };
      }
      current = next;
    }
  }

  /**
   * Resolve a persisted (db-backed) type entity from an echo-form URI.
   * Persisted schemas live in the db only (never in the shared registry), so type refs
   * carrying an echo URI (`echo:/<objectId>`) resolve through the owning space db.
   */
  private async _resolveTypeFromDatabase(
    uri: URI.URI,
    context: Hypergraph.RefResolutionContext,
  ): Promise<Type.AnyEntity | undefined> {
    const parsed = EID.tryParse(uri);
    if (!parsed) {
      return undefined;
    }
    const spaceId = EID.getSpaceId(parsed) ?? context.space;
    const objectId = EID.getEntityId(parsed);
    if (spaceId === undefined || objectId === undefined) {
      return undefined;
    }
    const { entity: obj } = await this._resolveDatabaseObjectAsync(spaceId, objectId);
    return obj != null && Type.isType(obj) ? obj : undefined;
  }

  private async _resolveFeedObjectAsync(feedEchoUri: EID.EID, objectId: EntityId): Promise<Entity.Unknown | undefined> {
    const spaceId = EID.getSpaceId(feedEchoUri);
    if (!spaceId) {
      return undefined;
    }
    const db = this._databases.get(spaceId);
    if (!db) {
      return undefined;
    }
    const feedObjectId = EID.getEntityId(feedEchoUri);
    const feed = feedObjectId ? db.getObjectById<Feed.Feed>(feedObjectId) : undefined;
    const handle = db._getOrCreateFeedHandle(feedEchoUri, feed?.namespace);
    const [obj] = await handle.getObjectsById([objectId]);
    return obj;
  }

  registerQuerySourceProvider(provider: QuerySourceProvider): void {
    this._querySourceProviders.push(provider);
    for (const context of this._queryContexts.values()) {
      context.addRemoteSource(provider.create());
    }
    this.#queryResultCache = new QueryResultCache();
  }

  /**
   * Does not remove the provider from active query contexts.
   */
  unregisterQuerySourceProvider(provider: QuerySourceProvider): void {
    const index = this._querySourceProviders.indexOf(provider);
    if (index !== -1) {
      this._querySourceProviders.splice(index, 1);
    }
    this.#queryResultCache = new QueryResultCache();
  }

  private _onUpdate(updateEvent: ItemsUpdatedEvent): void {
    // Heal resolution requests that latched `requesting`/`unavailable` before the object was
    // materialized locally: re-probe the working set for any cached load op now that the object is
    // present, so its dependents (e.g. index-query hydration gated on the strong-dep closure)
    // recompute to `ready` instead of polling/timing out.
    for (const item of updateEvent.itemsUpdated) {
      this.#loadOpTable.refreshFromWorkingSet(EID.make({ spaceId: updateEvent.spaceId, entityId: item.id }));
    }

    const listenerMap = this._resolveEvents.get(updateEvent.spaceId);
    if (listenerMap) {
      batchEvents(() => {
        // TODO(dmaretskyi): We only care about created items.
        for (const item of updateEvent.itemsUpdated) {
          const listeners = listenerMap.get(item.id);
          if (!listeners) {
            continue;
          }
          const db = this._databases.get(updateEvent.spaceId);
          if (!db) {
            continue;
          }
          const entityId = EntityId.isValid(item.id) ? item.id : undefined;
          const obj =
            db.getObjectById(item.id) ?? (entityId !== undefined ? this.#followMergeRedirect(db, entityId) : undefined);
          if (obj) {
            log('resolve', { spaceId: updateEvent.spaceId, objectId: obj.id });
            listeners.emit(obj);
            listenerMap.delete(item.id);
            continue;
          }
          // A merge loser's tombstone loaded before its survivor: `getObjectById` skips tombstones,
          // and the survivor's own load fires under its id, so the wait has to move there or the
          // callbacks stay pending forever.
          const survivorId = entityId !== undefined ? this.#resolveMergeSurvivorId(db, entityId) : undefined;
          if (survivorId !== undefined && survivorId !== item.id) {
            entry(listenerMap, survivorId)
              .orInsert(new Event<Entity.Any>())
              .value.on(new Context(), (survivor) => listeners.emit(survivor));
            listenerMap.delete(item.id);
          }
        }
      });
    }
    this._updateEvent.emit(updateEvent);
  }

  private _createLiveObjectQueryContext(): QueryContext {
    const context = new LocalQueryEngine({
      registry: this._registry,
      resolveRegistry: (query) => this._registry.fetch(Query.fromAst(query)),
      onStart: () => {
        this._queryContexts.add(context);
      },
      onStop: () => {
        this._queryContexts.delete(context);
      },
    });

    for (const database of this._databases.values()) {
      context.addDatabase(database);
    }
    for (const provider of this._querySourceProviders) {
      context.addRemoteSource(provider.create());
    }

    return context;
  }
}

export interface QuerySourceProvider {
  create(): RemoteQuerySource;
}

type ObjectDiagnostic = {
  objectId: string;
  spaceId: string;
  loadReason: string;
  /**
   * Formatted at capture. Storing the `StackTrace` itself would keep this map — which is never
   * pruned — holding an unformatted stack, and an unformatted stack retains the receiver of every
   * frame it captured, i.e. the hypergraph and the whole client graph behind it (DX-1140).
   */
  loadedStack?: string;
  query?: string;
};

/**
 * First load of each object, for the `referenced-objects` diagnostic. Bounded because entries are
 * keyed by object id and never removed: a long-lived host that keeps resolving new objects (a worker
 * syncing a mailbox, say) would otherwise accumulate one entry per object forever. Oldest entries are
 * dropped first, so the diagnostic keeps the most recent loads.
 */
export const OBJECT_DIAGNOSTICS = new Map<string, ObjectDiagnostic>();

const MAX_OBJECT_DIAGNOSTICS = 1_000;

export const recordObjectDiagnostic = (objectId: string, diagnostic: () => ObjectDiagnostic): void => {
  if (OBJECT_DIAGNOSTICS.has(objectId)) {
    return;
  }
  if (OBJECT_DIAGNOSTICS.size >= MAX_OBJECT_DIAGNOSTICS) {
    // Map iteration is insertion-ordered, so the first key is the oldest.
    const oldest = OBJECT_DIAGNOSTICS.keys().next();
    if (!oldest.done) {
      OBJECT_DIAGNOSTICS.delete(oldest.value);
    }
  }
  OBJECT_DIAGNOSTICS.set(objectId, diagnostic());
};

trace.diagnostic({
  id: 'referenced-objects',
  name: 'Referenced Objects (Client)',
  fetch: () => {
    return Array.from(OBJECT_DIAGNOSTICS.values()).map((object) => {
      return {
        objectId: object.objectId,
        spaceId: object.spaceId,
        loadReason: object.loadReason,
        creationStack: object.loadedStack,
        query: object.query,
      };
    });
  },
});

/** True when the query carries a scope clause naming nothing — `from('all-accessible-spaces')`. */
const isAllSpacesScope = (ast: QueryAST.Query): boolean => {
  let found = false;
  QueryAST.visit(ast, (node) => {
    if (node.type === 'from' && node.from._tag === 'scope' && node.from.scopes.length === 0) {
      found = true;
    }
  });
  return found;
};

/**
 * Replaces every empty scope clause with one naming the given spaces.
 *
 * `QueryAST.map` rather than a walk over every value: a filter literal can itself be an object
 * carrying `_tag` and `scopes`, and rewriting one would silently change what the query matches.
 */
const bindAllSpacesScope = (ast: QueryAST.Query, scopes: QueryAST.SpaceScope[]): QueryAST.Query =>
  QueryAST.map(ast, (node) =>
    node.type === 'from' && node.from._tag === 'scope' && node.from.scopes.length === 0
      ? { ...node, from: { ...node.from, scopes } }
      : node,
  );
