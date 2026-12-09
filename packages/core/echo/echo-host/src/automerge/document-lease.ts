//
// Copyright 2026 DXOS.org
//

import * as A from '@automerge/automerge';
import {
  type AutomergeUrl,
  type DocHandle,
  type DocHandleChangePayload,
  type DocumentId,
  type DocumentQuery,
  type QueryState,
  type UrlHeads,
  encodeHeads,
} from '@automerge/automerge-repo';

import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';

import { type HandleQueryState, readyHandle } from './handle-state.ts';

/**
 * How a lease reaches its document: `open` faults it in if it is not loaded, `peek` never does —
 * teardown has to be able to detach a listener without resurrecting an evicted document.
 */
export type DocumentResolver<T> = {
  open: () => DocumentQuery<T>;
  peek: () => DocumentQuery<T> | undefined;
};

/** What a subscriber learns about a leased document — never the handle. */
export type DocumentLeaseState = {
  state: HandleQueryState;
};

/** The one event a holder can observe on the leased document. */
export type DocumentLeaseEvent = 'change';

type ChangeListener<T> = (payload: DocHandleChangePayload<T>) => void;

/** Where a listener is attached: on a handle, or waiting for the document to become ready. */
type Registration<T> = { handle: DocHandle<T> } | { pending: () => void };

/**
 * A borrowed reference to one loaded document, held for as long as the holder needs it.
 *
 * The repo caches a document until it is removed from the cache, so residency has to be decided by
 * the host rather than by the repo: a lease records that decision. The underlying `DocHandle` is
 * never handed out — a holder that captured one would keep reading (and writing) a document the host
 * has since evicted, and no reference count could see it — so every operation goes through the lease
 * and stops working the moment it is disposed.
 *
 * Disposal is idempotent and, being `Symbol.dispose`, is usually written as `using lease = ...`.
 * A holder that outlives its scope (a subscription, a space root) keeps the lease in a field and
 * disposes it in its own teardown.
 */
export class DocumentLease<T = any> implements Disposable {
  #release: (() => void) | undefined;

  /**
   * `#private` rather than a TypeScript `private`, which survives compilation: the resolver is a
   * route to the raw `DocHandle`, and a holder that reached it could use one the host has evicted.
   */
  readonly #resolve: DocumentResolver<T>;

  /** Where each listener is registered, so it is detached from that handle — see {@link off}. */
  readonly #listeners = new Map<ChangeListener<T>, Registration<T>>();

  /**
   * The query is resolved through the registry rather than captured, because an eviction of the same
   * document may still be draining: a lease taken during that window must operate on the query the
   * repo holds after it, not the one being torn down.
   */
  constructor(
    private readonly _documentId: DocumentId,
    resolve: DocumentResolver<T>,
    release: () => void,
  ) {
    this.#resolve = resolve;
    this.#release = release;
  }

  /** Readable after disposal: an id is not a claim on the document. */
  get documentId(): DocumentId {
    return this._documentId;
  }

  /** Derived from the id, so it reads the same whether or not the document is loaded. */
  get url(): AutomergeUrl {
    return `automerge:${this._documentId}` as AutomergeUrl;
  }

  /** Readiness of the document. */
  get state(): HandleQueryState {
    return this.#query.state().status;
  }

  /** The document's stored history is applied in full; what {@link waitUntilReady} waits for. */
  get loaded(): boolean {
    return this.state === 'ready';
  }

  get disposed(): boolean {
    return this.#release === undefined;
  }

  /**
   * The document, or an empty document while it is still loading — check {@link state}
   * (or await {@link waitUntilReady}) when the difference matters.
   */
  doc(): A.Doc<T> {
    return this.#handle?.doc() ?? A.init<T>();
  }

  /** Heads of the document as loaded now — none while it is still loading. */
  heads(): UrlHeads {
    return this.#handle?.heads() ?? encodeHeads([]);
  }

