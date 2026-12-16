//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';

import { Event, type ReadOnlyEvent, asyncTimeout } from '@dxos/async';
import { type Database, Entity, type Filter, Lens, Query, type QueryResult, Ref, Registry, Type } from '@dxos/echo';
import { filterMatchEntity } from '@dxos/echo-host/filter';
import { EscapedPropPath, type QueryAST } from '@dxos/echo-protocol';
import { invariant } from '@dxos/invariant';
import { DXN, EID, EntityId, PublicKey, URI } from '@dxos/keys';
import { log } from '@dxos/log';
import { getDeep } from '@dxos/util';

import { QueryResultCache } from '../query/index.ts';

/**
 * A registry {@link RegistryImpl} consults for what it does not hold, e.g. EDGE's registry of the types, skills and
 * operations of the plugins it enables. What a source returns is added to the registry, so it is fetched once.
 */
export interface RegistrySource {
  /**
   * The entity a URI addresses: a type by its typename DXN, a keyed entity (a skill, an operation) by its key DXN.
   * Undefined when the source does not know it.
   */
  resolve(uri: URI.URI): Promise<Entity.Unknown | undefined>;

  /**
   * The entities a query that names no key selects, e.g. every type for `Filter.type(Type.Type)`. A source that cannot
   * enumerate omits it, and only keyed lookups reach it.
   */
  query?(query: Query.Any): Promise<readonly Entity.Unknown[]>;
}

/** One `addSource` call: answers count only while it is registered. */
type Registration = { readonly source: RegistrySource };

/**
 * Concrete implementation of the {@link Registry.Registry} interface.
 *
 * All entities (objects, relations, and type-definition entities) are stored in the primary
 * `#entitiesById` map keyed by their (bare) entity id. They are additionally indexed in the
 * secondary `#entitiesByUri` map under every URI that addresses them — a type entity by its
 * typename DXN (or, when persisted, its identifier EID), and a keyed entity (one carrying a
 * `key` in its meta — e.g. operations, skills) by its `dxn:<key>[:<version>]`. Types and
 * non-type entities are indexed uniformly, so {@link Registry.Registry.getByURI} resolves by URI
 * in O(1) without separate per-kind indexes.
 */
export class RegistryImpl implements Registry.Registry {
  readonly [Registry.TypeId]: typeof Registry.TypeId = Registry.TypeId;
  readonly id = PublicKey.random().toHex();
  readonly #changed = new Event<void>();

  /**
   * Primary index: (bare) entity id → entity. Defines membership and identity.
   */
  readonly #entitiesById: Map<string, Entity.Unknown> = new Map();

  /**
   * Secondary index: addressing URI → entity. A single entity may be reachable under multiple
   * URIs (e.g. a keyed entity under both its versioned and unversioned key DXN, or a persisted
   * type under both its typename DXN and identifier EID).
   */
  readonly #entitiesByUri: Map<URI.URI, Entity.Unknown> = new Map();

  /** Kept out of the entity maps, so lists and queries never see lenses. */
  readonly #lenses = new Lens.LensSet();
  readonly #upstream: Registry.Registry | undefined;

  // Shares one QueryResult instance (and its subscription) across repeated calls with the same
  // serialized query against this registry.
  readonly #queryResultCache = new QueryResultCache();

  // One entry per `addSource` call, so an answer from a removed registration is recognized even when the same source
  // was added again.
  #sources: Registration[] = [];
  // A reactive query and its one-shot run ask for the same entity at once; one request answers both.
  readonly #resolving = new Map<string, Promise<Entity.Unknown | undefined>>();
  // What an enumerating source answered stays registered, so each unkeyed query asks it once.
  readonly #fetched = new Map<string, Promise<void>>();
  // The ids each source added, so removing a source takes its entities with it and the registry holds only what live
  // sources publish.
  readonly #provided = new Map<Registration, Set<string>>();

  constructor(options: Registry.Options) {
    this.#upstream = options.upstream;
    if (options.initial) {
      this.add(options.initial);
    }
  }

  get changed(): ReadOnlyEvent<void> {
    return this.#changed;
  }

