//
// Copyright 2026 DXOS.org
//

import { Event } from '@dxos/async';
import { type AnyProperties, type RefSource } from '@dxos/echo/internal';
import { type URI } from '@dxos/keys';

/**
 * Resolution states of a load op's BODY tier (never the closure):
 * - `pending`: created, not yet started (one-way entry state; never re-entered).
 * - `requesting`: the backend is loading the body.
 * - `ready`: the body is materialized in the working set; {@link LoadOp.result} is non-null.
 * - `unavailable`: unreachable at the pursued ceiling.
 */
export type LoadOpState = 'pending' | 'requesting' | 'ready' | 'unavailable';

/**
 * Result of a working-set probe / completed load: the materialized entity plus its direct
 * strong-dependency URIs (computed store-side, where the raw references are reliably readable).
 */
export interface LoadResult {
  result: AnyProperties;
  strongDeps: URI.URI[];
}

/**
 * A coalesced, per-URI body-loading operation shared by all live requests referencing the URI.
 * Tracks only the body tier; closure satisfaction lives in the request layer.
 */
export interface LoadOp {
  readonly uri: URI.URI;
  /** Highest ceiling currently pursued; only ever escalated, never lowered. */
  maxCeiling: RefSource;
  state: LoadOpState;
  /**
   * The materialized entity, held weakly — held strongly, this table would be the reason every
   * entity a query ever touched stays resident, since an op outlives the read that created it.
   */
  get result(): AnyProperties | null;
  set result(value: AnyProperties | null);
  /** Direct strong-dep URIs of {@link result}; empty unless `state === 'ready'`. */
  strongDeps: URI.URI[];
  /** Fires on any state / result / strongDeps change. */
  readonly changed: Event<void>;
  /** Number of live requests referencing this op. */
  refcount: number;
  /** Backend IO cancellation, set while loading. */
  cancel?: () => void;
}

/**
 * Drives a {@link LoadOp}'s state. Each backend owns a URI kind / space.
 */
export interface LoadBackend {
  /** Synchronous working-set probe; never performs IO. */
  probe(uri: URI.URI): LoadResult | undefined;

  /**
   * Begin loading the body at the given ceiling (always ≥ `disk`); drives the op via `set`.
   * Returns a cancellation function.
   */
  load(uri: URI.URI, source: RefSource, set: (state: LoadOpState, result: LoadResult | undefined) => void): () => void;
}

const CEILING_RANK: Record<RefSource, number> = { 'working-set': 0, 'disk': 1, 'network': 2 };

const isHigherCeiling = (a: RefSource, b: RefSource): boolean => CEILING_RANK[a] > CEILING_RANK[b];

/**
 * Owns the set of coalesced {@link LoadOp}s. Dedup lives here, below the resolver: each URI has at
 * most one in-flight op; requests share it and refcount it.
 */
export class LoadOpTable {
  readonly #ops = new Map<URI.URI, LoadOp>();

  constructor(private readonly _routeBackend: (uri: URI.URI) => LoadBackend | undefined) {}

  /**
   * Acquire (create-or-reuse) the op for `uri` at the given ceiling, incrementing its refcount.
   * Escalates the ceiling (and re-invokes the backend) when a higher tier is requested. With `retry`, asks the
   * backend again for a body it did not have before.
   */
  acquire(uri: URI.URI, source: RefSource, { retry = false }: { retry?: boolean } = {}): LoadOp {
    const existing = this.#ops.get(uri);
    if (existing) {
      existing.refcount++;
      // `ready` with no result means the entity was collected since; without a re-probe this op
      // would answer every future resolution of the URI with `undefined`.
      if (existing.state === 'ready' && existing.result == null) {
        const probed = this._routeBackend(uri)?.probe(uri);
        if (probed) {
          this.#set(existing, 'ready', probed);
        } else if (source !== 'working-set') {
          this.#startLoad(existing, existing.maxCeiling);
        }
      }
      if (existing.state === 'unavailable') {
        // The entity can have come into memory by another way than this op, which nothing told it of.
        this.refreshFromWorkingSet(uri);
      }
      if (isHigherCeiling(source, existing.maxCeiling)) {
        existing.maxCeiling = source;
        if (existing.state !== 'ready') {
          this.#startLoad(existing, source);
        }
      } else if (retry && existing.state === 'unavailable') {
        this.#startLoad(existing, existing.maxCeiling);
      }
      return existing;
    }

    let resultRef: WeakRef<AnyProperties> | null = null;
    const op: LoadOp = {
      uri,
      maxCeiling: source,
      state: 'pending',
      get result() {
        return resultRef?.deref() ?? null;
      },
      set result(value: AnyProperties | null) {
        resultRef = value == null ? null : new WeakRef(value);
      },
      strongDeps: [],
      changed: new Event<void>(),
      refcount: 1,
    };
    this.#ops.set(uri, op);

    const backend = this._routeBackend(uri);
    // Always probe the working set first.
    const probed = backend?.probe(uri);
    if (probed) {
      op.state = 'ready';
      op.result = probed.result;
      op.strongDeps = probed.strongDeps;
      return op;
    }

    if (source === 'working-set' || backend == null) {
      op.state = 'unavailable';
      return op;
    }

    this.#startLoad(op, source);
    return op;
  }