  /**
   * Mutates the document. Applied at once, so the next read sees it; persisting is the repo's, and a failure to
   * persist is logged here and fails every later change and `flush` of the document.
   */
  change(callback: A.ChangeFn<T>, options?: A.ChangeOptions<T>): void {
    const handle = this.#handle;
    invariant(handle, `Document ${this._documentId} is not ready.`);
    handle.change(callback, options).catch((err) => {
      log.error('failed to store a change', { documentId: this._documentId, err });
    });
  }

  /** Mutates the document as of `heads`, resolving to the resulting heads, or undefined if none applied. */
  async changeAt(
    heads: UrlHeads,
    callback: A.ChangeFn<T>,
    options?: A.ChangeOptions<T>,
  ): Promise<UrlHeads | undefined> {
    const handle = this.#handle;
    invariant(handle, `Document ${this._documentId} is not ready.`);
    return handle.changeAt(heads, callback, options);
  }

  /**
   * Resolves once the document is loaded, rejects if the query fails or the document is deleted.
   *
   * `'unavailable'` is transient rather than terminal — the query reports it while no peer serves the
   * document yet — so this waits through it.
   */
  async waitUntilReady(): Promise<void> {
    const query = this.#query;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let unsubscribe: (() => void) | undefined;
      const settle = (state: QueryState<T>) => {
        if (settled) {
          return;
        }
        if (state.status === 'ready') {
          settled = true;
          resolve();
        } else if (state.status === 'failed') {
          settled = true;
          reject(state.error);
        } else if (state.status === 'deleted') {
          settled = true;
          reject(new Error(`Document ${this._documentId} was deleted.`));
        }
        if (settled) {
          unsubscribe?.();
        }
      };
      // Called synchronously with the current state, so a ready document settles before this returns.
      unsubscribe = query.subscribe(settle);
      if (settled) {
        unsubscribe();
      }
    });
  }

  /** Registers a listener on the document, from the moment it is ready; a later eviction detaches it. */
  on(event: DocumentLeaseEvent, listener: ChangeListener<T>): void {
    this.#attach(listener, false);
  }

  /**
   * Removes a listener from the handle it was registered on, not from whatever the document resolves
   * to now: an eviction and re-acquisition swaps the handle, so detaching from the current one would
   * strip a listener another lease registered. It also never faults a document in, so teardown after
   * an eviction (or after the repo closed) cannot resurrect one.
   */
  off(event: DocumentLeaseEvent, listener: ChangeListener<T>): void {
    const registration = this.#listeners.get(listener);
    this.#listeners.delete(listener);
    if (registration && 'pending' in registration) {
      registration.pending();
      return;
    }
    const peeked = this.#resolve.peek();
    const handle = registration?.handle ?? (peeked ? readyHandle(peeked.state()) : undefined);
    handle?.off('change', listener);
  }

  /** Registers a one-shot listener; see {@link on} for when it is attached. */
  once(event: DocumentLeaseEvent, listener: ChangeListener<T>): void {
    this.#attach(listener, true);
  }

  /**
   * Observes readiness transitions, starting with the current state. Returns an unsubscribe function.
   *
   * Only the state is handed out: the query's own payload carries the `DocHandle`, which a
   * subscriber could keep past disposal.
   */
  subscribe(callback: (state: DocumentLeaseState) => void): () => void {
    return this.#query.subscribe((state) => callback({ state: state.status }));
  }

  [Symbol.dispose](): void {
    const release = this.#release;
    this.#release = undefined;
    release?.();
  }

  #attach(listener: ChangeListener<T>, once: boolean): void {
    const register = (handle: DocHandle<T>) => {
      this.#listeners.set(listener, { handle });
      if (once) {
        handle.once('change', listener);
      } else {
        handle.on('change', listener);
      }
    };
    const handle = this.#handle;
    if (handle) {
      register(handle);
      return;
    }
    let attached = false;
    let unsubscribe: (() => void) | undefined;
    unsubscribe = this.#query.subscribe((state) => {
      const ready = readyHandle(state);
      if (!ready || attached) {
        return;
      }
      attached = true;
      unsubscribe?.();
      register(ready);
    });
    if (attached) {
      unsubscribe();
    } else {
      this.#listeners.set(listener, { pending: () => unsubscribe?.() });
    }
  }

  /** The document's handle once it is ready. */
  get #handle(): DocHandle<T> | undefined {
    return readyHandle(this.#query.state());
  }

  get #query(): DocumentQuery<T> {
    this.#assertLive();
    return this.#resolve.open();
  }

  #assertLive(): void {
    invariant(this.#release !== undefined, 'Document lease has been disposed.');
  }
}