  get local(): readonly Entity.Unknown[] {
    return Array.from(this.#entitiesById.values());
  }

  /** Whether {@link resolve} can ask anything beyond what the registry holds. */
  get hasSources(): boolean {
    return this.#sources.length > 0;
  }

  add(entities: readonly Entity.Unknown[]): void {
    for (const entity of entities) {
      // An entity added directly is no source's, so removing a source never takes it.
      this.#disown(getEntityId(entity));
      this.#put(entity);
    }
    this.#changed.emit();
  }

  remove(id: string): boolean {
    if (this.#lenses.remove(id)) {
      this.#changed.emit();
      return true;
    }
    if (!this.#delete(id)) {
      return false;
    }
    // The removed entity may be one an enumeration added, so each query enumerates again.
    this.#fetched.clear();
    this.#changed.emit();
    return true;
  }

  /** Drops an entity and its URI index entries without notifying; false when the registry does not hold it. */
  #delete(id: string): boolean {
    const entity = this.#entitiesById.get(id);
    if (entity == null) {
      return false;
    }
    this.#disown(id);
    this.#entitiesById.delete(id);
    // Remove any URI index entries that pointed to this entity.
    for (const [uri, indexed] of this.#entitiesByUri) {
      if (indexed === entity) {
        this.#entitiesByUri.delete(uri);
      }
    }
    return true;
  }

  clear(): void {
    this.#entitiesById.clear();
    this.#entitiesByUri.clear();
    this.#lenses.clear();
    // What an enumeration added is gone, so each query enumerates again.
    this.#fetched.clear();
    this.#provided.clear();
    this.#changed.emit();
  }

  get(id: string): Entity.Unknown | undefined {
    return this.#entitiesById.get(id) ?? this.#upstream?.get(id);
  }

  list(): Entity.Unknown[] {
    if (!this.#upstream) {
      return Array.from(this.#entitiesById.values());
    }
    const out = new Map<string, Entity.Unknown>();
    for (const entity of this.#upstream.list()) {
      out.set(getEntityId(entity), entity);
    }
    for (const [id, entity] of this.#entitiesById) {
      out.set(id, entity);
    }
    return Array.from(out.values());
  }

  // Method type is taken from the typedef so the overloaded `Database.QueryFn` signature is preserved.
  declare query: Database.QueryFn;
  static {
    this.prototype.query = this.prototype._query;
  }

  private _query(query: Query.Any | Filter.Any): QueryResult.QueryResult<unknown> {
    const normalized: Query.Any = Query.is(query) ? query : Query.select(query as Filter.Any);
    return this.#queryResultCache.getOrCreate(normalized, () => new RegistryQueryResult<unknown>(this, normalized));
  }

  lenses(): readonly Lens.Any[] {
    return Lens.shadow(this.#upstream?.lenses() ?? [], this.#lenses.values());
  }

  lensBetween(source: string, target: string): Lens.Any | undefined {
    return Lens.between(this.lenses(), source, target);
  }

  lensesFrom(source: string): readonly Lens.Any[] {
    return Lens.lensesFrom(this.lenses(), source);
  }

  getByURI(uri: string): Entity.Unknown | undefined {
    return this.#entitiesByUri.get(normalizeURI(uri)) ?? this.#upstream?.getByURI(uri);
  }

  /**
   * Adds a source the registry consults for what it does not hold: a query's `run()` asks it first, and so does
   * {@link resolve}. `runSync()` and `results` read only what the registry holds.
   * @returns A function that removes the source.
   */
  addSource(source: RegistrySource): () => void {
    const registration: Registration = { source };
    this.#sources.push(registration);
    // A query enumerated, or a lookup started, before this source was added has not asked it.
    this.#fetched.clear();
    this.#resolving.clear();
    return () => {
      this.#sources = this.#sources.filter((entry) => entry !== registration);
      this.#fetched.clear();
      // A lookup waiting on the removed source must not hold up the next one.
      this.#resolving.clear();
      const provided = this.#provided.get(registration);
      this.#provided.delete(registration);
      if (provided !== undefined && [...provided].map((id) => this.#delete(id)).some(Boolean)) {
        this.#changed.emit();
      }
    };
  }

  /**
   * The entity a URI addresses: from the registry, or else from its sources, which adds it to the registry. Undefined
   * when neither holds it; a failing source reads as one that does not.
   */
  resolve(uri: URI.URI): Promise<Entity.Unknown | undefined> {
    const held = this.#held(uri);
    if (held !== undefined || this.#sources.length === 0) {
      return Promise.resolve(held);
    }
    const pending = this.#resolving.get(uri);
    if (pending !== undefined) {
      return pending;
    }
    const request: Promise<Entity.Unknown | undefined> = this.#askSources(uri).finally(() => {
      // A source change may have replaced this lookup with a newer one, which stays.
      if (this.#resolving.get(uri) === request) {
        this.#resolving.delete(uri);
      }
    });
    this.#resolving.set(uri, request);
    return request;
  }

  /**
   * Asks the sources for what `query` selects and the registry lacks, and adds their answers: the entities its keys
   * (`Filter.key`) name, or for a query that names none, what each enumerating source returns, asked once per query.
   */
  fetch(query: Query.Any): Promise<void> {
    if (this.#sources.length === 0) {
      return Promise.resolve();
    }
    const lookups = keyLookups(query.ast);
    // Keys bound what the query selects only when nothing negates them or adds a branch beside them.
    if (lookups.uris.length > 0 && lookups.bounded) {
      return Promise.all(lookups.uris.map((uri) => this.resolve(uri))).then(() => undefined);
    }
    const id = JSON.stringify(query.ast);
    const pending = this.#fetched.get(id);
    if (pending !== undefined) {
      return pending;
    }
    const request = Promise.all(this.#sources.map((registration) => this.#enumerate(registration, query))).then(
      (answered) => {
        // A failed enumeration is not a completed one: the next run of the query asks again.
        if (!answered.every(Boolean) && this.#fetched.get(id) === request) {
          this.#fetched.delete(id);
        }
      },
    );
    this.#fetched.set(id, request);
    return request;
  }

  /** What the registry holds under `uri`; a bare typename DXN matches the type registered under any version. */
  #held(uri: URI.URI): Entity.Unknown | undefined {
    const held = this.getByURI(uri);
    if (held !== undefined || !DXN.isDXN(uri) || DXN.getVersion(uri) !== undefined) {
      return held;
    }
    // The registry indexes a type only under its versioned DXN.
    const typename = DXN.getName(uri);
    return this.list().find((entity) => Type.isType(entity) && Type.getTypename(entity) === typename);
  }

