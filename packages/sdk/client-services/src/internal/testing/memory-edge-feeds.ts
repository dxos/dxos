//
// Copyright 2026 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { Encoder, decode } from 'cbor-x';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';

import { type Context } from '@dxos/context';
import { type MessageListener } from '@dxos/edge-client';
import { FeedStore, SyncServer } from '@dxos/feed';
import { EdgeService, type FeedProtocol } from '@dxos/protocols';
import { EdgeStatus_ConnectionState, EdgeStatusSchema } from '@dxos/protocols/buf/dxos/client/services_pb';
import { type Message, MessageSchema } from '@dxos/protocols/buf/dxos/edge/messenger_pb';
import * as Platform from '@dxos/sql-sqlite/Platform';
import { bufferToArray } from '@dxos/util';

import { type FeedRelay, type FeedSyncConnection } from '../services/feed-syncer.ts';

const SUBSCRIPTION_TTL_MS = 24 * 60 * 60_000;

const encoder = new Encoder({ tagUint8Array: false, useRecords: false });

const subscriptionKey = (spaceId: string, feedNamespace: string) => `${spaceId}:${feedNamespace}`;

type Peer = {
  listeners: Set<MessageListener>;
  /** The space namespaces the peer asked to be told about. */
  subscriptions: Set<string>;
};

/**
 * In-memory stand-in for EDGE's feed replication: it stores every client's feed blocks, assigns their positions, and
 * tells the other clients to pull as soon as there are new ones.
 * Share one between clients so feed contents (thread messages, facts) reach each other without EDGE.
 */
export class MemoryEdgeFeeds implements FeedRelay {
  readonly #store = new FeedStore({ localActorId: 'memory-edge', assignPositions: true });
  readonly #runtime = ManagedRuntime.make(Platform.layerMemory.pipe(Layer.orDie));
  readonly #peers = new Set<Peer>();
  #migrated: Promise<void> | undefined;

  connect(): FeedSyncConnection {
    const peerKey = `memory-peer-${this.#peers.size + 1}`;
    const peer: Peer = { listeners: new Set(), subscriptions: new Set() };
    this.#peers.add(peer);
    const server = new SyncServer({
      peerId: 'memory-edge',
      feedStore: this.#store,
      sendMessage: (_ctx, message) => Effect.sync(() => this.#deliver(peer, message)),
    });

    return {
      identityDid: `did:halo:${peerKey}`,
      peerKey,
      status: create(EdgeStatusSchema, { state: EdgeStatus_ConnectionState.CONNECTED }),
      send: (ctx, message) => this.#receive(ctx, peer, server, message),
      onMessage: (listener) => {
        peer.listeners.add(listener);
        return () => peer.listeners.delete(listener);
      },
      // The connection is never lost.
      onReconnected: () => () => {},
    };
  }

  /** Drops the stored blocks; close the clients first. */
  async close(): Promise<void> {
    this.#peers.clear();
    await this.#runtime.dispose();
  }

  async #receive(ctx: Context, peer: Peer, server: SyncServer, { payload }: Message): Promise<void> {
    const message: FeedProtocol.ProtocolMessage = decode(payload?.value ?? new Uint8Array());
    if (message._tag === 'SubscribeRequest') {
      const { spaceId, feedNamespace, requestId, senderPeerId } = message;
      if (spaceId && feedNamespace) {
        const key = subscriptionKey(spaceId, feedNamespace);
        peer.subscriptions.add(key);
        this.#deliver(peer, {
          _tag: 'SubscribeResponse',
          requestId,
          subscriptionId: key,
          expiresAt: Date.now() + SUBSCRIPTION_TTL_MS,
          senderPeerId: 'memory-edge',
          recipientPeerId: senderPeerId,
        });
      }
      return;
    }

    this.#migrated ??= this.#runtime.runPromise(this.#store.migrate());
    await this.#migrated;
    await this.#runtime.runPromise(server.handleMessage(ctx, message));
    if (message._tag === 'AppendRequest' && message.blocks.length > 0) {
      const { spaceId, feedNamespace } = message;
      const key = subscriptionKey(spaceId, feedNamespace);
      for (const other of this.#peers) {
        if (other !== peer && other.subscriptions.has(key)) {
          this.#deliver(other, {
            _tag: 'FeedAdvanced',
            spaceId,
            feedNamespace,
            senderPeerId: 'memory-edge',
            recipientPeerId: undefined,
          });
        }
      }
    }
  }

  #deliver(peer: Peer, message: FeedProtocol.ProtocolMessage): void {
    const frame = create(MessageSchema, {
      serviceId: `${EdgeService.QUEUE_REPLICATOR}:memory-edge`,
      payload: { value: bufferToArray(encoder.encode(message)) },
    });
    for (const listener of [...peer.listeners]) {
      listener(frame);
    }
  }
}