export type DocumentLeaseRegistryParams = {
  /** Opens (or returns the cached) query for a document — the one place the repo is consulted. */
  open: (documentId: DocumentId) => DocumentQuery<any>;

  /**
   * Drops the document from the repo cache once nothing holds it. Runs after the last lease is
   * disposed. Eviction is asynchronous, so a lease can be taken while it runs: `isCancelled` must be
   * consulted after every await, and the document left alone once it reads true.
   *
   * Resolves `false` when the document was left resident (still loading, or the drop failed), which
   * puts it back in the queue for a later attempt.
   */
  evict: (documentId: DocumentId, isCancelled: () => boolean) => Promise<boolean>;

  /**
   * How long a document stays resident after its last lease is disposed. Faulting a document back in
   * costs a load from storage, so a document released between two passes of the same workload has to
   * survive the gap rather than be evicted into it.
   */
  evictionDelay?: number;

  /**
   * How many released documents stay resident regardless of age — the most recently released ones.
   * A floor keeps the hot working set loaded on a host whose whole workload is shorter than the
   * delay, and bounds nothing else: leased documents are never counted against it.
   */
  minResidentDocuments?: number;

  /** How many released documents may wait out the delay. Past it the oldest are evicted at once. */
  maxIdleDocuments?: number;
};

const DEFAULT_EVICTION_DELAY = 0;
const DEFAULT_MIN_RESIDENT_DOCUMENTS = 0;
const DEFAULT_MAX_IDLE_DOCUMENTS = Infinity;

/**
 * Reference counts the documents the host holds loaded, and evicts each one once its last lease has
 * been disposed for {@link DocumentLeaseRegistryParams.evictionDelay}, oldest release first, keeping
 * the {@link DocumentLeaseRegistryParams.minResidentDocuments} most recently released.
 *
 * Eviction is never immediate: it has to drain the document's pending save, which is asynchronous
 * while disposal is not, and evicting on the last dispose would thrash a workload that releases and
 * re-reads the same document across passes.
 */
export class DocumentLeaseRegistry {
  readonly #counts = new Map<DocumentId, number>();

  /**
   * The query each document currently resolves to. Cached so a lease can detach a listener from the
   * handle it attached to, and dropped whenever the document leaves the repo.
   */
  readonly #resolved = new Map<DocumentId, DocumentQuery<any>>();

  /** Released documents by release time, in release order — the eviction queue. */
  readonly #idle = new Map<DocumentId, number>();

  /** Idle documents whose eviction was deferred: each retries once the delay passes, whatever the ceiling. */
  readonly #deferred = new Set<DocumentId>();

  readonly #params: DocumentLeaseRegistryParams;
  readonly #evictionDelay: number;
  readonly #minResidentDocuments: number;
  readonly #maxIdleDocuments: number;

  #timer: ReturnType<typeof setTimeout> | undefined = undefined;
  #timerDue = 0;
  #draining: Promise<void> | undefined = undefined;
  #closed = false;

  constructor(params: DocumentLeaseRegistryParams) {
    this.#params = params;
    this.#evictionDelay = params.evictionDelay ?? DEFAULT_EVICTION_DELAY;
    this.#minResidentDocuments = params.minResidentDocuments ?? DEFAULT_MIN_RESIDENT_DOCUMENTS;
    this.#maxIdleDocuments = params.maxIdleDocuments ?? DEFAULT_MAX_IDLE_DOCUMENTS;
  }