  async #askSources(uri: URI.URI): Promise<Entity.Unknown | undefined> {
    if (!DXN.isDXN(uri)) {
      return undefined;
    }
    // The live list, not a snapshot: a source added while an earlier one was answering is asked too.
    const asked = new Set<Registration>();
    for (
      let registration = this.#sources.find((entry) => !asked.has(entry));
      registration !== undefined;
      registration = this.#sources.find((entry) => !asked.has(entry))
    ) {
      asked.add(registration);
      // Another lookup may have resolved the URI while this one waited; reuse it rather than register a second copy.
      const resolved = this.#held(uri);
      if (resolved !== undefined) {
        return resolved;
      }
      const { source } = registration;
      // A failing source reads as one that does not know the entity, so resolution reports it missing rather than throws;
      // started inside `then`, so a source that throws synchronously fails the same way.
      const entity = await Promise.resolve()
        .then(() => source.resolve(uri))
        .catch((error) => {
          log.warn('registry source failed', { uri, error });
          return undefined;
        });
      if (entity === undefined) {
        continue;
      }
      const held = this.#held(uri);
      if (held !== undefined) {
        return held;
      }
      // A registration removed while its answer was in flight no longer publishes it.
      if (this.#addFrom(registration, [entity])) {
        return entity;
      }
    }
    return undefined;
  }

  /** Adds what `source` enumerates for `query`; false when it failed, so the query is not marked fetched. */
  async #enumerate(registration: Registration, query: Query.Any): Promise<boolean> {
    const { source } = registration;
    if (source.query === undefined) {
      return true;
    }
    const answer = await Promise.resolve()
      .then(() => source.query?.(query) ?? [])
      .then((entities) => ({ entities }))
      .catch((error) => {
        log.warn('registry source query failed', { error });
        return undefined;
      });
    if (answer === undefined) {
      return false;
    }
    // Matched by its most specific URI as well as id: a source rebuilds each entity under a new id, and only the
    // versioned address tells another version of a key apart from a copy of one already registered or accepted.
    const accepted = new Set<string>();
    const missing = answer.entities.filter((entity) => {
      const identity = getEntityUris(entity).at(-1);
      const id = getEntityId(entity);
      if (this.get(id) !== undefined || accepted.has(id)) {
        return false;
      }
      if (identity !== undefined && (this.#entitiesByUri.get(identity) !== undefined || accepted.has(identity))) {
        return false;
      }
      accepted.add(id);
      if (identity !== undefined) {
        accepted.add(identity);
      }
      return true;
    });
    if (missing.length > 0) {
      this.#addFrom(registration, missing);
    }
    return true;
  }

  /** Registers what a live registration answered; false when it was removed while the answer was in flight. */
  #addFrom(registration: Registration, entities: readonly Entity.Unknown[]): boolean {
    if (!this.#sources.includes(registration)) {
      return false;
    }
    this.add(entities);
    const provided = this.#provided.get(registration) ?? new Set<string>();
    entities.forEach((entity) => provided.add(getEntityId(entity)));
    this.#provided.set(registration, provided);
    return true;
  }

  /** Drops any source's claim on an entity, so that source's removal leaves it alone. */
  #disown(id: string): void {
    for (const provided of this.#provided.values()) {
      provided.delete(id);
    }
  }

  #put(entity: Entity.Unknown): void {
    if (Lens.isLens(entity)) {
      this.#lenses.add(entity);
      return;
    }
    this.#entitiesById.set(getEntityId(entity), entity);

    // Index by every URI that addresses the entity for fast lookup.
    for (const uri of getEntityUris(entity)) {
      this.#entitiesByUri.set(normalizeURI(uri), entity);
    }
  }
}

