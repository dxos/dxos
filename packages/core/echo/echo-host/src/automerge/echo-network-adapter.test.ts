//
// Copyright 2024 DXOS.org
//

import { type PeerId, cbor } from '@automerge/automerge-repo';
import { create } from '@bufbuild/protobuf';
import { describe, expect, onTestFinished, test } from 'vitest';

import { Trigger, sleep, waitForCondition } from '@dxos/async';
import { Context } from '@dxos/context';
import { invariant } from '@dxos/invariant';
import { PublicKey } from '@dxos/keys';
import { MESSAGE_TYPE_SUBDUCTION_CONNECTION, type SubductionConnectionMessage } from '@dxos/protocols';
import { type SyncMessage } from '@dxos/protocols/buf/dxos/mesh/teleport/automerge_pb';
import { PeerInfoSchema, SyncMessageSchema } from '@dxos/protocols/buf/dxos/mesh/teleport/automerge_pb';
import { AutomergeReplicator, type AutomergeReplicatorCallbacks } from '@dxos/teleport-extension-automerge-replicator';

import { EchoNetworkAdapter, type EchoNetworkAdapterProps, type SubductionFrame } from './echo-network-adapter.ts';
import { type ReplicatorConnectionMessage } from './echo-replicator.ts';
import { PeerNotFoundError } from './errors.ts';
import { MeshEchoReplicator } from './mesh-echo-replicator.ts';

const PEER_ID = 'peerA' as PeerId;
const ANOTHER_PEER_ID = 'peerB' as PeerId;
const THIRD_PEER_ID = 'peerC' as PeerId;
const PAYLOAD = new Uint8Array([42]);