  /** Documents currently leased — the host's document residency. */
  get size(): number {
    return this.#counts.size;
  }

  get leasedDocumentIds(): DocumentId[] {
    return [...this.#counts.keys()];
  }

  /** Released documents still resident, waiting out the delay or held by the floor. */
  get idleCount(): number {
    return this.#idle.size;
  }

  /** Whether a lease is outstanding — an idle-but-resident document reads `false`, see {@link idleCount}. */
  isLeased(documentId: DocumentId): boolean {
    return this.#counts.has(documentId);
  }

  acquire<T>(documentId: DocumentId): DocumentLease<T> {
    invariant(!this.#closed, 'Document lease registry is closed.');
    this.#idle.delete(documentId);
    this.#deferred.delete(documentId);
    this.#counts.set(documentId, (this.#counts.get(documentId) ?? 0) + 1);
    // Faulted in now so the document starts loading, and re-resolved on each access — see the
    // lease's constructor for why the query cannot be captured here.
    this.#open(documentId);
    return new DocumentLease<T>(
      documentId,
      {
        open: () => this.#open(documentId),
        peek: () => this.#resolved.get(documentId),
      },
      () => this.#release(documentId),
    );
  }

  /**
   * Drops all bookkeeping for a document without evicting it — for a caller that removed the
   * document itself, where a later eviction would re-create the query it just deleted.
   */
  forget(documentId: DocumentId): void {
    this.#counts.delete(documentId);
    this.#idle.delete(documentId);
    this.#deferred.delete(documentId);
    this.#resolved.delete(documentId);
  }

  /**
   * Stops evicting and forgets every count, without disposing the outstanding leases: the repo is
   * being shut down, so unloading one document at a time would be wasted work.
   */
  close(): void {
    this.#closed = true;
    this.#counts.clear();
    this.#idle.clear();
    this.#deferred.clear();
    this.#resolved.clear();
    this.#clearTimer();
  }

  /**
   * Closes, then waits for an eviction that is already draining — it holds the repo's storage and
   * would otherwise flush into an adapter the caller is about to shut down.
   */
  async closeAndSettle(): Promise<void> {
    this.close();
    // Not swallowed: `#drain` already logs a failed eviction and carries on, so anything reaching
    // here is a registry fault the caller needs to see.
    await this.#draining;
  }

  #open(documentId: DocumentId): DocumentQuery<any> {
    // Every lease access resolves, and a repo lookup hashes the id twice; until this query settles the repo returns it.
    const resolved = this.#resolved.get(documentId);
    const status = resolved?.state().status;
    if (resolved && status !== 'failed' && status !== 'deleted') {
      return resolved;
    }
    const query = this.#params.open(documentId);
    this.#resolved.set(documentId, query);
    return query;
  }

  /** The query the registry holds for a document, without faulting it in. */
  peek(documentId: DocumentId): DocumentQuery<any> | undefined {
    return this.#resolved.get(documentId);
  }

  /**
   * Evicts every released document now, ignoring the delay and the floor — for a caller that needs
   * residency settled before it measures it.
   */
  async drain(): Promise<void> {
    this.#clearTimer();
    await this.#draining;
    await this.#run(true);
  }

  #release(documentId: DocumentId): void {
    const count = this.#counts.get(documentId);
    if (count === undefined) {
      // The registry was closed under the holder, which is not the holder's fault to report.
      return;
    }
    if (count > 1) {
      this.#counts.set(documentId, count - 1);
      return;
    }

    this.#counts.delete(documentId);
    this.#idle.set(documentId, Date.now());
    this.#scheduleDrain();
  }