/**
 * The registry URIs a query's keys (`Filter.key`) name — a type's typename, a skill's or an operation's key, with the
 * filter's version when it gives one — and whether they bound the selection: false when the query negates or unions,
 * since a key inside `not` or beside an `or` branch does not name everything the query can select.
 */
export const keyLookups = (ast: QueryAST.Query): { uris: DXN.DXN[]; bounded: boolean } => {
  const uris = new Map<string, DXN.DXN>();
  let bounded = true;
  const collect = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(collect);
      return;
    }
    if (node === null || typeof node !== 'object') {
      return;
    }
    const type = Reflect.get(node, 'type');
    if (type === 'not' || type === 'or') {
      bounded = false;
    }
    const key = Reflect.get(node, 'metaKey');
    if (typeof key === 'string') {
      const version = Reflect.get(node, 'metaVersion');
      const dxn = DXN.tryMake(typeof version === 'string' ? `dxn:${key}:${version}` : `dxn:${key}`);
      if (dxn !== undefined) {
        uris.set(String(dxn), dxn);
      }
    }
    Object.values(node).forEach(collect);
  };
  collect(ast);
  return { uris: [...uris.values()], bounded };
};

/**
 * Create a new {@link Registry.Registry}.
 */
export const makeRegistry = (options: Registry.Options = {}): Registry.Registry => new RegistryImpl(options);

/**
 * Build an Effect Layer providing a {@link Registry.Registry} with the given options.
 */
export const registryLayer = (options: Registry.Options = {}): Layer.Layer<Registry.Service> =>
  Layer.sync(Registry.Service, () => makeRegistry(options));

/**
 * Build an Effect Layer that delegates to an upstream registry from the Effect environment.
 *
 * @example
 * ```ts
 * const localLayer = registryLayerWithUpstream({ initial: [...] });
 * const stack = Layer.provide(localLayer, upstreamLayer);
 * ```
 */
export const registryLayerWithUpstream = (
  options: Omit<Registry.Options, 'upstream'> = {},
): Layer.Layer<Registry.Service, never, Registry.Service> =>
  Layer.effect(
    Registry.Service,
    Effect.gen(function* () {
      const upstream = yield* Registry.Service;
      return makeRegistry({ ...options, upstream });
    }),
  );

const getEntityId = (entity: Entity.Unknown): string => {
  const id = (entity as { id?: unknown }).id;
  invariant(typeof id === 'string', 'Entity must have a string id');
  return id;
};

/**
 * Returns the identifier EID (`echo:/<objectId>`) under which a persisted
 * (database-attached) type entity is indexed, or `undefined` for in-memory
 * static type declarations. Used to avoid colliding with static schemas that
 * share the same typename/version.
 */
const getPersistedIdentifierDXN = (type: Type.AnyEntity): string | undefined =>
  Type.getDatabase(type) != null && typeof type.id === 'string'
    ? EID.make({ entityId: EntityId.make(type.id) })
    : undefined;

/**
 * Returns the canonical DXN string key for a type entity.
 * Format: `dxn:<typename>:<version>`.
 */
