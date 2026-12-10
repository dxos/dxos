//
// Copyright 2023 DXOS.org
//

import {
  type Doc,
  type Heads,
  getBackend,
  getHeads,
  equals as headsEquals,
  isAutomerge,
  save,
  stats,
} from '@automerge/automerge';
import {
  type AnyDocumentId,
  type DocHandle,
  type DocumentId,
  type DocumentPayload,
  type DocumentQuery,
  type PeerId,
  Repo,
  interpretAsDocumentId,
  isValidDocumentId,
} from '@automerge/automerge-repo';
import {
  type NativeSigner,
  type SubductionBackend,
  type SubductionExtensions,
} from '@automerge/automerge-repo-subduction';
import { sedimentreeId } from '@automerge/automerge-repo/sedimentree';
import { type Subduction } from '@automerge/subduction';
import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { DeferredTask, Event, asyncTimeout } from '@dxos/async';
import { type Context, Resource, cancelWithContext } from '@dxos/context';
import { type CollectionId, DatabaseDirectory, createIdFromSpaceKey, isEdgePeerId } from '@dxos/echo-protocol';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { invariant } from '@dxos/invariant';
import { PublicKey, type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { type DataService } from '@dxos/protocols/rpc';
import { trace } from '@dxos/tracing';
import { ComplexSet, concatUint8Arrays, countWork } from '@dxos/util';

import { SLOW_WORK_MS } from '../util.ts';
import { BatchingSubductionBackend } from './batching-subduction-backend.ts';
import { type EncodedChange, splitChanges } from './change-chunks.ts';
import {
  type CollectionState,
  type CollectionStateDiff,
  CollectionSynchronizer,
  diffCollectionStateForPeer,
  subsetRemoteToLocal,
} from './collection-synchronizer.ts';
import { type DocumentLease, DocumentLeaseRegistry } from './document-lease.ts';
import { type EchoDataMonitor } from './echo-data-monitor.ts';
import { EchoNetworkAdapter } from './echo-network-adapter.ts';
import { type AutomergeReplicator, type RemoteDocumentExistenceCheckProps } from './echo-replicator.ts';
import { DocumentQuarantinedError } from './errors.ts';
import { type HandleQueryState, readyHandle } from './handle-state.ts';
import {
  type DocumentSize,
  OVERSIZED_DOCUMENT_CHANGES,
  OVERSIZED_DOCUMENT_OPS,
  QUARANTINE_MIN_OPS,
  type QuarantineReason,
  type QuarantineRecord,
  countStoredOps,
  isOutOfMemoryError,
  oversizeLevel,
} from './quarantine.ts';
import { documentIdToSedimentreeIdHex, sedimentreeHexToDocumentId } from './sedimentree-ids.ts';
import { tryGetSpaceIdFromCollectionId } from './space-collection.ts';
import { SqliteStorageAdapter, SUBDUCTION_TREES_PREFIX, sedimentreeKeyPrefixes } from './sqlite-storage-adapter.ts';
import { repairSelfCheckpointedFragments } from './subduction-migrations/0002_self_checkpointed_fragments.ts';
import { migrationEngine, runMigrations } from './subduction-migrations/index.ts';
import { EchoSubductionNetwork } from './subduction-network.ts';
import { DocumentSyncPolicy } from './subduction-sync-policy.ts';

export type PeerIdProvider = () => string | undefined;

export type RootDocumentSpaceKeyProvider = (documentId: string) => PublicKey | undefined;

const SUBDUCTION_SERVICE_NAME = 'dxos-subduction';

export type AutomergeHostProps = {
  runtime: RuntimeProvider.RuntimeProvider<SqlClient.SqlClient>;
  dataMonitor?: EchoDataMonitor;

  /**
   * Used for creating stable ids. A random key is generated on open, if no value is provided.
   */
  peerIdProvider?: PeerIdProvider;
  getSpaceKeyByRootDocumentId?: RootDocumentSpaceKeyProvider;

  /**
   * Residency policy for loaded documents. The default evicts a released document after
   * {@link EVICT_IDLE_DELAY} and keeps no floor; a host whose invocations are shorter than the delay
   * (a Worker) should set its own.
   */
  residency?: {
    /** How long a document stays resident after its last lease is disposed. */
    evictionDelay?: number;
    /** How many released documents stay resident regardless of age. */
    minResidentDocuments?: number;
    /** How many released documents may wait out the delay before the oldest are evicted at once. */
    maxIdleDocuments?: number;
  };
};

export type LoadDocOptions = {
  timeout?: number;

  /** Internal: set on the one retry `_loadLeasedDoc` takes after an eviction raced its wait. */
  retried?: boolean;

  /**
   * Controls whether `loadDoc` is allowed to wait on the network.
   *
   * - `true` / unset (default): wait until any source (storage OR network) delivers the document.
   * - `false`: probe local storage only. If records for the doc exist on disk, wait for storage to
   *   populate the handle; otherwise return null immediately. A peer may still deliver the document
   *   while it loads, but the host never waits on one.
   */
  fetchFromNetwork?: boolean;
};

export type CreateDocOptions = {
  /**
   * Import the document together with its history.
   */
  preserveHistory?: boolean;

  documentId?: DocumentId;
};

/**
 * Consecutive non-converging collection-sync passes before warning, at a ~10s poll — ~1min, so
 * in-flight replication of a large document does not trip it.
 */
const NON_CONVERGENCE_WARN_THRESHOLD = 6;

/**
 * Passes between repeat non-convergence warnings, so a permanently stuck pair stays visible in a
 * short log-buffer window without emitting the diagnostic on every poll.
 */
const NON_CONVERGENCE_WARN_INTERVAL = 30;

/**
 * Passes after which non-convergence is reported at `error` rather than `warn`: at a ~10s poll this
 * is ~15min of a pair making no progress, which no in-flight replication explains.
 */
const NON_CONVERGENCE_ERROR_THRESHOLD = 90;

/**
 * Wall-clock cap for `_repo.shutdown()` during host teardown: a request in flight to a peer that is
 * already gone waits out its own timeout, and local writes are flushed before the cap starts.
 */
const CLOSE_TIMEOUT = 2_000;

/**
 * How long an eviction waits for a document that is still loading. A document only reaches disk once
 * it settles, so dropping one mid-load would discard memory-only data; one that never arrives costs
 * an empty handle and is left resident.
 */
const EVICT_SETTLE_TIMEOUT = 2_000;

/**
 * How long a document being replicated after a collection-sync diff stays leased. A peer can
 * advertise a document it never delivers, so the wait cannot be unbounded.
 */
const REPLICATION_LEASE_TIMEOUT = 30_000;

/**
 * How long a document stays resident after its last lease is disposed. Long enough to span the gap
 * between two passes over the same working set (indexing then querying it), which would otherwise
 * load each document twice. Nothing stays past it: an evicted document's Automerge memory is reused by
 * the next one loaded.
 */
const EVICT_IDLE_DELAY = 30_000;

const MAX_IDLE_DOCUMENTS = 50;

/** A record blob under a sedimentree's key prefix: `commits/blob/<head>` or `fragments/blob/<head>`. */
const STORED_BLOB_PATTERN = /^(commits|fragments)\/blob\//;

type HostRepo = Repo<SubductionExtensions>;

/**
 * Abstracts over the AutomergeRepo.
 *
 * Runs the Repo on the Subduction backend, which stores and replicates every document as a
 * sedimentree. The DXOS-specific {@link CollectionSynchronizer} rides on the same
 * {@link EchoNetworkAdapter} connections via `sync-request` / `sync-state` control messages, and
 * {@link EchoSubductionNetwork} turns each connection into a Subduction transport.
 */
export class AutomergeHost extends Resource {
  private readonly _runtime: RuntimeProvider.RuntimeProvider<SqlClient.SqlClient>;
  private readonly _echoNetworkAdapter: EchoNetworkAdapter;

  private readonly _collectionSynchronizer = new CollectionSynchronizer({
    queryCollectionState: (collectionId, peerId) => this._queryCollectionState(collectionId, peerId),
    sendCollectionState: (collectionId, peerId, state) => this._sendCollectionState(collectionId, peerId, state),
    shouldSyncCollection: (collectionId, peerId) => this._shouldSyncCollection(collectionId, peerId),
    hasLocalChange: (documentId, changeHash) => this._hasLocalChange(documentId, changeHash),
  });

  private _repo!: HostRepo;
  private _backend!: SubductionBackend;
  private _syncPolicy!: DocumentSyncPolicy;
  /** Spaces callers named for documents they fetch; holds only space roots and directories, so it is never evicted. */
  readonly #spaceHints = new Map<string, SpaceId>();
  /** Kept across reopens, so the host stays one Subduction peer for the life of the instance. */
  #signer: NativeSigner | undefined = undefined;

  /** Changes confirmed while resident, so an evicted document answers without a load; forgetting costs one load. */
  private readonly _confirmedChanges = new Map<DocumentId, Set<string>>();

  private readonly _storage: SqliteStorageAdapter;

  /**
   * Documents this host never loads, replicates or serves; see {@link quarantineDocument}. Held in memory only: the
   * space directories' `retired` maps are the durable record, and re-quarantine their documents on every open.
   */
  readonly #quarantined = new Map<DocumentId, QuarantineRecord>();

  /** Fired when a document is quarantined, so waits on it end and the space that links it can retire it. */
  public readonly documentQuarantined = new Event<QuarantineRecord>();

  /** The oversize level last reported per document, so a growing document warns once per doubling. */
  readonly #oversizeReported = new Map<DocumentId, number>();

  /** Engine heads per sedimentree (null when it holds none): the engine's own lookup grows faster than linearly. */
  readonly #treeHeads = new Map<string, Heads | null>();
  /** Bumped per tree by every save or removal, so a read that overlapped one does not cache what it read. */
  readonly #treeHeadsVersion = new Map<string, number>();
  /** Trees dropped from {@link #treeHeads} since it last held every stored tree, which a listing reads afresh. */
  readonly #staleTreeHeads = new Set<string>();
  #treeHeadsComplete = false;
  #treeHeadsTick = 0;
  /**
   * Document id per sedimentree, since deriving one costs a base58check encode, which hashes twice, and every index
   * pass lists every tree.
   */
  readonly #treeDocumentIds = new Map<string, DocumentId>();
  /** The inverse of {@link #treeDocumentIds}: a collection-state refresh reads the heads of every document it lists. */
  readonly #documentTreeIds = new Map<DocumentId, string>();
  /**
   * Trees written since the engine last had a macrotask to apply them: the engine applies a stored record only after
   * the write returns, so their heads read now are the old ones and must not be cached.
   */
  readonly #unsettledTrees = new Set<string>();
  #settleTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Heads last announced per sedimentree. A peer re-sends records the host already stores, and announcing those
   * unchanged heads makes listeners load an evicted document, whose open fetches the same records again.
   */
  readonly #announcedTreeHeads = new Map<string, string>();

  /** Queries already watched for a failed load, so re-resolving a lease does not subscribe again. */
  readonly #watchedQueries = new WeakSet<DocumentQuery<unknown, SubductionExtensions>>();

  /** Fired for every document that becomes ready, with its size, so the space can retire one whose history bloated. */
  public readonly documentLoaded = new Event<{ documentId: DocumentId } & DocumentSize>();

  private _syncTask: DeferredTask | undefined = undefined;
  /**
   * Cache of collections that would be synced on next sync task run.
   */
  private readonly _collectionsToSync = new ComplexSet<{ collectionId: string; peerId: PeerId }>(
    ({ collectionId, peerId }) => `${collectionId}|${peerId}`,
  );

  /** Re-runs the sync decisions that denied, once something they depend on changed; see {@link _reviewAccess}. */
  private _accessReviewTask: DeferredTask | undefined = undefined;

  private _peerId!: PeerId;

  private readonly _peerIdProvider?: PeerIdProvider;
  private readonly _getSpaceKeyByRootDocumentId?: RootDocumentSpaceKeyProvider;

  public readonly collectionStateUpdated = new Event<{ collectionId: CollectionId }>();

  /**
   * Fired after a batch of documents was saved to disk.
   */
  public readonly documentsSaved = new Event();

  /** Fired per document whose heads a save advanced — what a reader of that document must catch up on. */
  public readonly documentHeadsChanged = new Event<{ documentId: DocumentId; heads: Heads }>();

  /** Sedimentrees written since {@link _onHeadsChangedTask} last ran. */
  private readonly _savedTrees = new Set<string>();
  private _onHeadsChangedTask?: DeferredTask;

  /**
   * Consecutive non-converging collection-sync passes, keyed by `<collectionId>:<peerId>` — a pair
   * making no progress is otherwise indistinguishable from idle polling in the logs.
   */
  private _nonConvergingSyncPasses = new Map<string, number>();

  /**
   * Heads a diverged document was last re-synced at, keyed by `<collectionId>:<peerId>:<documentId>`.
   *
   * One sync round per observed head pair is the whole retry budget: a round already spent against
   * this exact pair cannot do better, while a genuine change on either side (the peer advanced, or we
   * committed again) re-opens the retry. An evicted document spends it on the load that faults it in.
   *
   * The map key is only for lookup: collection and peer ids both contain `:`, so no joined string is
   * unambiguous, and cleanup compares the ids stored on each entry instead.
   */
  private _divergedResyncHeads = new Map<
    string,
    { collectionId: string; peerId: PeerId; documentId: DocumentId; heads: string }
  >();

  /**
   * Reference counts the documents held loaded. The repo caches a document until it is removed from
   * the cache, so residency is decided here instead — see {@link DocumentLeaseRegistry}.
   */
  private readonly _leases: DocumentLeaseRegistry;

  /**
   * Leases held for documents being replicated after a collection-sync diff, released when the
   * document settles: the trigger is fire-and-forget, so nothing else holds the document while its
   * bytes are in flight.
   */
  private readonly _replicationLeases = new Map<DocumentId, DocumentLease>();

  constructor({ runtime, dataMonitor, peerIdProvider, getSpaceKeyByRootDocumentId, residency }: AutomergeHostProps) {
    super();
    this._leases = new DocumentLeaseRegistry({
      open: (documentId) => this._openQuery(documentId),
      evict: (documentId, isCancelled) => this._evictDocument(documentId, isCancelled),
      evictionDelay: residency?.evictionDelay ?? EVICT_IDLE_DELAY,
      minResidentDocuments: residency?.minResidentDocuments,
      maxIdleDocuments: residency?.maxIdleDocuments ?? MAX_IDLE_DOCUMENTS,
    });
    this._runtime = runtime;
    this._storage = new SqliteStorageAdapter({
      runtime,
      callbacks: {
        afterSave: (treeIds) => this._afterSave(treeIds),
      },
      monitor: dataMonitor,
    });
    this._echoNetworkAdapter = new EchoNetworkAdapter({
      getContainingSpaceForDocument: this._getContainingSpaceForDocument.bind(this),
      getContainingSpaceIdForDocument: this.getContainingSpaceIdForDocument.bind(this),
      isDocumentInRemoteCollection: this._isDocumentInRemoteCollection.bind(this),
      onCollectionStateQueried: this._onCollectionStateQueried.bind(this),
      onCollectionStateReceived: this._onCollectionStateReceived.bind(this),
      onConnectionAuthScopeChanged: (peerId) => this._onAuthScopeChanged(peerId),
      monitor: dataMonitor,
    });
    this._peerIdProvider = peerIdProvider;
    this._getSpaceKeyByRootDocumentId = getSpaceKeyByRootDocumentId;
  }

  protected override async _open(ctx: Context): Promise<void> {
    this._peerId = `host-${this._peerIdProvider?.() ?? PublicKey.random().toHex()}` as PeerId;

    this._onHeadsChangedTask = new DeferredTask(this._ctx, async () => {
      const treeIds = Array.from(this._savedTrees);
      this._savedTrees.clear();
      const docHeads = (
        await Promise.all(
          treeIds.map(async (treeId): Promise<[DocumentId, Heads][]> => {
            const heads = await this.#storedTreeHeads(treeId);
            const announced = heads?.join(',');
            if (!heads || !announced || this.#announcedTreeHeads.get(treeId) === announced) {
              return [];
            }
            this.#announcedTreeHeads.set(treeId, announced);
            return [[this.#documentIdOfTree(treeId), heads]];
          }),
        )
      ).flat();
      if (!this.isOpen || docHeads.length === 0) {
        return;
      }
      this._onHeadsChanged(docHeads);
    });

    // Schema first: the key layout migration renames the records the engine is about to read.
    await RuntimeProvider.runPromise(this._runtime)(this.migrate);

    // The default entry initializes the WASM module the backend's `/slim` import shares.
    const { createMemorySigner, setSubductionLogLevel } = await import('@automerge/subduction');
    this.#signer ??= createMemorySigner();

    // Before the serving engine exists: a tree it had loaded would keep the records a migration rewrites.
    await this._runSubductionMigrations(this.#signer);

    this._syncPolicy = new DocumentSyncPolicy({
      isAllowed: (documentId, peerId) => this._isAllowed(documentId, peerId),
    });
    const network = new EchoSubductionNetwork({
      adapter: this._echoNetworkAdapter,
      serviceName: SUBDUCTION_SERVICE_NAME,
      disconnectPeer: (subductionPeerId) => this._backend.subduction.disconnectFromPeer(subductionPeerId),
      onPeerBound: (binding) => {
        void this._syncPolicy
          .bind(binding)
          .then((granted) => this._syncDocuments(granted))
          .catch((err) => log.warn('failed to re-run sync decisions for a bound peer', { binding, err }));
      },
      onPeerUnbound: (binding) => this._syncPolicy.unbind(binding),
    });
    this._backend = new BatchingSubductionBackend({
      signer: this.#signer,
      storage: this._storage,
      network: [network],
      syncPolicy: this._syncPolicy.policy,
    });
    this._repo = new Repo<SubductionExtensions>({ backend: this._backend });

    // Quiet subduction_core's console WARNs: every sync round fans out to all space-scoped edge peers,
    // and each correct cross-space denial is logged by the WASM at WARN, flooding the console.
    const subductionDebugRequested =
      (typeof localStorage !== 'undefined' &&
        typeof localStorage.getItem === 'function' &&
        /subduction/i.test(localStorage.getItem('debug') ?? '')) ||
      Boolean(Reflect.get(globalThis, '__SUBDUCTION_DEBUG'));
    if (!subductionDebugRequested) {
      setSubductionLogLevel('error');
    }
    // Recorded so a log bundle states whether sedimentree-level warnings were being dropped.
    log('subduction log level', {
      level: subductionDebugRequested ? 'warn' : 'error',
      suppressed: !subductionDebugRequested,
      enableWith: "localStorage.debug='subduction'",
    });

    // Every document that becomes ready, whoever asked for it (the indexer leases documents rather than calling `loadDoc`).
    Event.wrap<DocumentPayload<SubductionExtensions>>(this._repo, 'document').on(this._ctx, ({ handle }) => {
      const doc = handle.doc();
      if (!doc) {
        return;
      }
      const { numChanges, numOps } = stats(doc);
      this.#reportOversizedDocument(handle.documentId, { changes: numChanges, ops: numOps });
      this.documentLoaded.emit({ documentId: handle.documentId, changes: numChanges, ops: numOps });
    });

    // A transport reset re-announces a peer that never left, and dropping its collection state costs
    // a diff over every document in the collection (DX-1275).
    this._echoNetworkAdapter.peerCandidate.on(this._ctx, (peerId) => {
      if (!this._echoNetworkAdapter.isTransportResetting(peerId)) {
        this._onPeerConnected(peerId);
      }
    });
    this._echoNetworkAdapter.peerDisconnected.on(this._ctx, (peerId) => {
      if (!this._echoNetworkAdapter.isTransportResetting(peerId)) {
        this._onPeerDisconnected(peerId);
      }
    });

    this._collectionSynchronizer.peerCollectionStateUpdated.on(this._ctx, ({ collectionId, peerId }) => {
      this._onRemoteCollectionStateUpdated(collectionId, peerId);
      this.collectionStateUpdated.emit({ collectionId: collectionId as CollectionId });
    });

    this._syncTask = new DeferredTask(this._ctx, async () => {
      const collectionToSync = Array.from(this._collectionsToSync.values());
      this._collectionsToSync.clear();
      if (collectionToSync.length === 0) {
        return;
      }
      await Promise.all(
        collectionToSync.map(async ({ collectionId, peerId }) => {
          try {
            await this._handleCollectionSync(this._ctx, collectionId, peerId);
          } catch (err) {
            log.error('failed to sync collection', { collectionId, peerId, err });
          }
        }),
      );
    });

    this._accessReviewTask = new DeferredTask(this._ctx, async () => this._reviewAccess());

    await this._echoNetworkAdapter.open(this._peerId);
    await this._collectionSynchronizer.open(ctx);
  }

  protected override async _close(ctx: Context): Promise<void> {
    // Closed before the repo shuts down: unloading one document at a time on the way out is wasted
    // work, and an eviction racing the shutdown would flush into a closed backend.
    for (const lease of this._replicationLeases.values()) {
      lease[Symbol.dispose]();
    }
    this._replicationLeases.clear();
    await this._leases.closeAndSettle();

    // Drain any in-flight `_onHeadsChangedTask` before the `Resource` base disposes `this._ctx`.
    await this._onHeadsChangedTask?.join();

    await this._collectionSynchronizer.close(ctx);

    // Outside the shutdown cap, so a request stalled on a vanished peer cannot cost a local write.
    await this._repo.flush().catch((err) => log.warn('failed to flush repo before shutdown', { err }));
    await asyncTimeout(this._repo.shutdown(), CLOSE_TIMEOUT).catch((err) =>
      log.warn('failed to shutdown repo', { err }),
    );
    await this._echoNetworkAdapter.close();
    this._savedTrees.clear();
    this.#treeHeads.clear();
    this.#treeHeadsVersion.clear();
    this.#staleTreeHeads.clear();
    this.#announcedTreeHeads.clear();
    this.#treeDocumentIds.clear();
    this.#documentTreeIds.clear();
    clearTimeout(this.#settleTimer);
    this.#settleTimer = undefined;
    this.#unsettledTrees.clear();
    this.#treeHeadsComplete = false;
    this._syncTask = undefined;
    this._onHeadsChangedTask = undefined;
    this._accessReviewTask = undefined;
  }

  /**
   * Runs the data migrations in `./subduction-migrations`, then repairs the self-checkpointed
   * fragments stored since the last open. Contained: a failed migration is logged and the host opens
   * on the records as stored, since every migration is a repair of data the host can already read.
   *
   * The repair runs on every open, not once: a peer forwards a fragment with the signature it
   * received it with and clients on `@automerge/automerge` < 3.5 still write the shape, so one
   * kept as received would be uploaded to the next empty EDGE store and hide the document's head.
   */
  private async _runSubductionMigrations(signer: NativeSigner): Promise<void> {
    try {
      const withEngine = migrationEngine(this._storage, signer);
      await runMigrations({ storage: this._storage, withEngine });
      // TODO(mykola): Delete this every-open repair in the next release, once EDGE refuses the SDKs that write the old
      //   fragment shape (`MIN_CLIENT_SDK_VERSION`) and repairs any that still reach it.
      const repaired = await repairSelfCheckpointedFragments(this._storage, withEngine);
      if (repaired.rewritten + repaired.skipped + repaired.failed > 0) {
        log.info('repaired self-checkpointed fragments stored since the last open', repaired);
      }
    } catch (err) {
      log.error('subduction migrations failed; continuing on the stored records', { err });
    }
  }

  /**
   * Creates the automerge_chunks table if it does not exist and applies its schema migrations.
   * Must be called (via RuntimeProvider.runPromise) before opening the host.
   */
  get migrate(): Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> {
    return this._storage.migrate;
  }

  get peerId(): PeerId {
    return this._peerId;
  }

  get loadedDocsCount(): number {
    return Object.keys(this._repo.handles).length;
  }

  /** Ids of the documents resident in the repo cache — ids only, so no caller can bypass a lease. */
  get loadedDocumentIds(): DocumentId[] {
    return Object.keys(this._repo.handles).filter(isValidDocumentId);
  }

  /**
   * Cached handles owned by one space — residency, not the space's document count.
   *
   * Counted by testing the space's collection state (which survives handle eviction, and is the
   * same mapping `getContainingSpaceIdForDocument` trusts first) against the repo's cache, rather
   * than by asking each cached handle which space it belongs to: that lookup can await a load, and
   * a stats call must not fault documents in.
   */
  loadedDocsCountForSpace(spaceId: SpaceId): number {
    const resident = this._repo.handles;
    const counted = new Set<string>();
    for (const collectionId of this._collectionSynchronizer.getRegisteredCollectionIds()) {
      if (tryGetSpaceIdFromCollectionId(collectionId) !== spaceId) {
        continue;
      }
      const state = this._collectionSynchronizer.getLocalCollectionState(collectionId);
      if (!state) {
        continue;
      }
      // A space registers a collection per root, so the same document can appear more than once.
      for (const documentId of Object.keys(state.documents)) {
        if (!counted.has(documentId) && documentId in resident) {
          counted.add(documentId);
        }
      }
    }
    return counted.size;
  }

  /** The backend's Subduction engine, for storage-level inspection (tests, devtools). */
  get subduction(): Subduction {
    return this._backend.subduction;
  }

  get storage(): SqliteStorageAdapter {
    return this._storage;
  }

  async addReplicator(ctx: Context, replicator: AutomergeReplicator): Promise<void> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    await this._echoNetworkAdapter.addReplicator(ctx, replicator);
  }

  async removeReplicator(replicator: AutomergeReplicator): Promise<void> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    await this._echoNetworkAdapter.removeReplicator(replicator);
  }

  /** Re-runs every sync decision that denied, then re-syncs the open documents a peer may now exchange. */
  kickStalledSync(): void {
    this._accessReviewTask?.schedule();
  }

  /**
   * Starts a sync round for one document with every peer the policy lets exchange it, subscribing to
   * the peers' later changes. The lever for a document whose heads stay behind a peer with no round
   * in flight.
   */
  resyncDocument(documentId: DocumentId): void {
    if (!this.isOpen) {
      return;
    }
    this._backend
      .syncDocument(sedimentreeId(documentIdToSedimentreeIdHex(documentId)))
      .catch((err) => log.warn('document resync failed', { documentId, err }));
  }

  /**
   * Leases a document, waiting until it is loaded. The lease is the only route to a `DocHandle`;
   * dispose it (`using`, or in the holder's teardown) so the document can be evicted.
   *
   * Returns null when `fetchFromNetwork: false` and the document is not on disk, and when the document is
   * quarantined — including one quarantined while this call waits on it.
   */
  async loadDoc<T>(ctx: Context, documentId: AnyDocumentId, opts?: LoadDocOptions): Promise<DocumentLease<T> | null> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    if (this.isQuarantined(documentId)) {
      return null;
    }
    // Leased before the wait, so the document cannot be evicted between becoming ready and the
    // caller receiving it.
    const lease = this.acquireDoc<T>(documentId);
    let settled = false;
    try {
      const result = await this._loadLeasedDoc(ctx, lease, opts);
      settled = result !== null;
      return result;
    } catch (err) {
      if (err instanceof DocumentQuarantinedError) {
        return null;
      }
      throw err;
    } finally {
      if (!settled) {
        lease[Symbol.dispose]();
      }
    }
  }

  /**
   * Leases a document without waiting for it to load — the lease's query carries the readiness
   * state. Faults the document in, so a caller that only wants to know whether it is already
   * resident must not use this.
   */
  acquireDoc<T>(documentId: AnyDocumentId): DocumentLease<T> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    // A lease is over the whole live document, so a heads pin or a path scope in the URL would be
    // silently dropped rather than honoured.
    invariant(
      typeof documentId !== 'string' || !(documentId.includes('#') || documentId.includes('/')),
      'A lease cannot be taken on a heads-pinned or path-scoped URL.',
    );
    const id = interpretAsDocumentId(documentId);
    // Leasing faults the document in, which is the load the quarantine exists to prevent.
    if (this.#quarantined.has(id)) {
      throw new DocumentQuarantinedError({ context: { documentId: id } });
    }
    return this._leases.acquire<T>(id);
  }

  /** Whether the host refuses to load the document; see {@link quarantineDocument}. */
  isQuarantined(documentId: AnyDocumentId): boolean {
    return this.#quarantined.has(interpretAsDocumentId(documentId));
  }

  /** Documents the host refuses to load, with why. */
  get quarantinedDocuments(): ReadonlyMap<DocumentId, QuarantineRecord> {
    return this.#quarantined;
  }

  /**
   * Stops loading, replicating and serving a document for the life of this host: one that cannot be loaded would
   * otherwise stall the start that reaches it. Waits on it resolve as unavailable. Its bytes stay on disk until
   * {@link removeDocument}.
   */
  async quarantineDocument(
    documentId: DocumentId,
    { reason, error }: { reason: QuarantineReason; error?: unknown },
  ): Promise<void> {
    const existing = this.#quarantined.get(documentId);
    if (existing) {
      // Retirement is terminal, so it supersedes the load failure that led to it.
      if (reason === 'retired') {
        this.#quarantined.set(documentId, { ...existing, reason });
      }
      return;
    }
    const record: QuarantineRecord = {
      documentId,
      reason,
      error: error === undefined ? undefined : String(error),
      quarantinedAt: Date.now(),
    };
    this.#quarantined.set(documentId, record);

    this._replicationLeases.get(documentId)?.[Symbol.dispose]();
    this._replicationLeases.delete(documentId);
    this._leases.forget(documentId);
    this._savedTrees.delete(documentIdToSedimentreeIdHex(documentId));
    await this._repo
      .removeFromCache(documentId)
      .catch((err) => log.warn('failed to flush a quarantined document', { documentId, err }));
    // A denial stops the document moving in either direction, so no peer pushes bytes that would only be loaded again.
    await this._syncPolicy.reevaluate((entry) => entry.documentId === documentId);

    // Debug level: every open re-applies the `retired` entries, and a load failure already warned where it was caught.
    log('quarantined document', { documentId, reason });
    this.documentQuarantined.emit(record);
  }

  /** Documents currently leased — what the host holds because something is using it. */
  get leasedDocsCount(): number {
    return this._leases.size;
  }

  /** Settles pending evictions, for a caller measuring residency. */
  async drainEvictions(): Promise<void> {
    await this._leases.drain();
  }

  /** The repo's query for a document, watched once for the load failure that must quarantine it. */
  private _openQuery(documentId: DocumentId): DocumentQuery<unknown, SubductionExtensions> {
    const query = this._repo.query(documentId);
    if (!this.#watchedQueries.has(query)) {
      this.#watchedQueries.add(query);
      countWork('automerge.docLoads');
      this._watchLoadFailure(query);
    }
    return query;
  }

  /**
   * A document whose history cannot be applied fails its query, and the next lease would load it again; out of memory
   * is the failure that always repeats, so a document big enough to be its cause is quarantined instead.
   */
  private _watchLoadFailure(query: DocumentQuery<unknown, SubductionExtensions>): void {
    let done = false;
    let unsubscribe: (() => void) | undefined;
    const onState = (status: HandleQueryState, error?: unknown) => {
      if (done || status === 'loading' || status === 'unavailable') {
        return;
      }
      done = true;
      unsubscribe?.();
      if (status !== 'failed') {
        return;
      }
      const documentId = query.documentId;
      if (!this.isOpen || this.#quarantined.has(documentId)) {
        return;
      }
      if (!isOutOfMemoryError(error)) {
        log.warn('document load failed', { documentId, error });
        return;
      }
      // Once the heap is full every load fails, so only a document big enough to be the cause is quarantined.
      this.#countStoredOps(documentId)
        .then((ops) => {
          if (ops < QUARANTINE_MIN_OPS) {
            log.warn('document ran out of memory but holds too few ops to be the cause', { documentId, ops, error });
            return;
          }
          log.warn('quarantining a document that ran out of memory', { documentId, ops, error });
          return this.quarantineDocument(documentId, { reason: 'load-failed', error });
        })
        .catch((err) => log.error('failed to quarantine document', { documentId, err }));
    };
    unsubscribe = query.subscribe((state) =>
      onState(state.status, state.status === 'failed' ? state.error : undefined),
    );
    if (done) {
      unsubscribe();
    }
  }

  /** The handle of a document whose lease query is ready; undefined while it loads or once it was evicted. */
  private _readyHandle<T>(documentId: DocumentId): DocHandle<T> | undefined {
    const query = this._leases.peek(documentId);
    return query ? readyHandle<T>(query.state()) : undefined;
  }

  /** The lease query's state, or `undefined` when the registry holds none. */
  private _queryState(documentId: DocumentId): HandleQueryState | undefined {
    return this._leases.peek(documentId)?.state().status;
  }

  /**
   * Drops a document from the repo cache, draining its pending stores so nothing is lost.
   * Resolves `false` when the document was left resident, so the registry retries it later.
   */
  private async _evictDocument(documentId: DocumentId, isCancelled: () => boolean): Promise<boolean> {
    if (!this.isOpen) {
      return false;
    }
    const status = this._queryState(documentId);
    // A failed or deleted query already released its document.
    if (status === undefined || status === 'failed' || status === 'deleted') {
      return true;
    }
    // Only a loaded document is evicted: one still loading would lose the records it holds only in memory.
    if (status !== 'ready') {
      const abort = new AbortController();
      await asyncTimeout(this._waitForReady(this._repo.query(documentId), abort.signal), EVICT_SETTLE_TIMEOUT)
        .catch((err) => log('document did not settle before eviction', { documentId, err }))
        .finally(() => abort.abort());
      if (this._queryState(documentId) !== 'ready') {
        log('deferred eviction of a document that is not loaded', { documentId });
        return false;
      }
    }
    await this._repo.flush([documentId]);
    // Re-leased while this was draining: dropping the handle now would hand its holder an empty
    // document to read.
    if (isCancelled()) {
      log('cancelled eviction of a re-leased document', { documentId });
      return false;
    }
    await this._repo.removeFromCache(documentId);
    // The engine drops its subscription to the tree's signals with the session, so the decisions are only memory.
    this._syncPolicy.forget(documentId);
    countWork('automerge.evictions');
    log('evicted document', { documentId });
    return true;
  }

  private async _loadLeasedDoc<T>(
    ctx: Context,
    lease: DocumentLease<T>,
    opts?: LoadDocOptions,
  ): Promise<DocumentLease<T> | null> {
    if (lease.loaded) {
      return lease;
    }
    const startedAt = performance.now();
    if (opts?.fetchFromNetwork === false && !(await this.hasDocOnDisk(lease.documentId))) {
      return null;
    }

    // `_waitForReady` treats `'unavailable'` as transient: the query reports it whenever no source can serve the
    // document yet, and leaves it when a peer that has it connects.
    const abort = new AbortController();
    try {
      const ready = this._waitForReady(this._repo.query(lease.documentId), abort.signal);
      await cancelWithContext(ctx, opts?.timeout ? asyncTimeout(ready, opts.timeout) : ready);
    } finally {
      abort.abort();
    }
    // Re-read through the lease: an eviction of the same document may have completed during the wait,
    // in which case the query that just reported ready is not the one the lease now resolves. Bounded
    // to one retry, so an evict/re-fault oscillation cannot re-arm the caller's timeout forever.
    if (!lease.loaded && !opts?.retried) {
      return await this._loadLeasedDoc(ctx, lease, { ...opts, retried: true });
    }
    // A network load may legitimately wait on replication; a storage-only one should not.
    const durationMs = performance.now() - startedAt;
    if (opts?.fetchFromNetwork === false && durationMs >= SLOW_WORK_MS) {
      log.warn('slow document load from storage', { documentId: lease.documentId, durationMs });
    }
    return lease;
  }

  /**
   * Resolve on `'ready'`, reject on `'failed'` or `'deleted'`, treat `'unavailable'` as transient; caller bounds via
   * `opts.timeout` / `ctx`.
   *
   * `signal` unsubscribes an abandoned wait: a bounded caller stops awaiting but the query lives on,
   * so without it a document that never settles gains a subscriber per attempt.
   */
  private _waitForReady(query: DocumentQuery<unknown, SubductionExtensions>, signal?: AbortSignal): Promise<void> {
    const documentId = query.documentId;
    if (this.#quarantined.has(documentId)) {
      return Promise.reject(new DocumentQuarantinedError({ context: { documentId } }));
    }
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let unsubscribeQuery: (() => void) | undefined;
      const finish = (error?: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        unsubscribeQuarantine();
        unsubscribeQuery?.();
        signal?.removeEventListener('abort', onAbort);
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      };
      const onAbort = () =>
        finish(signal?.reason instanceof Error ? signal.reason : new Error('Wait for document aborted.'));
      // A failed load quarantines the document and leaves the query where it was, which this wait would sit through.
      const unsubscribeQuarantine = this.documentQuarantined.on((record) => {
        if (record.documentId === documentId) {
          finish(new DocumentQuarantinedError({ context: { documentId } }));
        }
      });
      unsubscribeQuery = query.subscribe((state) => {
        if (state.status === 'ready') {
          finish();
        } else if (state.status === 'failed') {
          // Quarantining drops the document from the repo, which fails its query before the quarantine is announced.
          finish(
            this.#quarantined.has(documentId) ? new DocumentQuarantinedError({ context: { documentId } }) : state.error,
          );
        } else if (state.status === 'deleted') {
          finish(new Error(`Document ${documentId} was deleted.`));
        }
      });
      if (settled) {
        unsubscribeQuery();
        return;
      }
      signal?.addEventListener('abort', onAbort);
    });
  }

  /**
   * The document's stored records as an `Automerge.load` input, without loading it: empty when storage holds none.
   */
  async exportDoc(id: AnyDocumentId): Promise<Uint8Array> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    return concatUint8Arrays(await this.#storedBlobs(interpretAsDocumentId(id)));
  }

  /**
   * The document's stored records, concatenated in the form `A.loadIncremental` reads, without loading the
   * document. Undefined when storage holds none, or more than `limit` bytes.
   */
  async readStoredChanges(id: DocumentId, { limit }: { limit?: number } = {}): Promise<Uint8Array | undefined> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    const blobs = await this.#storedBlobs(id);
    const size = blobs.reduce((sum, blob) => sum + blob.length, 0);
    if (size === 0 || (limit !== undefined && size > limit)) {
      return undefined;
    }
    return concatUint8Arrays(blobs);
  }

  /**
   * Probe local storage to determine whether the document has any stored records. Does not request
   * the document from the network and does not touch the in-memory `Repo`.
   *
   * Intended for query-driven (disk-only) loads that need to know quickly whether a document is
   * locally available without waiting on network latency. See `DocumentsSynchronizer.addDocuments`
   * and the `requesting` transition in `DocHandleProxy`.
   */
  async hasDocOnDisk(id: AnyDocumentId): Promise<boolean> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    const keys = await this._storage.list(this.#treePrefix(interpretAsDocumentId(id)));
    return keys.length > 0;
  }

  /**
   * Wipe a document from local storage. Used by garbage collection for documents that are no longer
   * reachable from any space directory.
   */
  async removeDocument(id: AnyDocumentId): Promise<void> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    const documentId = interpretAsDocumentId(id);
    // Dropped from the registry first: the document is about to stop existing, so a later eviction of
    // it would re-create the query this call deletes.
    this._leases.forget(documentId);
    this._confirmedChanges.delete(documentId);
    this._syncPolicy.forget(documentId);
    const treeId = documentIdToSedimentreeIdHex(documentId);
    this._savedTrees.delete(treeId);
    this.#announcedTreeHeads.delete(treeId);
    this.#treeDocumentIds.delete(treeId);
    this.#documentTreeIds.delete(documentId);

    // One transaction before the engine forgets the tree: the orphan scan lists trees by their id markers, so a
    // partial wipe would strand records no later scan finds. It also takes a half record the engine never loaded.
    await this._storage.enqueue(
      Effect.forEach(sedimentreeKeyPrefixes(treeId), (prefix) => this._storage.removeRangeEffect(prefix), {
        discard: true,
      }),
    );
    // Drains the stores accepted before it and removes any that landed after the wipe.
    await this._repo.delete(documentId);
    this.#invalidateTreeHeads(treeId);

    // A removed document never converges, so neither of the other cleanups (convergence of its
    // collection, or its peer disconnecting) is guaranteed to reach its entry.
    for (const [resyncKey, entry] of this._divergedResyncHeads) {
      if (entry.documentId === documentId) {
        this._divergedResyncHeads.delete(resyncKey);
      }
    }
  }

  /**
   * Create new persisted document.
   */
  async createDoc<T>(initialValue?: T | Doc<T> | Uint8Array, opts?: CreateDocOptions): Promise<DocumentLease<T>> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    let handle: DocHandle<T, SubductionExtensions>;
    if (opts?.preserveHistory) {
      if (initialValue instanceof Uint8Array) {
        handle = await this._repo.import<T>(initialValue, { docId: opts?.documentId });
      } else {
        if (!isAutomerge(initialValue)) {
          throw new TypeError('Initial value must be an Automerge document');
        }
        // TODO(dmaretskyi): There's a more efficient way.
        handle = await this._repo.import<T>(save(initialValue as Doc<T>), { docId: opts?.documentId });
      }
    } else {
      if (initialValue instanceof Uint8Array) {
        throw new Error('Cannot create document from Uint8Array without preserving history');
      }
      if (opts?.documentId) {
        throw new Error('Cannot prefil document id when not importing an existing doc');
      }
      handle = await this._repo.create<T>(initialValue);
    }
    // The policy pushes the new document to every peer that may hold it, so the creator only needs to hold it.
    return this._leases.acquire<T>(handle.documentId);
  }

  /**
   * Writes Automerge changes, as `A.saveSince` encodes them, into a document's stored history the way a peer's
   * changes arrive: the cost is theirs, where an import would load and merge the whole document. A resident copy
   * takes them in when the engine reports them. Resolves once they are stored, with each change's hash and deps.
   */
  async writeChanges(documentId: DocumentId, changes: Uint8Array): Promise<EncodedChange[]> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    if (this.#quarantined.has(documentId)) {
      throw new DocumentQuarantinedError({ context: { documentId } });
    }
    const split = splitChanges(changes);
    if (split.length > 0) {
      await this._backend.subduction.add(
        documentIdToSedimentreeIdHex(documentId),
        { commits: split.map(({ hash, deps, bytes }) => ({ head: hash, parents: deps, blob: bytes })) },
        { sync: 'forward' },
      );
    }
    return split;
  }

  async waitUntilHeadsReplicated(ctx: Context, heads: DataService.DocHeadsList): Promise<void> {
    invariant(this.isOpen, 'AutomergeHost is not open');
    const entries = heads.entries;
    if (!entries?.length) {
      return;
    }
    const documentIds = entries.map((entry) => entry.documentId as DocumentId);
    const documentHeads = await this.getHeads(documentIds);
    const headsToWait = entries.filter((entry, index) => {
      const targetHeads = entry.heads;
      if (!targetHeads || targetHeads.length === 0) {
        return false;
      }
      const currentHeads = documentHeads[index];
      return !(currentHeads !== null && currentHeads !== undefined && headsEquals(currentHeads, targetHeads));
    });
    if (headsToWait.length > 0) {
      await Promise.all(
        headsToWait.map(async (entry) => {
          using lease = await this.loadDoc<DatabaseDirectory>(ctx, entry.documentId as DocumentId);
          invariant(lease, 'Document handle must be available when waiting for heads replication.');
          await waitForHeads(lease, entry.heads!);
        }),
      );
    }

    // Flush to disk handles loaded to memory also so that the indexer can pick up the changes.
    await this._repo.flush(documentIds);
  }

  /** Whether `peerId` may exchange `documentId` with us; a quarantined document is exchanged with no one. */
  private async _isAllowed(documentId: DocumentId, peerId: PeerId): Promise<boolean> {
    if (this.#quarantined.has(documentId)) {
      return false;
    }
    return this._echoNetworkAdapter.shouldAdvertise(peerId, { documentId });
  }

  /**
   * Places a document no collection, loaded handle or credential places yet, so the sync policy accepts it from a
   * peer while it is fetched: a v3 denial blocks receiving as well as sending.
   */
  assignDocumentToSpace(documentId: DocumentId, spaceId: SpaceId): void {
    if (this.#spaceHints.get(documentId) === spaceId) {
      return;
    }
    this.#spaceHints.set(documentId, spaceId);
    if (!this.isOpen) {
      return;
    }
    void this._syncPolicy
      .reevaluate((entry) => entry.documentId === documentId && !entry.access)
      .then((granted) => this._syncDocuments(granted))
      .catch((err) => log.warn('failed to re-run sync decisions for a placed document', { documentId, err }));
  }

  /**
   * Re-runs the decisions that denied. A denial depends on what the host knows — the document's space, a peer's
   * collection — and stops the document moving in both directions, so it must be re-asked once that knowledge grows.
   */
  private async _reviewAccess(): Promise<void> {
    const granted = await this._syncPolicy.reevaluate((entry) => !entry.access);
    await this._syncDocuments(granted);
  }

  /** A connected peer gained or lost access to spaces, so every decision for it may have changed either way. */
  private _onAuthScopeChanged(peerId: PeerId): void {
    void this._syncPolicy
      .reevaluate((entry) => this._syncPolicy.getPeerId(entry.subductionPeerId) === peerId)
      .then((granted) => this._syncDocuments(granted))
      .catch((err) => log.warn('failed to re-run sync decisions after an auth scope change', { peerId, err }));
  }

  /**
   * Re-syncs the newly granted documents this host opens or stores: a peer whose lookup already settled as
   * unavailable does not ask again, so the holder has to offer it, evicted or not.
   */
  private async _syncDocuments(documentIds: Iterable<DocumentId>): Promise<void> {
    await Promise.all(
      Array.from(new Set(documentIds), async (documentId) => {
        const status = this._queryState(documentId);
        const open = status === 'ready' || status === 'loading' || status === 'unavailable';
        if (open || (await this.#storedTreeHeads(documentIdToSedimentreeIdHex(documentId)))) {
          this.resyncDocument(documentId);
        }
      }),
    );
  }

  private _shouldSyncCollection(collectionId: string, peerId: PeerId): boolean {
    return this._echoNetworkAdapter.shouldSyncCollection(peerId, { collectionId });
  }

  /**
   * Called by {@link SqliteStorageAdapter} after a batch is committed; the heads are read off the engine later.
   * `documentsSaved` and the oversize check run now, so a flush that stored something has done both by the time it
   * returns.
   */
  private _afterSave(treeIds: ReadonlySet<string>): void {
    if (!this.isOpen) {
      return;
    }
    for (const treeId of treeIds) {
      this._savedTrees.add(treeId);
      this.#invalidateTreeHeads(treeId);
      const documentId = this.#documentIdOfTree(treeId);
      const doc = this._readyHandle(documentId)?.doc();
      if (doc) {
        const { numChanges, numOps } = stats(doc);
        this.#reportOversizedDocument(documentId, { changes: numChanges, ops: numOps });
      }
    }
    this._onHeadsChangedTask?.schedule();
    this.documentsSaved.emit();
    for (const treeId of treeIds) {
      this.#unsettledTrees.add(treeId);
    }
    this.#settleTimer ??= setTimeout(() => this.#settleSavedTrees());
  }

  /** Announces and re-indexes the trees saved before the engine applied them, now that their heads are current. */
  #settleSavedTrees(): void {
    this.#settleTimer = undefined;
    const treeIds = Array.from(this.#unsettledTrees);
    this.#unsettledTrees.clear();
    if (!this.isOpen || treeIds.length === 0) {
      return;
    }
    for (const treeId of treeIds) {
      this._savedTrees.add(treeId);
      this.#invalidateTreeHeads(treeId);
    }
    this._onHeadsChangedTask?.schedule();
    this.documentsSaved.emit();
  }

  /**
   * Warns when a document passes {@link OVERSIZED_DOCUMENT_CHANGES} changes or {@link OVERSIZED_DOCUMENT_OPS} ops,
   * and again at every doubling: a document that keeps growing eventually cannot be loaded at all.
   */
  #reportOversizedDocument(documentId: DocumentId, { changes, ops }: DocumentSize): void {
    const level = oversizeLevel({ changes, ops });
    if (level <= (this.#oversizeReported.get(documentId) ?? -1)) {
      return;
    }
    this.#oversizeReported.set(documentId, level);
    log.warn('oversized automerge document', {
      documentId,
      changes,
      ops,
      changesLimit: OVERSIZED_DOCUMENT_CHANGES,
      opsLimit: OVERSIZED_DOCUMENT_OPS,
    });
  }

  /** A lower bound on a document's ops, read from its stored bytes since loading it is what ran out of memory. */
  async #countStoredOps(documentId: DocumentId): Promise<number> {
    return countStoredOps(await this.#storedBlobs(documentId));
  }

  #treePrefix(documentId: DocumentId): string {
    return `${SUBDUCTION_TREES_PREFIX}${documentIdToSedimentreeIdHex(documentId)}/`;
  }

  /** The record blobs stored for a document, fragments before loose commits so a load applies the bulk first. */
  async #storedBlobs(documentId: DocumentId): Promise<Uint8Array[]> {
    const prefix = this.#treePrefix(documentId);
    const blobs = (await this._storage.loadPrefix(prefix)).filter(
      ([key, data]) => data.length > 0 && STORED_BLOB_PATTERN.test(key.slice(prefix.length)),
    );
    const isFragment = (key: string) => key.startsWith('fragments/', prefix.length);
    return blobs
      .sort(([left], [right]) => Number(isFragment(right)) - Number(isFragment(left)))
      .map(([, data]) => data);
  }

  /** The heads the engine holds for a sedimentree, sorted as `getHeads` sorts them; undefined when it holds none. */
  async #storedTreeHeads(treeId: string): Promise<Heads | undefined> {
    const cached = this.#treeHeads.get(treeId);
    // Copies, since callers own the heads they get back and a cached array is shared.
    if (cached !== undefined) {
      return cached ? [...cached] : undefined;
    }
    const version = this.#treeHeadsVersion.get(treeId);
    const heads = await this._backend.subduction.getHeads(treeId);
    const sorted = heads && heads.length > 0 ? [...heads].sort() : undefined;
    if (this.isOpen && this.#treeHeadsVersion.get(treeId) === version && !this.#unsettledTrees.has(treeId)) {
      this.#cacheTreeHeads(treeId, sorted && [...sorted]);
    }
    return sorted;
  }

  #cacheTreeHeads(treeId: string, heads: Heads | undefined): void {
    this.#treeHeads.set(treeId, heads ?? null);
    this.#staleTreeHeads.delete(treeId);
  }

  #documentIdOfTree(treeId: string): DocumentId {
    let documentId = this.#treeDocumentIds.get(treeId);
    if (documentId === undefined) {
      documentId = sedimentreeHexToDocumentId(treeId);
      this.#treeDocumentIds.set(treeId, documentId);
      this.#documentTreeIds.set(documentId, treeId);
    }
    return documentId;
  }

  /** The sedimentree a document is stored under, or undefined for an id that is not a document id. */
  #treeIdOf(documentId: DocumentId): string | undefined {
    let treeId = this.#documentTreeIds.get(documentId);
    if (treeId === undefined && isValidDocumentId(documentId)) {
      treeId = documentIdToSedimentreeIdHex(documentId);
      this.#documentTreeIds.set(documentId, treeId);
    }
    return treeId;
  }

  #invalidateTreeHeads(treeId: string): void {
    this.#treeHeads.delete(treeId);
    this.#treeHeadsVersion.set(treeId, ++this.#treeHeadsTick);
    if (this.#treeHeadsComplete) {
      this.#staleTreeHeads.add(treeId);
    }
  }

  private async _isDocumentInRemoteCollection(params: RemoteDocumentExistenceCheckProps): Promise<boolean> {
    for (const collectionId of this._collectionSynchronizer.getRegisteredCollectionIds()) {
      const remoteCollections = this._collectionSynchronizer.getRemoteCollectionStates(collectionId);
      const remotePeerDocs = remoteCollections.get(params.peerId as PeerId)?.documents;
      if (remotePeerDocs && params.documentId in remotePeerDocs) {
        return true;
      }
    }
    return false;
  }

  private async _getContainingSpaceForDocument(documentId: string): Promise<PublicKey | null> {
    // This runs inside the sync policy. It must NOT wait for the document to load: the load itself
    // waits on the policy's answer for the peers that hold the document, so awaiting it deadlocks.
    //
    // Read the spaceKey iff the document is already loaded; otherwise fall through to the
    // `_getSpaceKeyByRootDocumentId` lookup or the `isDocumentInRemoteCollection` check on the caller.
    const doc = isValidDocumentId(documentId) ? this._readyHandle<DatabaseDirectory>(documentId)?.doc() : undefined;
    if (doc) {
      const spaceKeyHex = DatabaseDirectory.getSpaceKey(doc);
      if (spaceKeyHex) {
        return PublicKey.from(spaceKeyHex);
      }
    }

    // Edge case on initial space setup: a peer may be sharing the space root document
    // with us after a successful invitation, before our local handle has any data.
    const rootDocSpaceKey = this._getSpaceKeyByRootDocumentId?.(documentId);
    if (rootDocSpaceKey) {
      return rootDocSpaceKey;
    }

    return null;
  }

  /**
   * Resolve the space id owning a document for the sync policy.
   *
   * Membership is answered first from the local collection state — the space root's document
   * list (root + linked docs), maintained by `updateLocalCollectionState`. That mapping survives
   * handle eviction and never blocks on the document loading, so a doc the node owns but whose
   * handle is evicted or still `'loading'` resolves to its space instead of reading as "not in any
   * space" and producing a spurious denial. This must stay synchronous for the same reason
   * `_getContainingSpaceForDocument` refuses to await the load.
   *
   * Falls back to the document's own embedded space key (loaded handle) / the root-doc lookup for
   * a doc not yet linked into any local collection (e.g. inbound during initial sync).
   */
  async getContainingSpaceIdForDocument(documentId: string): Promise<SpaceId | null> {
    for (const collectionId of this._collectionSynchronizer.getRegisteredCollectionIds()) {
      const state = this._collectionSynchronizer.getLocalCollectionState(collectionId);
      if (!state || !(documentId in state.documents)) {
        continue;
      }
      // Only space collections (`space:<spaceId>[:<root>]`) carry a resolvable owner; a non-space
      // collection id yields null (rather than throwing on the policy path) and the scan
      // continues to the next registered collection.
      const spaceId = tryGetSpaceIdFromCollectionId(collectionId);
      if (spaceId) {
        return spaceId;
      }
    }

    const spaceKey = await this._getContainingSpaceForDocument(documentId);
    if (spaceKey) {
      return createIdFromSpaceKey(spaceKey);
    }

    // Last, so a caller's hint never moves a document out of a space that verified data places it in.
    return this.#spaceHints.get(documentId) ?? null;
  }

  /**
   * Flush documents to disk. Rejects when a store of a targeted document failed: the backend does not retry one.
   *
   * Head updates are published into the collection synchronizer asynchronously by
   * {@link _onHeadsChangedTask}; callers needing an up-to-date sync-state view should subscribe to
   * {@link collectionStateUpdated} rather than sampling immediately after flush.
   */
  @trace.span({ showInBrowserTimeline: true, showInRemoteTracing: false })
  async flush(ctx: Context, { documentIds }: DataService.FlushRequest = {}): Promise<void> {
    if (!this.isOpen) {
      return;
    }
    await this._repo.flush(documentIds?.filter(isValidDocumentId));
  }

  /**
   * Returns current heads of each requested document: a loaded document's own, otherwise what the engine stores.
   * Undefined for one with no stored history, or an id that is not a document id.
   */
  async getHeads(documentIds: DocumentId[]): Promise<(Heads | undefined)[]> {
    return Promise.all(
      documentIds.map(async (documentId) => {
        const treeId = this.#treeIdOf(documentId);
        if (treeId === undefined) {
          return undefined;
        }
        const doc = this._readyHandle(documentId)?.doc();
        return doc ? getHeads(doc) : this.#storedTreeHeads(treeId);
      }),
    );
  }

  /** The heads each document's stored records reach, whatever is loaded and unsaved. */
  async getStoredHeads(documentIds: DocumentId[]): Promise<(Heads | undefined)[]> {
    return Promise.all(
      documentIds.map(async (documentId) => {
        const treeId = this.#treeIdOf(documentId);
        return treeId === undefined ? undefined : this.#storedTreeHeads(treeId);
      }),
    );
  }

  /**
   * Iterate over all document heads stored on disk: one engine pass on the first call, the heads cache after it.
   */
  async *listDocumentHeads(): AsyncGenerator<{ documentId: DocumentId; heads: Heads }> {
    if (!this.#treeHeadsComplete) {
      const tick = this.#treeHeadsTick;
      const all = await this._backend.subduction.getAllHeads();
      if (!this.isOpen) {
        return;
      }
      for (const { id, heads } of all) {
        if ((this.#treeHeadsVersion.get(id) ?? 0) <= tick && !this.#unsettledTrees.has(id)) {
          this.#cacheTreeHeads(id, heads.length > 0 ? [...heads].sort() : undefined);
        } else {
          this.#staleTreeHeads.add(id);
        }
      }
      // Trees saved during the pass may be missing from it; the listing reads them afresh.
      for (const [id, version] of this.#treeHeadsVersion) {
        if (version > tick && !this.#treeHeads.has(id)) {
          this.#staleTreeHeads.add(id);
        }
      }
      this.#treeHeadsComplete = true;
    }

    const stale = Array.from(this.#staleTreeHeads);
    const fresh = new Map(await Promise.all(stale.map(async (id) => [id, await this.#storedTreeHeads(id)] as const)));
    for (const [id, heads] of Array.from(this.#treeHeads)) {
      if (heads && !fresh.has(id)) {
        yield { documentId: this.#documentIdOfTree(id), heads: [...heads] };
      }
    }
    for (const [id, heads] of fresh) {
      if (heads) {
        yield { documentId: this.#documentIdOfTree(id), heads };
      }
    }
  }

  //
  // Collection sync.
  //

  getLocalCollectionState(collectionId: string): CollectionState | undefined {
    return this._collectionSynchronizer.getLocalCollectionState(collectionId);
  }

  getRemoteCollectionStates(collectionId: string): ReadonlyMap<PeerId, CollectionState> {
    return this._collectionSynchronizer.getRemoteCollectionStates(collectionId);
  }

  refreshCollection(collectionId: string): void {
    this._collectionSynchronizer.refreshCollection(collectionId);
  }

  /**
   * Snapshot of local-vs-remote collection state for the given collectionId.
   *
   * Eventually consistent. A single emission via `collectionStateUpdated` may
   * reflect stale local heads if a local save is mid-propagation through
   * `_onHeadsChangedTask` (the deferred task that publishes `_afterSave` head
   * updates into `_collectionSynchronizer`). The follow-up emission from
   * `_onHeadsChanged` will reflect the up-to-date heads. Consumers must not
   * treat any single emission as authoritative; subscribe to the stream and
   * converge.
   */
  async getCollectionSyncState(collectionId: string): Promise<DataService.SpaceSyncState> {
    const result: DataService.SpaceSyncState = {
      peers: [],
    };

    const localState = this.getLocalCollectionState(collectionId);
    const remoteState = this.getRemoteCollectionStates(collectionId);

    if (!localState) {
      return result;
    }

    for (const [peerId, state] of remoteState) {
      const isEdgePeer = isEdgePeerId(peerId);
      // For edge peers, intersect the remote view with the local key set so
      // edge orphans (sedimentrees the edge still knows about but the local
      // root no longer references) don't inflate counts or appear unsynced.
      const effectiveRemote = isEdgePeer ? subsetRemoteToLocal(localState, state) : state;
      const diff = diffCollectionStateForPeer(localState, state, {
        isEdgePeer,
        hasLocalChange: (documentId, changeHash) => this._hasLocalChange(documentId, changeHash),
      });
      result.peers!.push({
        peerId,
        missingOnRemote: diff.missingOnRemote.length,
        missingOnLocal: diff.missingOnLocal.length,
        differentDocuments: diff.different.length,
        localDocumentCount: Object.entries(localState.documents).filter(([_, heads]) => heads.length > 0).length,
        remoteDocumentCount: Object.entries(effectiveRemote.documents).filter(([_, heads]) => heads.length > 0).length,
        totalDocumentCount: new Set([...Object.keys(localState.documents), ...Object.keys(effectiveRemote.documents)])
          .size,
        unsyncedDocumentCount: new Set([...diff.missingOnLocal, ...diff.missingOnRemote, ...diff.different]).size,
      });
    }

    return result;
  }

  /**
   * Update the local collection state based on the locally stored document heads.
   */
  async updateLocalCollectionState(collectionId: string, allDocumentIds: DocumentId[]): Promise<void> {
    // Never advertised: a peer would replicate the document to us or ask us to serve it.
    const documentIds = allDocumentIds.filter((documentId) => !this.#quarantined.has(documentId));
    const heads = await this.getHeads(documentIds);
    const documents: Record<DocumentId, Heads> = Object.fromEntries(
      heads.map((heads, index) => [documentIds[index], heads ?? []]),
    );
    this._collectionSynchronizer.setLocalCollectionState(collectionId, { documents });
    // Notify subscribers (e.g. data-service `subscribeSpaceSyncState`) that local state changed.
    // `setLocalCollectionState` only emits `peerCollectionStateUpdated` for peers that already
    // have a recorded remote state; on a fresh space (no remote yet) the membership refresh
    // would otherwise be silent and subscribers would never wake up. The sibling local-write
    // path in `_onHeadsChanged` follows the same "mutate, then emit" pattern.
    this.collectionStateUpdated.emit({ collectionId: collectionId as CollectionId });
    // The documents now resolve to this space, which can turn a denial into a grant.
    this._accessReviewTask?.schedule();

    // Proactively push our updated local state to peers that are interested in this collection.
    // This reduces reliance on the next periodic query and prevents replication stalls in fast
    // paths where the remote queries before our local state is ready.
    const interestedPeers = this._echoNetworkAdapter.getPeersInterestedInCollection(collectionId);
    if (interestedPeers.length > 0) {
      for (const peerId of interestedPeers) {
        this._sendCollectionState(collectionId, peerId, { documents });
      }
    }
  }

  async clearLocalCollectionState(collectionId: string): Promise<void> {
    this._collectionSynchronizer.clearLocalCollectionState(collectionId);
    // With no local state `_handleCollectionSync` returns before its convergence cleanup, so a
    // cleared collection's entries would otherwise outlive it and suppress the first resync if it
    // is registered again.
    for (const [resyncKey, entry] of this._divergedResyncHeads) {
      if (entry.collectionId === collectionId) {
        this._divergedResyncHeads.delete(resyncKey);
      }
    }
  }

  /** For the collection diff: an evicted document holds only the changes confirmed while it was resident. */
  private _hasLocalChange(documentId: DocumentId, changeHash: string): boolean {
    // A malformed head is unanswerable, and calling it missing would keep the document `different` forever.
    if (!CHANGE_HASH_PATTERN.test(changeHash)) {
      return true;
    }
    const doc = this._readyHandle(documentId)?.doc();
    if (!doc) {
      return this._confirmedChanges.get(documentId)?.has(changeHash) ?? false;
    }
    if (!changeIsPresentInDoc(doc, changeHash)) {
      return false;
    }
    this._confirmChange(documentId, changeHash);
    return true;
  }

  private async _confirmFromStorage(
    documentIds: DocumentId[],
    localState: CollectionState,
    remoteState: CollectionState,
  ): Promise<DocumentId[]> {
    const unconfirmed: DocumentId[] = [];
    for (const documentId of documentIds) {
      const local = localState.documents[documentId] ?? [];
      const beyond = (remoteState.documents[documentId] ?? []).filter(
        (head) => !local.includes(head) && !this._hasLocalChange(documentId, head),
      );
      if (beyond.length === 0) {
        continue;
      }
      const isStored = await this._storedHistoryCheck(documentId, local);
      if (beyond.every(isStored)) {
        for (const head of beyond) {
          this._confirmChange(documentId, head);
        }
      } else {
        unconfirmed.push(documentId);
      }
    }
    return unconfirmed;
  }

  /** Whether a change is in the document's stored history: reachable through stored records down to `heads`. */
  private async _storedHistoryCheck(
    documentId: DocumentId,
    heads: readonly string[],
  ): Promise<(hash: string) => boolean> {
    const treeId = documentIdToSedimentreeIdHex(documentId);
    const subduction = this._backend.subduction;
    const [commits, fragments] = await Promise.all([subduction.getCommits(treeId), subduction.getFragments(treeId)]);
    const beneath = new Map<string, readonly string[]>();
    for (const commit of commits ?? []) {
      beneath.set(commit.head, commit.parents);
    }
    for (const fragment of fragments ?? []) {
      beneath.set(fragment.head, fragment.boundary);
    }

    const known = new Map<string, boolean>(heads.map((head) => [head, true]));
    return (hash) => {
      const stack = [hash];
      const visiting = new Set<string>();
      while (stack.length > 0) {
        const current = stack[stack.length - 1];
        if (known.has(current)) {
          stack.pop();
          continue;
        }
        const dependencies = this._hasLocalChange(documentId, current) ? [] : beneath.get(current);
        if (dependencies === undefined) {
          known.set(current, false);
          stack.pop();
          continue;
        }
        const pending = dependencies.filter((dependency) => !known.has(dependency));
        if (pending.length > 0 && !visiting.has(current)) {
          visiting.add(current);
          stack.push(...pending);
          continue;
        }
        known.set(
          current,
          dependencies.every((dependency) => known.get(dependency) === true),
        );
        stack.pop();
      }
      return known.get(hash) === true;
    };
  }

  private _confirmChange(documentId: DocumentId, changeHash: string): void {
    const confirmed = this._confirmedChanges.get(documentId) ?? new Set<string>();
    if (!confirmed.has(changeHash) && confirmed.size >= MAX_CONFIRMED_PER_DOCUMENT) {
      confirmed.clear();
    }
    confirmed.add(changeHash);
    // Re-inserted so iteration starts at the least recently confirmed document, which the cap drops.
    this._confirmedChanges.delete(documentId);
    this._confirmedChanges.set(documentId, confirmed);
    if (this._confirmedChanges.size > MAX_CONFIRMED_DOCUMENTS) {
      const [leastRecent] = this._confirmedChanges.keys();
      this._confirmedChanges.delete(leastRecent);
    }
  }

  private _onCollectionStateQueried(collectionId: string, peerId: PeerId): void {
    this._collectionSynchronizer.onCollectionStateQueried(collectionId, peerId);
  }

  private _onCollectionStateReceived(collectionId: string, peerId: PeerId, state: unknown): void {
    this._collectionSynchronizer.onRemoteStateReceived(collectionId, peerId, decodeCollectionState(state));
  }

  private _queryCollectionState(collectionId: string, peerId: PeerId): void {
    this._echoNetworkAdapter.queryCollectionState(collectionId, peerId);
  }

  private _sendCollectionState(collectionId: string, peerId: PeerId, state: CollectionState): void {
    this._echoNetworkAdapter.sendCollectionState(collectionId, peerId, encodeCollectionState(state));
  }

  private _onPeerConnected(peerId: PeerId): void {
    this._collectionSynchronizer.onConnectionOpen(peerId);
  }

  private _onPeerDisconnected(peerId: PeerId): void {
    // Passes are only consecutive within one connection.
    for (const syncKey of this._nonConvergingSyncPasses.keys()) {
      if (syncKey.endsWith(`:${peerId}`)) {
        this._nonConvergingSyncPasses.delete(syncKey);
      }
    }
    // A reconnect is a fresh chance for the push that did not land, so the resync budget resets
    // with the connection.
    for (const [resyncKey, entry] of this._divergedResyncHeads) {
      if (entry.peerId === peerId) {
        this._divergedResyncHeads.delete(resyncKey);
      }
    }
    this._collectionSynchronizer.onConnectionClosed(peerId);
  }

  private _onRemoteCollectionStateUpdated(collectionId: string, peerId: PeerId): void {
    this._collectionsToSync.add({ collectionId, peerId });
    this._syncTask?.schedule();
    // A document the peer now lists is one it may exchange with us, which can turn a denial into a grant.
    this._accessReviewTask?.schedule();
  }

  private async _handleCollectionSync(ctx: Context, collectionId: string, peerId: PeerId) {
    const localState = this._collectionSynchronizer.getLocalCollectionState(collectionId);
    const remoteState = this._collectionSynchronizer.getRemoteCollectionStates(collectionId).get(peerId);

    if (!localState || !remoteState) {
      return;
    }

    const diff = diffCollectionStateForPeer(localState, remoteState, {
      isEdgePeer: isEdgePeerId(peerId),
      hasLocalChange: (documentId, changeHash) => this._hasLocalChange(documentId, changeHash),
    });
    const { different, missingOnLocal, missingOnRemote } = diff;
    const advertised = await this._confirmFromStorage(
      diff.advertised.filter((documentId) => isValidDocumentId(documentId)),
      localState,
      remoteState,
    );
    if (ctx.disposed) {
      return;
    }

    const syncKey = `${collectionId}:${peerId}`;
    if (different.length === 0 && missingOnLocal.length === 0 && missingOnRemote.length === 0) {
      this._nonConvergingSyncPasses.delete(syncKey);
      // An advertised document keeps its entry, so the same heads kick one sync round, not one per pass.
      const kicked = new Set<string>(advertised);
      for (const [resyncKey, entry] of this._divergedResyncHeads) {
        if (entry.collectionId === collectionId && entry.peerId === peerId && !kicked.has(entry.documentId)) {
          this._divergedResyncHeads.delete(resyncKey);
        }
      }
    } else {
      this._reportNonConvergence(collectionId, peerId, localState, remoteState, {
        different,
        missingOnLocal,
        missingOnRemote,
      });
    }

    // An advertised document is in sync, but a sync round costs little and delivers the change if it is new.
    // A mesh peer's diff is symmetric, so it can still offer a document this host quarantined, or name one by an id
    // that is not a document id at all.
    const toReplicate = [...different, ...advertised, ...missingOnRemote, ...missingOnLocal].filter(
      (documentId) => isValidDocumentId(documentId) && !this.#quarantined.has(documentId),
    );
    if (toReplicate.length === 0) {
      return;
    }

    // Per-document state included: a document stuck in `unavailable`/`loading` here on every diff
    // pass is one no connected peer serves.
    log('replicating documents after collection sync', {
      collectionId,
      peerId,
      count: toReplicate.length,
      handleStates: Object.fromEntries(toReplicate.map((documentId) => [documentId, this._queryState(documentId)])),
    });

    const diverged = new Set<DocumentId>([...different, ...advertised]);
    const onlyRemoteLacks = new Set<DocumentId>(missingOnRemote);
    for (const documentId of toReplicate) {
      const status = this._queryState(documentId);
      const open = status === 'ready' || status === 'loading' || status === 'unavailable';
      if (diverged.has(documentId)) {
        // One round per head pair is the budget, resident or not: a round already spent against this exact pair cannot
        // do better, while either side advancing re-opens it. An evicted document spends it on the load below.
        const resyncKey = JSON.stringify([collectionId, peerId, documentId]);
        const heads = `${(localState.documents[documentId] ?? []).join(',')}|${(remoteState.documents[documentId] ?? []).join(',')}`;
        if (this._divergedResyncHeads.get(resyncKey)?.heads === heads) {
          // Verbose: this fires on every diff pass for docs that are in practice fully synced,
          // so at warn level it floods the console without indicating a real fault.
          log.verbose('diverged document already resynced at these heads', {
            collectionId,
            peerId,
            documentId,
            sedimentreeId: documentIdToSedimentreeIdHex(documentId),
          });
          continue;
        }
        this._divergedResyncHeads.set(resyncKey, { collectionId, peerId, documentId, heads });
        // The engine syncs an open document only when it opens or a decision changes, so it needs a round of its own.
        if (open) {
          log('resyncing diverged document', {
            collectionId,
            peerId,
            documentId,
            sedimentreeId: documentIdToSedimentreeIdHex(documentId),
            localHeads: localState.documents[documentId],
            remoteHeads: remoteState.documents[documentId],
          });
          this.resyncDocument(documentId);
        }
      }
      if (onlyRemoteLacks.has(documentId)) {
        // Once per local heads, as for a diverged document: a remote state that is merely stale names every document
        // of the space on every pass, and each open re-sends the document's records to a peer that may hold them.
        const resyncKey = JSON.stringify([collectionId, peerId, documentId]);
        const heads = (localState.documents[documentId] ?? []).join(',');
        if (this._divergedResyncHeads.get(resyncKey)?.heads === heads) {
          continue;
        }
        this._divergedResyncHeads.set(resyncKey, { collectionId, peerId, documentId, heads });
      }
      // Opening a document starts its sync round, and an open one syncs every connection it gains.
      this._leaseUntilSettled(documentId);
    }
  }

  /** Counts a pass that left the pair diverged, with both sides' heads so a stuck document is diagnosable from logs. */
  private _reportNonConvergence(
    collectionId: string,
    peerId: PeerId,
    localState: CollectionState,
    remoteState: CollectionState,
    { different, missingOnLocal, missingOnRemote }: Omit<CollectionStateDiff, 'advertised'>,
  ): void {
    const syncKey = `${collectionId}:${peerId}`;
    const passes = (this._nonConvergingSyncPasses.get(syncKey) ?? 0) + 1;
    this._nonConvergingSyncPasses.set(syncKey, passes);
    const overThreshold = passes - NON_CONVERGENCE_WARN_THRESHOLD;
    if (overThreshold >= 0 && overThreshold % NON_CONVERGENCE_WARN_INTERVAL === 0) {
      // Reported for the undelivered documents as well as the diverged ones: a pair stuck on a
      // permanent `missingOnRemote` otherwise logs every detail field empty, which reads as "never
      // got a handle" when the document is resident and the remote holds a headless fragment for it.
      const stuck = [...different, ...missingOnRemote];
      const context = {
        collectionId,
        peerId,
        passes,
        missingOnLocal,
        missingOnRemote,
        different,
        localHeads: Object.fromEntries(stuck.map((documentId) => [documentId, localState.documents[documentId]])),
        remoteHeads: Object.fromEntries(stuck.map((documentId) => [documentId, remoteState.documents[documentId]])),
        // Subduction addresses documents by sedimentree id, so without this a log bundle cannot be
        // searched for the stuck document's storage or policy activity.
        sedimentreeIds: Object.fromEntries(
          stuck.map((documentId) => [documentId, documentIdToSedimentreeIdHex(documentId)]),
        ),
        handleStates: Object.fromEntries(stuck.map((documentId) => [documentId, this._queryState(documentId)])),
      };
      // Two call sites rather than an aliased log function: `@dxos/log` injects call metadata at
      // the call site, so an alias loses its file and line.
      if (passes >= NON_CONVERGENCE_ERROR_THRESHOLD) {
        log.error('collection sync not converging', context);
      } else {
        log.warn('collection sync not converging', context);
      }
    }
  }

  /**
   * Leases a document until its query settles, which both triggers replication and keeps the
   * document resident while its bytes are in flight — nothing else holds it until they land.
   *
   * Bounded by {@link REPLICATION_LEASE_TIMEOUT} rather than waiting for `'ready'` forever: a peer
   * can advertise a document it never delivers, and `'unavailable'` is transient here (the query
   * reports it whenever no source can serve the document *yet*), so it cannot be the release signal.
   */
  private _leaseUntilSettled(documentId: DocumentId): void {
    if (this._replicationLeases.has(documentId) || this.#quarantined.has(documentId)) {
      return;
    }
    const lease = this.acquireDoc(documentId);
    this._replicationLeases.set(documentId, lease);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      clearTimeout(timer);
      if (this._replicationLeases.delete(documentId)) {
        lease[Symbol.dispose]();
      }
    };
    const settled = (state: HandleQueryState) => state === 'ready' || state === 'failed' || state === 'deleted';
    if (settled(lease.state)) {
      release();
      return;
    }
    const unsubscribe = lease.subscribe(({ state }) => {
      if (settled(state)) {
        unsubscribe();
        release();
      }
    });
    timer = setTimeout(() => {
      log('replication lease expired before the document settled', { documentId });
      unsubscribe();
      release();
    }, REPLICATION_LEASE_TIMEOUT);
  }

  private _onHeadsChanged(docHeads: [DocumentId, Heads][]): void {
    for (const [documentId, heads] of docHeads) {
      this.documentHeadsChanged.emit({ documentId, heads });
    }

    const collectionsChanged = new Set<CollectionId>();

    for (const collectionId of this._collectionSynchronizer.getRegisteredCollectionIds()) {
      const state = this._collectionSynchronizer.getLocalCollectionState(collectionId);
      if (!state) {
        continue;
      }
      let documents: Record<DocumentId, Heads> | undefined;

      for (const [documentId, heads] of docHeads) {
        const current = state.documents[documentId];
        // Collection membership is owned by `updateLocalCollectionState` (driven by
        // `SpaceStateManager.spaceDocumentListUpdated`). A save happens for every document
        // written — including the space root, system docs, and transiently-fetched docs that
        // haven't been admitted to any collection — so we only refresh heads for documents the
        // membership path has already registered. Adding new keys here would leak
        // non-collection docs into the broadcast state and race with the authoritative rebuild
        // in `updateLocalCollectionState`.
        if (current === undefined) {
          continue;
        }
        if (headsEquals(current, heads)) {
          continue;
        }
        documents ??= { ...state.documents };
        documents[documentId] = heads;
      }

      if (documents) {
        this._collectionSynchronizer.setLocalCollectionState(collectionId, { documents });
        collectionsChanged.add(collectionId as CollectionId);
      }
    }

    for (const collectionId of collectionsChanged) {
      this.collectionStateUpdated.emit({ collectionId });
    }
  }
}

const waitForHeads = async (lease: DocumentLease<DatabaseDirectory>, heads: Heads) => {
  const unavailableHeads = new Set(heads);

  // Check the current doc first, then subscribe to `change` to catch later updates.
  const checkPresentHeads = () => {
    const doc = lease.doc();
    for (const changeHash of unavailableHeads.values()) {
      if (changeIsPresentInDoc(doc, changeHash)) {
        unavailableHeads.delete(changeHash);
      }
    }
  };

  checkPresentHeads();
  if (unavailableHeads.size === 0) {
    return;
  }

  await new Promise<void>((resolve) => {
    const onChange = () => {
      checkPresentHeads();
      if (unavailableHeads.size === 0) {
        lease.off('change', onChange);
        resolve();
      }
    };
    lease.on('change', onChange);
  });
};

/** A hex-encoded change hash, the only form `getChangeByHash` accepts. */
const CHANGE_HASH_PATTERN = /^[0-9a-f]{64}$/;

const MAX_CONFIRMED_PER_DOCUMENT = 64;

const MAX_CONFIRMED_DOCUMENTS = 1_000;

const changeIsPresentInDoc = (doc: Doc<any>, changeHash: string): boolean => {
  return !!getBackend(doc).getChangeByHash(changeHash);
};

const decodeCollectionState = (state: unknown): CollectionState => {
  invariant(typeof state === 'object' && state !== null, 'Invalid state');

  return state as CollectionState;
};

const encodeCollectionState = (state: CollectionState): unknown => {
  return state;
};