  /** Documents due for eviction now, oldest release first, skipping those `attempted` this drain. */
  #evictable(force: boolean, attempted: ReadonlySet<DocumentId>): DocumentId[] {
    const excess = force ? this.#idle.size : this.#idle.size - this.#minResidentDocuments;
    if (excess <= 0) {
      return [];
    }

    const now = Date.now();
    let overCeiling = this.#idle.size - this.#maxIdleDocuments;
    const evictable: DocumentId[] = [];
    for (const [documentId, releasedAt] of this.#idle) {
      if (evictable.length >= excess) {
        break;
      }
      if (attempted.has(documentId)) {
        continue;
      }
      if (!force && now - releasedAt < this.#evictionDelay) {
        if (overCeiling <= 0) {
          // Release order, so nothing after this one has waited longer.
          break;
        }
        if (this.#deferred.has(documentId)) {
          continue;
        }
      }
      overCeiling--;
      evictable.push(documentId);
    }
    return evictable;
  }

  #scheduleDrain(): void {
    if (this.#closed) {
      return;
    }

    const excess = this.#idle.size - this.#minResidentDocuments;
    if (excess <= 0) {
      return;
    }
    const now = Date.now();
    const oldest = this.#idle.values().next();
    const wait =
      oldest.done || (this.#idle.size > this.#maxIdleDocuments && this.#idle.size > this.#deferred.size)
        ? 0
        : Math.max(0, this.#evictionDelay - (now - oldest.value));
    if (this.#timer !== undefined) {
      if (this.#timerDue <= now + wait) {
        return;
      }
      this.#clearTimer();
    }
    this.#timerDue = now + wait;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      void this.#run(false);
    }, wait);
  }

  #clearTimer(): void {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer);
      this.#timer = undefined;
    }
  }

  /** Serializes drains: a forced drain must not interleave with a scheduled one. */
  #run(force: boolean): Promise<void> {
    const running = (this.#draining ?? Promise.resolve()).then(() => this.#drain(force));
    this.#draining = running;
    const settled = running.finally(() => {
      if (this.#draining === settled) {
        this.#draining = undefined;
      }
    });
    this.#draining = settled;
    return settled;
  }

  async #drain(force: boolean): Promise<void> {
    // Each document is attempted once per drain, so one that stays resident cannot spin the loop.
    const attempted = new Set<DocumentId>();
    // Drained in a loop: an eviction awaits a flush, and a document released during that await would
    // otherwise wait for the next release to schedule a drain of its own.
    while (!this.#closed) {
      const documentIds = this.#evictable(force, attempted);
      if (documentIds.length === 0) {
        break;
      }
      for (const documentId of documentIds) {
        attempted.add(documentId);
        this.#idle.delete(documentId);
        this.#deferred.delete(documentId);
        if (this.#counts.has(documentId)) {
          continue;
        }

        let evicted = false;
        try {
          evicted = await this.#params.evict(documentId, () => this.#closed || this.#counts.has(documentId));
          if (evicted) {
            // The query a lease resolves to left the repo with the document.
            this.#resolved.delete(documentId);
          }
          if (!this.#closed && this.#counts.has(documentId)) {
            // Re-leased while the eviction was draining, so the document is faulted back in here
            // rather than on the holder's next access, which may be its first.
            this.#open(documentId);
          }
        } catch (err) {
          // Inside the try with the eviction: a throw from either leaves the document resident, and
          // an unhandled one would reject the drain chain and stop every later eviction.
          log.warn('failed to evict document', { documentId, err });
        }

        if (this.#closed) {
          return;
        }
        if (this.#counts.has(documentId)) {
          continue;
        }
        if (!evicted) {
          // Still resident, so it goes back in the queue rather than being forgotten — re-stamped,
          // which spaces the retry out by the idle delay instead of retrying in a tight loop.
          this.#idle.set(documentId, Date.now());
          this.#deferred.add(documentId);
        }
      }
    }

    if (!this.#closed) {
      // Whatever the delay, the floor, or a deferred eviction still holds needs a timer of its own.
      this.#scheduleDrain();
    }
  }
}