  /**
   * Re-probe the working set for the cached op at `uri` (if any) and promote it to `ready` when the
   * entity is now materialized. Lets a local materialization (e.g. `db.add`) heal an op that latched
   * `requesting`/`unavailable` while the entity was absent: the working-set tier is the cheapest and
   * authoritative, so a hit settles the op regardless of any in-flight higher-ceiling load (whose IO
   * is cancelled). No-op when no op is cached for the URI — nothing is waiting on it.
   */
  refreshFromWorkingSet(uri: URI.URI): void {
    const op = this.#ops.get(uri);
    if (op == null || op.state === 'ready') {
      return;
    }
    const probed = this._routeBackend(uri)?.probe(uri);
    if (probed == null) {
      return;
    }
    op.cancel?.();
    op.cancel = undefined;
    this.#set(op, 'ready', probed);
  }

  /**
   * Ask a backend registered late for the held ops its space settled `unavailable` without it.
   * An op stays `unavailable` until the backend has the entity, so no settled request goes back to waiting.
   */
  retryUnavailable(backend: LoadBackend, serves: (uri: URI.URI) => boolean): void {
    for (const op of [...this.#ops.values()]) {
      // A listener of an op settled earlier in this loop may have released this one.
      if (op.refcount === 0 || op.state !== 'unavailable' || !serves(op.uri)) {
        continue;
      }
      const probed = backend.probe(op.uri);
      if (probed) {
        // A backend registered earlier may still be loading, and its late answer would overwrite this one.
        op.cancel?.();
        op.cancel = undefined;
        this.#set(op, 'ready', probed);
      } else if (op.maxCeiling !== 'working-set') {
        op.cancel?.();
        this.#setCancel(
          op,
          backend.load(op.uri, op.maxCeiling, (state, result) => {
            // Progress would put a settled request back to waiting.
            if (state === 'ready' || state === 'unavailable') {
              this.#set(op, state, result);
            }
          }),
        );
      }
    }
  }

  /**
   * Withdraw the answer of each held op whose backend is gone, whoever holds it.
   * An op still loading is left to the caller, which knows whether another backend takes it.
   */
  withdrawReady(served: (uri: URI.URI) => boolean): void {
    for (const op of [...this.#ops.values()]) {
      // A listener of an op withdrawn earlier in this loop may have released this one.
      if (op.refcount === 0 || op.state !== 'ready' || !served(op.uri)) {
        continue;
      }
      op.cancel?.();
      op.cancel = undefined;
      this.#set(op, 'unavailable', undefined);
    }
  }

  /**
   * Decrement the refcount; at zero, cancel IO and drop the op (does not evict the entity from its
   * backing store's working set).
   */
  release(op: LoadOp): void {
    if (--op.refcount > 0) {
      return;
    }
    op.cancel?.();
    op.cancel = undefined;
    this.#ops.delete(op.uri);
  }

  /** @internal Testing / introspection. */
  get size(): number {
    return this.#ops.size;
  }

  #startLoad(op: LoadOp, source: RefSource): void {
    const backend = this._routeBackend(op.uri);
    if (backend == null) {
      this.#set(op, 'unavailable', undefined);
      return;
    }
    op.cancel?.();
    op.state = 'requesting';
    this.#setCancel(
      op,
      backend.load(op.uri, source, (state, result) => this.#set(op, state, result)),
    );
  }

  /** A listener of a synchronous answer can release the op before its cancellation is known. */
  #setCancel(op: LoadOp, cancel: () => void): void {
    if (op.refcount > 0) {
      op.cancel = cancel;
    } else {
      cancel();
    }
  }

  #set(op: LoadOp, state: LoadOpState, result: LoadResult | undefined): void {
    // `pending` is a one-way entry state; never re-enter it.
    const nextState = state === 'pending' ? 'requesting' : state;
    const nextResult = result?.result ?? null;
    const nextDeps = result?.strongDeps ?? [];
    if (op.state === nextState && op.result === nextResult && sameUris(op.strongDeps, nextDeps)) {
      return;
    }
    op.state = nextState;
    op.result = nextResult;
    op.strongDeps = nextDeps;
    op.changed.emit();
  }
}

const sameUris = (a: URI.URI[], b: URI.URI[]): boolean =>
  a.length === b.length && a.every((uri, index) => uri === b[index]);
