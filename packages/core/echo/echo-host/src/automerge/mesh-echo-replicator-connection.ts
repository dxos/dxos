//
// Copyright 2024 DXOS.org
//

import * as A from '@automerge/automerge';
import { cbor } from '@automerge/automerge-repo';
import { create } from '@bufbuild/protobuf';

import { Resource } from '@dxos/context';
import { invariant } from '@dxos/invariant';
import { type PublicKey } from '@dxos/keys';
import { log } from '@dxos/log';
import type { AutomergeProtocolMessage } from '@dxos/protocols';
import { SyncMessageSchema } from '@dxos/protocols/buf/dxos/mesh/teleport/automerge_pb';
import { AutomergeReplicator, type AutomergeReplicatorFactory } from '@dxos/teleport-extension-automerge-replicator';

import type {
  AutomergeReplicatorConnection,
  ShouldAdvertiseProps,
  ShouldSyncCollectionProps,
} from './echo-replicator.ts';

const DEFAULT_FACTORY: AutomergeReplicatorFactory = (params) => new AutomergeReplicator(...params);

/**
 * Sync messages in flight per connection: a round trip per frame would put the hundreds of frames a join replays ahead
 * of a live edit, and the bound caps what a slow peer makes this side hold.
 */
const MAX_SENDS_IN_FLIGHT = 32;

/**
 * A retried frame would land after the frames sent behind it, so a failed send closes the connection instead and the
 * next connection re-syncs.
 */
const NO_RETRY = { retriesBeforeBackoff: 1, retryBackoff: 0, maxRetries: 1 };

export type MeshReplicatorConnectionProps = {
  ownPeerId: string;
  onRemoteConnected: () => void;
  onRemoteDisconnected: () => void;
  shouldAdvertise: (params: ShouldAdvertiseProps) => Promise<boolean>;
  shouldSyncCollection: (params: ShouldSyncCollectionProps) => boolean;
  replicatorFactory?: AutomergeReplicatorFactory;
};

export class MeshReplicatorConnection extends Resource implements AutomergeReplicatorConnection {
  public readable: ReadableStream<AutomergeProtocolMessage>;
  public writable: WritableStream<AutomergeProtocolMessage>;
  public remoteDeviceKey: PublicKey | null = null;

  public readonly replicatorExtension: AutomergeReplicator;

  private _remotePeerId: string | null = null;
  private _isEnabled = false;
  /** Set once the teleport extension is destroyed, after which no write can reach the remote. */
  #closed = false;
  /** Sends issued and not yet acknowledged, in issue order. */
  readonly #inFlight = new Set<Promise<void>>();

  constructor(private readonly _params: MeshReplicatorConnectionProps) {
    super();

    let readableStreamController!: ReadableStreamDefaultController<AutomergeProtocolMessage>;
    this.readable = new ReadableStream<AutomergeProtocolMessage>({
      start: (controller) => {
        readableStreamController = controller;
        this._ctx.onDispose(() => controller.close());
      },
    });

    this.writable = new WritableStream<AutomergeProtocolMessage>({
      write: async (message: AutomergeProtocolMessage, controller) => {
        // A closed or disabled connection has no live extension behind it, so the message is dropped
        // rather than thrown at a fire-and-forget caller.
        if (this.#closed || !this._isEnabled) {
          log('dropping message for an inactive connection', { peerId: this._remotePeerId, type: message.type });
          return;
        }

        logSendSync(message);
        // The RPC layer delivers requests in the order they are issued, so later frames need not wait for earlier
        // acknowledgements.
        const send: Promise<void> = this.replicatorExtension
          .sendSyncMessage(create(SyncMessageSchema, { payload: cbor.encode(message) }))
          .catch((err) => {
            controller.error(err);
            this._disconnectIfEnabled();
          })
          .finally(() => this.#inFlight.delete(send));
        this.#inFlight.add(send);
        while (this.#inFlight.size >= MAX_SENDS_IN_FLIGHT) {
          await Promise.race(this.#inFlight);
        }
      },
      close: async () => {
        await Promise.all(this.#inFlight);
      },
    });

    const createAutomergeReplicator = this._params.replicatorFactory ?? DEFAULT_FACTORY;
    this.replicatorExtension = createAutomergeReplicator([
      {
        peerId: this._params.ownPeerId,
        sendSyncRetryPolicy: NO_RETRY,
      },
      {
        onStartReplication: async (info, remotePeerId /** Teleport ID */) => {
          // Note: We store only one enabled extension per peer.
          //       There can be a case where two connected peers have more than one teleport connection between them
          //       and each of them uses different teleport connections to send messages.
          //       It works because we receive messages from all teleport connections and Automerge Repo dedup them.
          // TODO(mykola): Use only one teleport connection per peer.

          this.remoteDeviceKey = remotePeerId;

          // Set automerge id.
          this._remotePeerId = info.id;

          log('onStartReplication', { id: info.id, thisPeerId: this.peerId, remotePeerId: remotePeerId.toHex() });

          this._params.onRemoteConnected();
        },
        onSyncMessage: async ({ payload }) => {
          if (!this._isEnabled) {
            return;
          }
          const message = cbor.decode(payload) as AutomergeProtocolMessage;
          // Note: automerge Repo dedup messages.
          readableStreamController.enqueue(message);
        },
        onClose: async () => {
          this.#closed = true;
          // A disabled connection must be retired too, or it stays queued for promotion and the
          // network adapter later writes to its destroyed extension (DX-1279).
          if (this._remotePeerId != null) {
            this._params.onRemoteDisconnected();
          }
        },
      },
    ]);
  }

  private _disconnectIfEnabled(): void {
    if (this._isEnabled) {
      this._params.onRemoteDisconnected();
    }
  }

  get peerId(): string {
    invariant(this._remotePeerId != null, 'Remote peer has not connected yet.');
    return this._remotePeerId;
  }

  get isEnabled() {
    return this._isEnabled;
  }

  get isClosed(): boolean {
    return this.#closed;
  }

  async shouldAdvertise(params: ShouldAdvertiseProps): Promise<boolean> {
    return this._params.shouldAdvertise(params);
  }

  shouldSyncCollection(params: ShouldSyncCollectionProps): boolean {
    return this._params.shouldSyncCollection(params);
  }

  /**
   * Start exchanging messages with the remote peer.
   * Call after the remote peer has connected.
   */
  enable(): void {
    invariant(this._remotePeerId != null, 'Remote peer has not connected yet.');
    this._isEnabled = true;
  }

  /**
   * Stop exchanging messages with the remote peer.
   */
  disable(): void {
    this._isEnabled = false;
  }
}

const logSendSync = (message: AutomergeProtocolMessage) => {
  log('sendSyncMessage', () => {
    let decodedSyncMessage: ReturnType<typeof A.decodeSyncMessage> | undefined;
    if (message.type === 'sync' && message.data) {
      try {
        decodedSyncMessage = A.decodeSyncMessage(message.data);
      } catch {
        // Ignore malformed sync message data for logging purposes.
      }
    }
    return {
      sync: decodedSyncMessage && {
        headsLength: decodedSyncMessage.heads.length,
        requesting: decodedSyncMessage.need.length > 0,
        sendingChanges: decodedSyncMessage.changes.length > 0,
      },
      type: message.type,
      from: message.senderId,
      to: message.targetId,
    };
  });
};
