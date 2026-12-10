//
// Copyright 2024 DXOS.org
//

import { type PeerId } from '@automerge/automerge-repo';

import { Event, synchronized } from '@dxos/async';
import { type Context, LifecycleState } from '@dxos/context';
import { invariant } from '@dxos/invariant';
import { type PublicKey, type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { MESSAGE_TYPE_SUBDUCTION_CONNECTION, type SubductionConnectionMessage } from '@dxos/protocols';
import { isNonNullable } from '@dxos/util';

import {
  type AutomergeReplicator,
  type AutomergeReplicatorConnection,
  type RemoteDocumentExistenceCheckProps,
  type ReplicatorConnectionMessage,
  type ShouldAdvertiseProps,
  type ShouldSyncCollectionProps,
} from './echo-replicator.ts';
import { PeerNotFoundError } from './errors.ts';
import {
  type CollectionQueryMessage,
  type CollectionStateMessage,
  isCollectionQueryMessage,
  isCollectionStateMessage,
} from './network-protocol.ts';

export interface NetworkDataMonitor {
  recordPeerConnected(peerId: string): void;
  recordPeerDisconnected(peerId: string): void;
  recordMessageSent(message: ReplicatorConnectionMessage, duration: number): void;
  recordMessageReceived(message: ReplicatorConnectionMessage): void;
  recordMessageSendingFailed(message: ReplicatorConnectionMessage): void;
}

/** One Subduction transport frame from a connected peer. */
export type SubductionFrame = { peerId: PeerId; data: Uint8Array };

export type EchoNetworkAdapterProps = {
  getContainingSpaceForDocument: (documentId: string) => Promise<PublicKey | null>;
  getContainingSpaceIdForDocument: (documentId: string) => Promise<SpaceId | null>;
  isDocumentInRemoteCollection: (params: RemoteDocumentExistenceCheckProps) => Promise<boolean>;
  onCollectionStateQueried: (collectionId: string, peerId: PeerId) => void;
  onCollectionStateReceived: (collectionId: string, peerId: PeerId, state: unknown) => void;
  /** Invoked when a replicator connection opens (including after reconnect). */
  onConnectionOpen?: () => void;
  /** A connected peer gained or lost access to spaces, so every document decision for it is stale. */
  onConnectionAuthScopeChanged: (peerId: PeerId) => void;
  monitor?: NetworkDataMonitor;
};

type ConnectionEntry = {
  isOpen: boolean;
  connection: AutomergeReplicatorConnection;
  reader: ReadableStreamDefaultReader<ReplicatorConnectionMessage>;
  writer: WritableStreamDefaultWriter<ReplicatorConnectionMessage>;
};

/**
 * Manages a set of {@link AutomergeReplicator} instances: one connection per remote peer, carrying collection-sync
 * messages and the Subduction frames {@link EchoSubductionNetwork} turns into transports.
 */
export class EchoNetworkAdapter {
  private readonly _replicators = new Set<AutomergeReplicator>();
  /**
   * Remote peer id -> connection.
   */
  private readonly _connections = new Map<PeerId, ConnectionEntry>();
  /** Peers mid-reset, whose event pair must not read as a peer leaving and rejoining (DX-1277). */
  private readonly _resettingTransports = new Set<PeerId>();
  private _lifecycleState: LifecycleState = LifecycleState.CLOSED;
  private _peerId: PeerId | undefined;

  /** A peer's connection opened, or its transport is being re-run (see {@link isTransportResetting}). */
  public readonly peerCandidate = new Event<PeerId>();
  /** A peer's connection closed, or its transport is being re-run (see {@link isTransportResetting}). */
  public readonly peerDisconnected = new Event<PeerId>();
  public readonly subductionFrame = new Event<SubductionFrame>();

  constructor(private readonly _params: EchoNetworkAdapterProps) {}

  /** This host's id on every replicator connection; set by {@link open}. */
  get peerId(): PeerId | undefined {
    return this._peerId;
  }

  @synchronized
  async open(peerId: PeerId): Promise<void> {
    if (this._lifecycleState === LifecycleState.OPEN) {
      return;
    }
    this._peerId = peerId;
    this._lifecycleState = LifecycleState.OPEN;
  }

  @synchronized
  async close(): Promise<this | undefined> {
    if (this._lifecycleState === LifecycleState.CLOSED) {
      return this;
    }

    for (const replicator of this._replicators) {
      await replicator.disconnect();
    }
    this._replicators.clear();

    this._lifecycleState = LifecycleState.CLOSED;
  }

  /** Peers with an open connection. */
  get connectedPeers(): PeerId[] {
    return Array.from(this._connections.entries())
      .filter(([, entry]) => entry.isOpen)
      .map(([peerId]) => peerId);
  }

  /** True while {@link _onConnectionTransportReset} is emitting for `peerId`; see that method. */
  public isTransportResetting(peerId: PeerId): boolean {
    return this._resettingTransports.has(peerId);
  }

  public onConnectionAuthScopeChanged(peer: PeerId): void {
    const entry = this._connections.get(peer);
    if (entry) {
      this._onConnectionAuthScopeChanged(entry.connection);
    }
  }

  @synchronized
  async addReplicator(ctx: Context, replicator: AutomergeReplicator): Promise<void> {
    invariant(this._lifecycleState === LifecycleState.OPEN);
    invariant(this._peerId);
    invariant(!this._replicators.has(replicator));

    this._replicators.add(replicator);
    await replicator.connect(ctx, {
      peerId: this._peerId,
      onConnectionOpen: this._onConnectionOpen.bind(this),
      onConnectionClosed: this._onConnectionClosed.bind(this),
      onConnectionAuthScopeChanged: this._onConnectionAuthScopeChanged.bind(this),
      onConnectionTransportReset: this._onConnectionTransportReset.bind(this),
      isDocumentInRemoteCollection: this._params.isDocumentInRemoteCollection,
      getContainingSpaceForDocument: this._params.getContainingSpaceForDocument,
      getContainingSpaceIdForDocument: this._params.getContainingSpaceIdForDocument,
    });
  }

  @synchronized
  async removeReplicator(replicator: AutomergeReplicator): Promise<void> {
    invariant(this._lifecycleState === LifecycleState.OPEN);
    invariant(this._replicators.has(replicator));
    await replicator.disconnect();
    this._replicators.delete(replicator);
  }

  async shouldAdvertise(peerId: PeerId, params: ShouldAdvertiseProps): Promise<boolean> {
    const connection = this._connections.get(peerId);
    if (!connection) {
      // Denies every document for the peer, so a stale peerId reads as a share-policy refusal.
      log.verbose('share policy probe: no connection for peer', { peerId, documentId: params.documentId });
      return false;
    }

    return connection.connection.shouldAdvertise(params);
  }

  shouldSyncCollection(peerId: PeerId, params: ShouldSyncCollectionProps): boolean {
    const connection = this._connections.get(peerId);
    if (!connection) {
      return false;
    }

    return connection.connection.shouldSyncCollection(params);
  }

  sendSubductionFrame(targetId: PeerId, data: Uint8Array): void {
    invariant(this._peerId);
    const message: SubductionConnectionMessage = {
      type: MESSAGE_TYPE_SUBDUCTION_CONNECTION,
      senderId: this._peerId,
      targetId,
      data,
    };
    this._send(message);
  }

  queryCollectionState(collectionId: string, targetId: PeerId): void {
    invariant(this._peerId);
    const message: CollectionQueryMessage = {
      type: 'collection-query',
      senderId: this._peerId,
      targetId,
      collectionId,
    };
    this._send(message);
  }

  sendCollectionState(collectionId: string, targetId: PeerId, state: unknown): void {
    invariant(this._peerId);
    const message: CollectionStateMessage = {
      type: 'collection-state',
      senderId: this._peerId,
      targetId,
      collectionId,
      state,
    };
    this._send(message);
  }

  // TODO(dmaretskyi): Remove.
  getPeersInterestedInCollection(collectionId: string): PeerId[] {
    return Array.from(this._connections.values())
      .map((connection) => {
        return connection.connection.shouldSyncCollection({ collectionId })
          ? (connection.connection.peerId as PeerId)
          : null;
      })
      .filter(isNonNullable);
  }

  private _send(message: CollectionQueryMessage | CollectionStateMessage | SubductionConnectionMessage): void {
    const connectionEntry = this._connections.get(message.targetId);
    if (!connectionEntry) {
      throw new PeerNotFoundError({ context: { peerId: message.targetId } });
    }

    const start = Date.now();
    connectionEntry.writer
      .write(message)
      .then(() => {
        this._params.monitor?.recordMessageSent(message, Date.now() - start);
      })
      .catch((err) => {
        if (connectionEntry.isOpen) {
          log.catch(err);
        }

        this._params.monitor?.recordMessageSendingFailed(message);
      });
  }

  private _onConnectionOpen(connection: AutomergeReplicatorConnection): void {
    log('connection opened', { peerId: connection.peerId });
    invariant(!this._connections.has(connection.peerId as PeerId));
    const connectionEntry: ConnectionEntry = {
      isOpen: true,
      connection,
      reader: connection.readable.getReader(),
      writer: connection.writable.getWriter(),
    };

    this._connections.set(connection.peerId as PeerId, connectionEntry);

    // Read inbound messages.
    queueMicrotask(async () => {
      try {
        while (true) {
          const { done, value } = await connectionEntry.reader.read();
          if (done) {
            break;
          }

          this._onMessage(connectionEntry, value);
        }
      } catch (err) {
        if (connectionEntry.isOpen) {
          log.catch(err);
        }
      }
    });

    log('emit peer-candidate', { peerId: connection.peerId });
    this.peerCandidate.emit(connection.peerId as PeerId);
    this._params.monitor?.recordPeerConnected(connection.peerId);
    this._params.onConnectionOpen?.();
  }

  private _onMessage(connectionEntry: ConnectionEntry, message: ReplicatorConnectionMessage): void {
    if (isCollectionQueryMessage(message)) {
      this._params.onCollectionStateQueried(message.collectionId, message.senderId);
    } else if (isCollectionStateMessage(message)) {
      this._params.onCollectionStateReceived(message.collectionId, message.senderId, message.state);
    } else if (message.type === MESSAGE_TYPE_SUBDUCTION_CONNECTION) {
      // The connection is the sender: a frame claiming another peer must not reach that peer's transport.
      if (message.data?.length > 0 && message.senderId === connectionEntry.connection.peerId) {
        this.subductionFrame.emit({ peerId: message.senderId, data: message.data });
      }
    } else {
      log('dropping a message no subsystem handles', { type: message.type });
    }
    this._params.monitor?.recordMessageReceived(message);
  }

  private _onConnectionClosed(connection: AutomergeReplicatorConnection): void {
    log('connection closed', { peerId: connection.peerId });
    const entry = this._connections.get(connection.peerId as PeerId);
    invariant(entry);

    entry.isOpen = false;
    this.peerDisconnected.emit(connection.peerId as PeerId);
    this._params.monitor?.recordPeerDisconnected(connection.peerId);

    void entry.writer.abort().catch((err) => log.catch(err));
    void entry.reader.cancel().catch((err) => log.catch(err));

    this._connections.delete(connection.peerId as PeerId);
  }

  private _onConnectionAuthScopeChanged(connection: AutomergeReplicatorConnection): void {
    log('Connection auth scope changed', { peerId: connection.peerId });
    invariant(this._connections.has(connection.peerId as PeerId));
    this._params.onConnectionAuthScopeChanged(connection.peerId as PeerId);
  }

  /**
   * Re-run the peer's transport handshake without closing the connection (DX-1275). The event pair
   * is what drives {@link EchoSubductionNetwork} to rebuild the peer's transport; the mark covers
   * exactly this pair, since both emissions are synchronous.
   */
  private _onConnectionTransportReset(connection: AutomergeReplicatorConnection): boolean {
    const peerId = connection.peerId as PeerId;
    const entry = this._connections.get(peerId);
    if (!entry?.isOpen) {
      log('no open connection to reset', { peerId });
      return false;
    }

    log('resetting connection transport', { peerId });
    this._resettingTransports.add(peerId);
    try {
      this.peerDisconnected.emit(peerId);
      this.peerCandidate.emit(peerId);
    } finally {
      this._resettingTransports.delete(peerId);
    }
    return true;
  }
}