const getTypeDXN = (type: Type.AnyEntity): DXN.DXN => {
  const typename = Type.getTypename(type);
  const version = Type.getVersion(type);
  invariant(typename, 'Type entity must have a typename');
  invariant(version, 'Type entity must have a version');
  return DXN.make(typename, version);
};

/**
 * Returns the key DXN(s) under which a keyed (non-type) entity is indexed.
 * A keyed entity carries a `key` in its meta (e.g. operations, skills); it is reachable
 * under both its versioned (`dxn:<key>:<version>`) and unversioned (`dxn:<key>`) DXN. Returns
 * an empty array for entities without a meta key (which are reachable by id only).
 */
const getEntityKeyDXNs = (entity: Entity.Unknown): DXN.DXN[] => {
  const meta = Entity.getMeta(entity);
  const key = meta?.key;
  if (!key) {
    return [];
  }
  const version = meta?.version;
  const dxns: DXN.DXN[] = [];
  // `key` may be either a raw nsid (`com.example.function`) or an already-canonical
  // DXN (`dxn:com.example.function`); normalize to the bare nsid for construction.
  const nsid = DXN.isDXN(key) ? key.slice('dxn:'.length) : key;
  const unversioned = DXN.tryMake(`dxn:${nsid}`);
  if (unversioned != null) {
    dxns.push(unversioned);
  }
  if (version != null) {
    const versioned = DXN.tryMake(`dxn:${nsid}:${version}`);
    if (versioned != null) {
      dxns.push(versioned);
    }
  }
  return dxns;
};

/**
 * Returns every URI under which an entity is indexed in `#entitiesByUri`:
 * - a type entity by its identifier EID when persisted (indexed ONLY by identifier to avoid
 *   overwriting static schemas that share a typename/version), otherwise by its typename DXN;
 * - a keyed entity by both its versioned and unversioned key DXN.
 * Returns an empty array for entities addressable by id only.
 */
const getEntityUris = (entity: Entity.Unknown): URI.URI[] => {
  if (Type.isType(entity)) {
    const identifierDXN = getPersistedIdentifierDXN(entity);
    if (identifierDXN != null) {
      return [normalizeURI(identifierDXN)];
    }
    try {
      return [getTypeDXN(entity)];
    } catch {
      return [];
    }
  }
  return getEntityKeyDXNs(entity);
};

/**
 * Normalizes a URI string to the canonical key form used by `#entitiesByUri`.
 * Tries `DXN.tryMake` first (validates the type-DXN grammar); falls back to
 * `EID.tryParse` for echo identifier URIs (`echo:/<objectId>`), and finally
 * passes unrecognized strings through unchanged. Both `DXN` and `EID` are
 * branded URIs, so the result is always a {@link URI.URI} key.
 */
const normalizeURI = (uri: string): URI.URI => DXN.tryMake(uri) ?? EID.tryParse(uri) ?? URI.make(uri);

/**
 * Executes a {@link Query.Query} against a {@link Registry.Registry}.
 *
 * Only AST nodes that can be evaluated locally against an in-memory entity collection are supported:
 * - `select` clauses applied to plain {@link QueryAST.Filter} nodes (object, key, tag, props, etc.).
 * - Boolean combinators (`and`, `or`, `not`) within filters.
 * - `limit` clauses.
 * - `from` and `options` clauses — unwrapped; scope is ignored (a direct registry query always
 *   targets the registry's own entities).
 *
 * Full-text filters evaluate in memory as case-insensitive all-terms containment, not ranked FTS.
 * Outgoing reference traversal (`reference`) follows refs to targets they hold or the registry resolves.
 * Vector search, other traversals, ordering, and timestamp filters are not supported.
 */
class RegistryQueryResult<T> implements QueryResult.QueryResult<T> {
  readonly #registry: RegistryImpl;
  readonly #query: Query.Query<T>;

  constructor(registry: RegistryImpl, query: Query.Query<T>) {
    this.#registry = registry;
    this.#query = query;
  }

  get entries(): QueryResult.Entry<T>[] {
    return this.runSyncEntries();
  }

  get results(): T[] {
    return this.runSync();
  }

  /** The registry is matched in memory on every read, so its answer is always whole and current. */
  get completeness(): QueryResult.Completeness {
    return 'complete';
  }