describe('EchoNetworkAdapter', () => {
  test('peerCandidate is emitted when replication starts', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    const candidate = new Trigger<PeerId>();
    adapter.peerCandidate.on((peerId) => {
      candidate.wake(peerId);
    });
    await controller.connectPeer(ANOTHER_PEER_ID);
    expect(await candidate.wait()).toEqual(ANOTHER_PEER_ID);
    expect(adapter.connectedPeers).toEqual([ANOTHER_PEER_ID]);
  });

  test('a Subduction frame from the connected peer is emitted', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    const frames: SubductionFrame[] = [];
    adapter.subductionFrame.on((frame) => {
      frames.push(frame);
    });
    const deliver = await controller.connectPeer(ANOTHER_PEER_ID);

    await deliver(subductionMessage(ANOTHER_PEER_ID, PEER_ID, PAYLOAD));
    await waitForCondition({ condition: () => frames.length === 1 });
    expect(frames).toEqual([{ peerId: ANOTHER_PEER_ID, data: PAYLOAD }]);
  });

  // The connection is the sender, so a frame cannot be injected into another peer's transport.
  test('a Subduction frame claiming another sender, or carrying no bytes, is dropped', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    const frames: SubductionFrame[] = [];
    adapter.subductionFrame.on((frame) => {
      frames.push(frame);
    });
    const deliver = await controller.connectPeer(ANOTHER_PEER_ID);

    await deliver(subductionMessage(THIRD_PEER_ID, PEER_ID, PAYLOAD));
    await deliver(subductionMessage(ANOTHER_PEER_ID, PEER_ID, new Uint8Array()));
    // Messages are read in order, so once this one is out the two before it have been handled.
    await deliver(subductionMessage(ANOTHER_PEER_ID, PEER_ID, PAYLOAD));
    await waitForCondition({ condition: () => frames.length > 0 });
    expect(frames).toEqual([{ peerId: ANOTHER_PEER_ID, data: PAYLOAD }]);
  });

  test('collection messages reach their callbacks with the sender', async () => {
    const queried: [string, PeerId][] = [];
    const received: [string, PeerId, unknown][] = [];
    const controller = createReplicatorController();
    await createConnectedAdapter(controller.replicator, {
      onCollectionStateQueried: (collectionId, peerId) => queried.push([collectionId, peerId]),
      onCollectionStateReceived: (collectionId, peerId, state) => received.push([collectionId, peerId, state]),
    });
    const deliver = await controller.connectPeer(ANOTHER_PEER_ID);

    await deliver({ type: 'collection-query', senderId: ANOTHER_PEER_ID, targetId: PEER_ID, collectionId: 'space:1' });
    await deliver({
      type: 'collection-state',
      senderId: ANOTHER_PEER_ID,
      targetId: PEER_ID,
      collectionId: 'space:1',
      state: { documents: { doc1: ['head1'] } },
    });
    await waitForCondition({ condition: () => received.length === 1 });
    expect(queried).toEqual([['space:1', ANOTHER_PEER_ID]]);
    expect(received).toEqual([['space:1', ANOTHER_PEER_ID, { documents: { doc1: ['head1'] } }]]);
  });

  test('outbound messages carry this peer as sender and reach the target', async () => {
    const sent: ReplicatorConnectionMessage[] = [];
    const controller = createReplicatorController(async (message) => {
      sent.push(cbor.decode(message.payload));
    });
    const adapter = await createConnectedAdapter(controller.replicator);
    await controller.connectPeer(ANOTHER_PEER_ID);

    adapter.sendSubductionFrame(ANOTHER_PEER_ID, PAYLOAD);
    adapter.queryCollectionState('space:1', ANOTHER_PEER_ID);
    adapter.sendCollectionState('space:1', ANOTHER_PEER_ID, { documents: {} });
    await waitForCondition({ condition: () => sent.length === 3 });
    expect(sent).toEqual([
      subductionMessage(PEER_ID, ANOTHER_PEER_ID, PAYLOAD),
      { type: 'collection-query', senderId: PEER_ID, targetId: ANOTHER_PEER_ID, collectionId: 'space:1' },
      {
        type: 'collection-state',
        senderId: PEER_ID,
        targetId: ANOTHER_PEER_ID,
        collectionId: 'space:1',
        state: { documents: {} },
      },
    ]);
  });

  test('sending to a peer with no connection is a PeerNotFoundError', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    expect(() => adapter.sendSubductionFrame(ANOTHER_PEER_ID, PAYLOAD)).toThrow(PeerNotFoundError);
  });

  test('peerDisconnected is emitted when the replicator closes the connection', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    const { callbacks } = await controller.connectPeerWithCallbacks(ANOTHER_PEER_ID);
    const disconnected = new Trigger<PeerId>();
    adapter.peerDisconnected.on((peerId) => {
      disconnected.wake(peerId);
    });
    invariant(callbacks.onClose);
    await callbacks.onClose();
    expect(await disconnected.wait()).toEqual(ANOTHER_PEER_ID);
    expect(adapter.connectedPeers).toEqual([]);
  });

  test('the peer disconnects when a send fails', async () => {
    let errors = 0;
    const controller = createReplicatorController(async () => {
      throw new Error('Testing', { cause: { errors: ++errors } });
    });
    const adapter = await createConnectedAdapter(controller.replicator);
    await controller.connectPeer(ANOTHER_PEER_ID);
    const disconnected = new Trigger<PeerId>();
    adapter.peerDisconnected.on((peerId) => {
      disconnected.wake(peerId);
    });
    adapter.sendSubductionFrame(ANOTHER_PEER_ID, PAYLOAD);
    expect(await disconnected.wait()).toEqual(ANOTHER_PEER_ID);
    expect(errors).toEqual(1);
  });

  test('the peer disconnects when its replicator is removed', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    await controller.connectPeer(ANOTHER_PEER_ID);
    const disconnected = new Trigger<PeerId>();
    adapter.peerDisconnected.on((peerId) => {
      disconnected.wake(peerId);
    });
    await adapter.removeReplicator(controller.replicator);
    expect(await disconnected.wait()).toEqual(ANOTHER_PEER_ID);
  });

  test('a transport reset re-announces the peer without closing the connection', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    await controller.connectPeer(ANOTHER_PEER_ID);
    const entry = adapter['_connections'].get(ANOTHER_PEER_ID);
    invariant(entry);

    // The mark is how the collection synchronizer tells a rebound transport from a real rejoin.
    const events: string[] = [];
    let markedThroughout = true;
    adapter.peerDisconnected.on((peerId) => {
      events.push('peer-disconnected');
      markedThroughout &&= adapter.isTransportResetting(peerId);
    });
    adapter.peerCandidate.on((peerId) => {
      events.push('peer-candidate');
      markedThroughout &&= adapter.isTransportResetting(peerId);
    });

    expect(adapter['_onConnectionTransportReset'](entry.connection)).toBe(true);
    expect(events).toEqual(['peer-disconnected', 'peer-candidate']);
    expect(markedThroughout).toBe(true);

    // The connection itself is untouched: same entry, still open, and no longer marked.
    expect(adapter['_connections'].get(ANOTHER_PEER_ID)).toBe(entry);
    expect(entry.isOpen).toBe(true);
    expect(adapter.isTransportResetting(ANOTHER_PEER_ID)).toBe(false);
  });

  test('a transport reset reports failure for a peer with no open connection', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator);
    await controller.connectPeer(ANOTHER_PEER_ID);
    const entry = adapter['_connections'].get(ANOTHER_PEER_ID);
    invariant(entry);

    await adapter.removeReplicator(controller.replicator);

    // The caller falls back to a full restart rather than silently losing the recovery.
    expect(adapter['_onConnectionTransportReset'](entry.connection)).toBe(false);
  });

  test('sends are issued in order, without waiting for earlier ones to complete', async () => {
    const totalMessages = 5;
    const issued: number[] = [];
    let sentTotal = 0;
    let issuedWhenFirstCompleted = 0;
    const controller = createReplicatorController(async ({ payload }) => {
      const [index] = cbor.decode<{ data: Uint8Array }>(payload).data;
      issued.push(index);
      // Earlier frames complete last, so issuing in order cannot depend on completions.
      await sleep(5 * (totalMessages - index));
      if (index === 0) {
        issuedWhenFirstCompleted = issued.length;
      }
      sentTotal++;
    });
    const adapter = await createConnectedAdapter(controller.replicator);
    await controller.connectPeer(ANOTHER_PEER_ID);
    for (let index = 0; index < totalMessages; index++) {
      adapter.sendSubductionFrame(ANOTHER_PEER_ID, new Uint8Array([index]));
    }
    await waitForCondition({ condition: () => sentTotal === totalMessages });
    expect(issued).toEqual([0, 1, 2, 3, 4]);
    expect(issuedWhenFirstCompleted).toBe(totalMessages);
  });

  test('an auth scope change goes to the handler without re-announcing the peer', async () => {
    const controller = createReplicatorController();
    const changed: PeerId[] = [];
    const adapter = await createConnectedAdapter(controller.replicator, {
      onConnectionAuthScopeChanged: (peerId) => changed.push(peerId),
    });
    await controller.connectPeer(ANOTHER_PEER_ID);
    const events: string[] = [];
    adapter.peerDisconnected.on(() => {
      events.push('disconnected');
    });
    adapter.peerCandidate.on(() => {
      events.push('candidate');
    });

    // A second session with the same peer is how the mesh replicator reports a changed scope.
    await controller.connectPeer(ANOTHER_PEER_ID);
    adapter.onConnectionAuthScopeChanged(ANOTHER_PEER_ID);
    adapter.onConnectionAuthScopeChanged(THIRD_PEER_ID);
    expect(changed).toEqual([ANOTHER_PEER_ID, ANOTHER_PEER_ID]);
    expect(events).toEqual([]);
  });

  test('shouldAdvertise refuses a peer with no connection and asks the connection otherwise', async () => {
    const controller = createReplicatorController();
    const adapter = await createConnectedAdapter(controller.replicator, {
      isDocumentInRemoteCollection: async ({ peerId }) => peerId === ANOTHER_PEER_ID,
    });
    expect(await adapter.shouldAdvertise(ANOTHER_PEER_ID, { documentId: 'doc1' })).toBe(false);
    await controller.connectPeer(ANOTHER_PEER_ID);
    expect(await adapter.shouldAdvertise(ANOTHER_PEER_ID, { documentId: 'doc1' })).toBe(true);
  });

  test('a connection that closed while disabled is not promoted to the peer (DX-1279)', async () => {
    const replicator = new MeshEchoReplicator();
    const adapter = await createConnectedAdapter(replicator);

    // Two teleport sessions with the same peer: the first is enabled, the second queues behind it.
    const primaryExtension = await connectRealExtension(replicator, ANOTHER_PEER_ID);
    const secondaryExtension = await connectRealExtension(replicator, ANOTHER_PEER_ID);

    const events: string[] = [];
    adapter.peerDisconnected.on(() => {
      events.push('peer-disconnected');
    });
    adapter.peerCandidate.on(() => {
      events.push('peer-candidate');
    });

    // The queued session dies first, then the enabled one: the moment a queued session is promoted.
    await secondaryExtension.onClose();
    await primaryExtension.onClose();

    // The peer is gone, so the send is a typed outcome its callers already handle rather than a
    // write into a destroyed replicator extension.
    expect(() => adapter.sendSubductionFrame(ANOTHER_PEER_ID, PAYLOAD)).toThrow(PeerNotFoundError);
    expect(events).toEqual(['peer-disconnected']);
  });

  const createConnectedAdapter = async (
    replicator: MeshEchoReplicator,
    props: Partial<EchoNetworkAdapterProps> = {},
  ): Promise<EchoNetworkAdapter> => {
    const adapter = new EchoNetworkAdapter({
      getContainingSpaceForDocument: async () => null,
      getContainingSpaceIdForDocument: async () => null,
      isDocumentInRemoteCollection: async () => true,
      onCollectionStateQueried: () => {},
      onCollectionStateReceived: () => {},
      onConnectionAuthScopeChanged: () => {},
      ...props,
    });
    await adapter.open(PEER_ID);
    onTestFinished(async () => {
      await adapter.close();
    });
    await adapter.addReplicator(Context.default(), replicator);
    return adapter;
  };

  const createReplicatorController = (sendSyncMessage: (message: SyncMessage) => Promise<void> = async () => {}) => {
    const replicator = new MeshEchoReplicator();
    const connectPeerWithCallbacks = async (peerId: string) => {
      let callbacks: AutomergeReplicatorCallbacks | undefined;
      replicator.createExtension((params) => {
        callbacks = params[1];
        return { sendSyncMessage } as AutomergeReplicator;
      });
      invariant(callbacks?.onStartReplication);
      await callbacks.onStartReplication(create(PeerInfoSchema, { id: peerId }), PublicKey.random());
      return { callbacks };
    };
    return {
      replicator,
      connectPeerWithCallbacks,
      /** Connects `peerId` and returns how to deliver a message from it. */
      connectPeer: async (peerId: string) => {
        const { callbacks } = await connectPeerWithCallbacks(peerId);
        return async (message: ReplicatorConnectionMessage) => {
          invariant(callbacks.onSyncMessage);
          await callbacks.onSyncMessage(create(SyncMessageSchema, { payload: cbor.encode(message) }));
        };
      },
    };
  };

  /** Connects a peer through a real extension, so its destruction follows the production lifecycle. */
  const connectRealExtension = async (replicator: MeshEchoReplicator, peerId: string) => {
    let extension: AutomergeReplicator | undefined;
    let callbacks: AutomergeReplicatorCallbacks | undefined;
    replicator.createExtension((params) => {
      callbacks = params[1];
      extension = new AutomergeReplicator(...params);
      return extension;
    });
    invariant(extension);
    invariant(callbacks?.onStartReplication);
    await callbacks.onStartReplication(create(PeerInfoSchema, { id: peerId }), PublicKey.random());
    return extension;
  };

  const subductionMessage = (senderId: PeerId, targetId: PeerId, data: Uint8Array): SubductionConnectionMessage => ({
    type: MESSAGE_TYPE_SUBDUCTION_CONNECTION,
    senderId,
    targetId,
    data,
  });
});