  get sources(): readonly QueryResult.SourceState[] {
    return [{ source: 'registry', state: 'answered', answers: 0 }];
  }

  async run(options?: QueryResult.RunOptions): Promise<T[]> {
    await this.#fetch(options);
    return this.runSync();
  }

  async runEntries(options?: QueryResult.RunOptions): Promise<QueryResult.Entry<T>[]> {
    await this.#fetch(options);
    return this.runSyncEntries();
  }

  /** Asks the registry's sources for what the query selects; a stalled source must not hold the query past its timeout. */
  async #fetch(options: QueryResult.RunOptions | undefined): Promise<void> {
    const fetched = this.#registry.fetch(this.#query);
    await (options?.timeout === undefined ? fetched : asyncTimeout(fetched, Math.max(0, options.timeout))).catch(
      (error) => log('registry sources did not answer; using what the registry holds', { error }),
    );
  }

  runSync(): T[] {
    return this.runSyncEntries()
      .filter((entry): entry is QueryResult.Entry<T> & { result: T } => entry.result !== undefined)
      .map((entry) => entry.result);
  }

  runSyncEntries(): QueryResult.Entry<T>[] {
    const matches = executeQuery(this.#registry, this.#query.ast);
    return matches.map((entity): QueryResult.Entry<T> => ({
      id: getEntityId(entity),
      // `executeQuery` only knows `Entity.Unknown`; the caller's `T` is verified by `#query`'s own
      // filter/select AST at construction time, not by the compiler.
      result: entity as T,
      resolution: { source: 'registry', time: 0 },
    }));
  }

  async first(options?: QueryResult.RunOptions): Promise<T> {
    const results = await this.run(options);
    invariant(results.length > 0, 'No results');
    return results[0];
  }

  async firstOrUndefined(options?: QueryResult.RunOptions): Promise<T | undefined> {
    return (await this.run(options))[0];
  }

  subscribe(callback?: (query: QueryResult.QueryResult<T>) => void): () => void {
    if (!callback) {
      return () => {};
    }
    return this.#registry.changed.on(() => callback(this));
  }

  #atom: Atom.Atom<T[]> | undefined = undefined;

  get atom(): Atom.Atom<T[]> {
    if (!this.#atom) {
      this.#atom = Atom.make((get) => {
        const unsubscribe = this.subscribe(() => {
          get.setSelf(this.runSync());
        });
        get.addFinalizer(unsubscribe);
        return this.runSync();
      });
    }
    return this.#atom;
  }
}

const executeQuery = (registry: Registry.Registry, ast: QueryAST.Query): Entity.Unknown[] => {
  switch (ast.type) {
    case 'select':
      return registry.list().filter((entity) => matchFilter(ast.filter, entity));
    case 'filter': {
      const selection = executeQuery(registry, ast.selection);
      return selection.filter((entity) => matchFilter(ast.filter, entity));
    }
    case 'limit': {
      const inner = executeQuery(registry, ast.query);
      return inner.slice(0, ast.limit);
    }
    case 'skip': {
      const inner = executeQuery(registry, ast.query);
      return inner.slice(ast.skip);
    }
    // Scope (`from`) and `options` are unwrapped: a direct registry query ignores scope.
    case 'from':
      return executeQuery(registry, ast.query);
    case 'options':
      return executeQuery(registry, ast.query);
    case 'reference-traversal': {
      const anchors = executeQuery(registry, ast.anchor);
      const path = EscapedPropPath.unescape(ast.property);
      const seen = new Set<string>();
      return anchors.flatMap((anchor) =>
        propertyRefs(getDeep(anchor, path)).flatMap((ref) => {
          const target = ref.peek() ?? registry.getByURI(ref.uri);
          if (target === undefined || seen.has(getEntityId(target))) {
            return [];
          }
          seen.add(getEntityId(target));
          return [target];
        }),
      );
    }
    default:
      throw new Error(`Query clause not supported by registry: ${(ast as { type: string }).type}`);
  }
};

/** A property's refs as an outgoing traversal follows them: the ref, an array's, or a map's (`Record<string, Ref>`). */
const propertyRefs = (value: unknown): Ref.Unknown[] => {
  if (Ref.isRef(value)) {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.filter(Ref.isRef);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).filter(Ref.isRef);
  }
  return [];
};

const matchFilter = (filter: QueryAST.Filter, entity: Entity.Unknown): boolean => filterMatchEntity(filter, entity);
