//
// Copyright 2026 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { Encoder, decode as cborDecode } from 'cbor-x';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import * as Scope from 'effect/Scope';
import { describe, expect, onTestFinished, test, vi } from 'vitest';

import { Event } from '@dxos/async';
import { Context } from '@dxos/context';
import * as FactFeed from '@dxos/echo-memory/FactFeed';
import { type EdgeConnection, MessageSchema, type ReconnectListener } from '@dxos/edge-client';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { FeedStore, SyncServer } from '@dxos/feed';
import { EntityId, SpaceId } from '@dxos/keys';
import { FeedProtocol } from '@dxos/protocols';
import { EdgeService } from '@dxos/protocols';
import { createBuf } from '@dxos/protocols/buf';
import { EdgeStatus_ConnectionState } from '@dxos/protocols/buf/dxos/client/services_pb';
import { EdgeStatusSchema } from '@dxos/protocols/buf/dxos/client/services_pb';
import { type Message as RouterMessage } from '@dxos/protocols/buf/dxos/edge/messenger_pb';
import { QuadStore } from '@dxos/sparql-sqlite/async';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import { bufferToArray } from '@dxos/util';

import { factFeedLog } from '../rdf/index.ts';
import { FeedSyncer } from './feed-syncer.ts';

type ProtocolMessage = FeedProtocol.ProtocolMessage;

const encoder = new Encoder({ tagUint8Array: false, useRecords: false });
/** Timers measured with `Date.now()` can read a few milliseconds short of their scheduled delay. */
const TIMER_SLACK_MS = 10;
const syncNamespace = FeedProtocol.WellKnownNamespaces.data;
const syncNamespaces = [FeedProtocol.WellKnownNamespaces.data, FeedProtocol.WellKnownNamespaces.trace];

const createRuntime = () => {
  const baseLayer = layerMemory;
  const transactionLayer = baseLayer;
  return ManagedRuntime.make(Layer.merge(baseLayer, transactionLayer).pipe(Layer.orDie));
};

const createFeedStore = (localActorId: string, assignPositions: boolean) =>
  new FeedStore({ localActorId, assignPositions });

type SubscribeRequest = Extract<ProtocolMessage, { _tag: 'SubscribeRequest' }>;

/** Time to live in milliseconds the server grants a subscribe, or undefined to leave it unanswered. */
type AnswerSubscribe = (message: SubscribeRequest) => number | undefined;

const SUBSCRIPTION_TTL_MS = 60 * 60_000;

const createEdgeConnection = ({
  syncServer,
  serverRuntime,
  messageListeners,
  sentMessages,
  interceptRequest,
  answerSubscribe,
}: {
  syncServer: SyncServer;
  serverRuntime: ReturnType<typeof createRuntime>;
  messageListeners: Set<(message: RouterMessage) => void>;
  sentMessages: ProtocolMessage[];
  /** Answers a request in place of the server when it returns a message. */
  interceptRequest?: (message: ProtocolMessage) => ProtocolMessage | undefined;
  answerSubscribe?: AnswerSubscribe;
}): EdgeConnection & { reconnect: () => void; disconnect: () => void } => {
  const reconnectListeners = new Set<ReconnectListener>();
  let state = EdgeStatus_ConnectionState.CONNECTED;
  const deliver = (message: ProtocolMessage) => {
    const routerMessage = createBuf(MessageSchema, {
      source: { identityKey: 'server-identity', peerKey: 'server-peer' },
      serviceId: `${EdgeService.QUEUE_REPLICATOR}:test`,
      payload: { value: bufferToArray(encoder.encode(message)) },
    });
    for (const listener of messageListeners) {
      listener(routerMessage);
    }
  };

  return {
    statusChanged: new Event<any>(),
    info: {},
    identityDid: 'did:halo:client-identity',
    peerKey: 'client-peer',
    isOpen: true,
    get status() {
      return create(EdgeStatusSchema, {
        state,
        rtt: 0,
        uptime: 0,
        rateBytesUp: 0,
        rateBytesDown: 0,
        messagesSent: 0,
        messagesReceived: 0,
      });
    },
    setIdentity: () => {},
    // Reports CONNECTED above, so the syncer's initial round runs without waiting for a dial.
    startNetworking: () => {},
    open: async () => {},
    close: async () => {},
    send: async (ctx, routerMessage: RouterMessage) => {
      const decoded = cborDecode(routerMessage.payload!.value) as ProtocolMessage;
      sentMessages.push(decoded);
      // `SyncServer` knows only the request/response RPCs; a subscribe would fall through it.
      if (decoded._tag === 'SubscribeRequest') {
        const ttl = answerSubscribe?.(decoded);
        if (ttl !== undefined) {
          deliver({
            _tag: 'SubscribeResponse',
            requestId: decoded.requestId,
            subscriptionId: 'client-peer',
            expiresAt: Date.now() + ttl,
            senderPeerId: `space:${decoded.spaceId}:namespace:${decoded.feedNamespace}`,
            recipientPeerId: decoded.senderPeerId,
          });
        }
        return;
      }
      const intercepted = interceptRequest?.(decoded);
      if (intercepted) {
        deliver(intercepted);
        return;
      }
      await syncServer.handleMessage(ctx, decoded).pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));
    },
    onMessage: (listener: (message: RouterMessage) => void) => {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onReconnected: (listener: ReconnectListener, opts?: { emitCurrentState?: boolean }) => {
      reconnectListeners.add(listener);
      if (opts?.emitCurrentState ?? true) {
        queueMicrotask(() => listener());
      }
      return () => reconnectListeners.delete(listener);
    },
    /** Fires the reconnect listeners as a new socket would. */
    reconnect: () => {
      state = EdgeStatus_ConnectionState.CONNECTED;
      for (const listener of reconnectListeners) {
        void listener();
      }
    },
    disconnect: () => {
      state = EdgeStatus_ConnectionState.NOT_CONNECTED;
    },
  };
};

const createFeedSyncHarness = async ({
  spaceId,
  spaceIds = [spaceId],
  pollingInterval,
  syncNamespaces: namespaces = [syncNamespace],
  reconcilePollingInterval,
  interceptRequest,
  beforeResponse,
  answerSubscribe,
}: {
  spaceId: SpaceId;
  /** Every space the syncer tracks; defaults to `spaceId` alone. */
  spaceIds?: SpaceId[];
  pollingInterval?: number;
  syncNamespaces?: string[];
  reconcilePollingInterval?: number;
  interceptRequest?: (message: ProtocolMessage) => ProtocolMessage | undefined;
  /** Runs once the server has produced a response and before the client receives it. */
  beforeResponse?: (message: ProtocolMessage) => Promise<void> | void;
  answerSubscribe?: AnswerSubscribe;
}) => {
  const trackedSpaceIds = new Set(spaceIds);
  const spaceAdded = new Event<SpaceId>();
  const serverRuntime = createRuntime();
  const clientRuntime = createRuntime();
  const serverFeedStore = createFeedStore('server', true);
  const clientFeedStore = createFeedStore('client', false);

  await serverFeedStore.migrate().pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));
  await clientFeedStore.migrate().pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

  const messageListeners = new Set<(message: RouterMessage) => void>();
  const sentMessages: ProtocolMessage[] = [];
  const serverMessages: ProtocolMessage[] = [];
  const syncServer = new SyncServer({
    peerId: 'server',
    feedStore: serverFeedStore,
    sendMessage: (_ctx, message) =>
      Effect.promise(async () => {
        serverMessages.push(message);
        await beforeResponse?.(message);
        const routerMessage = createBuf(MessageSchema, {
          source: {
            identityKey: 'server-identity',
            peerKey: 'server-peer',
          },
          serviceId: `${EdgeService.QUEUE_REPLICATOR}:test`,
          payload: { value: bufferToArray(encoder.encode(message)) },
        });

        for (const listener of messageListeners) {
          listener(routerMessage);
        }
      }),
  });

  const edgeClient = createEdgeConnection({
    syncServer,
    serverRuntime,
    messageListeners,
    sentMessages,
    interceptRequest,
    answerSubscribe,
  });

  /** Deliver a server-initiated frame the client did not ask for. */
  const pushToClient = (message: ProtocolMessage) => {
    const routerMessage = createBuf(MessageSchema, {
      source: { identityKey: 'server-identity', peerKey: 'server-peer' },
      serviceId: `${EdgeService.QUEUE_REPLICATOR}:test`,
      payload: { value: bufferToArray(encoder.encode(message)) },
    });
    for (const listener of messageListeners) {
      listener(routerMessage);
    }
  };

  const syncer = new FeedSyncer({
    runtime: clientRuntime.contextEffect,
    feedStore: clientFeedStore,
    edgeClient: edgeClient as any,
    peerId: 'client',
    getSpaceIds: () => [...trackedSpaceIds],
    spaceAdded,
    syncNamespaces: namespaces,
    pollingInterval,
    reconcilePollingInterval,
  });

  const close = async () => {
    await syncer.close();
    await clientRuntime.dispose();
    await serverRuntime.dispose();
  };

  onTestFinished(close);

  return {
    serverRuntime,
    clientRuntime,
    serverFeedStore,
    clientFeedStore,
    syncer,
    close,
    sentMessages,
    pushToClient,
    reconnect: edgeClient.reconnect,
    disconnect: edgeClient.disconnect,
    addSpace: (added: SpaceId) => {
      trackedSpaceIds.add(added);
      spaceAdded.emit(added);
    },
    removeSpace: (removed: SpaceId) => {
      trackedSpaceIds.delete(removed);
    },
    /** The pulls of a space that brought nothing: the client is then done with it, and a hint queues it again. */
    emptyPullsOf: (pulled: SpaceId) =>
      sentMessages.filter(
        (request) =>
          request._tag === 'QueryRequest' &&
          request.spaceId === pulled &&
          serverMessages.some(
            (response) =>
              response._tag === 'QueryResponse' &&
              response.requestId === request.requestId &&
              response.blocks.length === 0,
          ),
      ),
    subscribesOf: (subscribed: SpaceId) =>
      sentMessages.filter(
        (message): message is SubscribeRequest => message._tag === 'SubscribeRequest' && message.spaceId === subscribed,
      ),
    pullsOf: (pulled: SpaceId) =>
      sentMessages.filter((message) => message._tag === 'QueryRequest' && message.spaceId === pulled),
    /** Waits for the pull that finds nothing more: one that brings blocks is always followed by another. */
    waitForEmptyPull: () =>
      vi.waitFor(() =>
        expect(serverMessages.some((message) => message._tag === 'QueryResponse' && message.blocks.length === 0)).toBe(
          true,
        ),
      ),
  };
};

describe('FeedSyncer', () => {
  test('syncs mixed pull and push traffic', async () => {
    const spaceId = SpaceId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer } = await createFeedSyncHarness({
      spaceId,
    });
    const serverFeedId = EntityId.random();
    const clientFeedId = EntityId.random();

    await serverFeedStore
      .appendLocal([
        {
          spaceId,
          feedId: serverFeedId,
          feedNamespace: syncNamespace,
          data: new Uint8Array([1, 2, 3]),
        },
      ])
      .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    await syncer.open(new Context());

    await vi.waitFor(async () => {
      const { blocks } = await clientFeedStore
        .query({
          spaceId,
          feedNamespace: syncNamespace,
          position: -1,
          query: { feedIds: [serverFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

      expect(blocks).toHaveLength(1);
      expect(blocks[0].data).toEqual(new Uint8Array([1, 2, 3]));
      expect(blocks[0].position).toBeDefined();
    });

    await clientFeedStore
      .appendLocal([
        {
          spaceId,
          feedId: clientFeedId,
          feedNamespace: syncNamespace,
          data: new Uint8Array([9, 8, 7]),
        },
      ])
      .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

    await vi.waitFor(async () => {
      const { blocks } = await serverFeedStore
        .query({
          spaceId,
          feedNamespace: syncNamespace,
          position: -1,
          query: { feedIds: [clientFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

      expect(blocks).toHaveLength(1);
      expect(blocks[0].data).toEqual(new Uint8Array([9, 8, 7]));
      expect(blocks[0].position).toBeDefined();
    });
  });

  test('pushes unpositioned backlog on open without new local writes', async () => {
    const spaceId = SpaceId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer } = await createFeedSyncHarness({
      spaceId,
    });
    const clientFeedId = EntityId.random();

    await clientFeedStore
      .appendLocal([
        {
          spaceId,
          feedId: clientFeedId,
          feedNamespace: syncNamespace,
          data: new Uint8Array([9, 8, 7]),
        },
      ])
      .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

    await syncer.open(new Context());

    await vi.waitFor(async () => {
      const { blocks } = await serverFeedStore
        .query({
          spaceId,
          feedNamespace: syncNamespace,
          position: -1,
          query: { feedIds: [clientFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

      expect(blocks).toHaveLength(1);
      expect(blocks[0].data).toEqual(new Uint8Array([9, 8, 7]));
      expect(blocks[0].position).toBeDefined();
    });
  });

  test('requestPoll triggers best-effort pull for a space', async () => {
    const spaceId = SpaceId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer, waitForEmptyPull } =
      await createFeedSyncHarness({ spaceId, pollingInterval: 60_000 });
    const serverFeedId = EntityId.random();

    await serverFeedStore
      .appendLocal([
        {
          spaceId,
          feedId: serverFeedId,
          feedNamespace: syncNamespace,
          data: new Uint8Array([1, 2, 3]),
        },
      ])
      .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    await syncer.open(new Context());

    await vi.waitFor(async () => {
      const { blocks } = await clientFeedStore
        .query({
          spaceId,
          feedNamespace: syncNamespace,
          position: -1,
          query: { feedIds: [serverFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

      expect(blocks).toHaveLength(1);
      expect(blocks[0].data).toEqual(new Uint8Array([1, 2, 3]));
    });
    // The initial round is over only then, so the next append cannot ride it.
    await waitForEmptyPull();

    await serverFeedStore
      .appendLocal([
        {
          spaceId,
          feedId: serverFeedId,
          feedNamespace: syncNamespace,
          data: new Uint8Array([4, 5, 6]),
        },
      ])
      .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    // With a 60s pollingInterval, the client's next automatic poll is scheduled far in the
    // future, so it deterministically has not pulled the second block yet.
    {
      const { blocks } = await clientFeedStore
        .query({
          spaceId,
          feedNamespace: syncNamespace,
          position: -1,
          query: { feedIds: [serverFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));
      expect(blocks).toHaveLength(1);
    }

    syncer.schedulePoll();

    await vi.waitFor(async () => {
      const { blocks } = await clientFeedStore
        .query({
          spaceId,
          feedNamespace: syncNamespace,
          position: -1,
          query: { feedIds: [serverFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

      expect(blocks).toHaveLength(2);
      expect(blocks[1].data).toEqual(new Uint8Array([4, 5, 6]));
    });
  });

  test('syncs all configured namespaces', async () => {
    const spaceId = SpaceId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer } = await createFeedSyncHarness({
      spaceId,
      syncNamespaces,
    });
    const serverDataFeedId = EntityId.random();
    const serverTraceFeedId = EntityId.random();

    await serverFeedStore
      .appendLocal([
        {
          spaceId,
          feedId: serverDataFeedId,
          feedNamespace: FeedProtocol.WellKnownNamespaces.data,
          data: new Uint8Array([1, 2, 3]),
        },
        {
          spaceId,
          feedId: serverTraceFeedId,
          feedNamespace: FeedProtocol.WellKnownNamespaces.trace,
          data: new Uint8Array([7, 8, 9]),
        },
      ])
      .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    await syncer.open(new Context());

    await vi.waitFor(async () => {
      const dataResult = await clientFeedStore
        .query({
          spaceId,
          feedNamespace: FeedProtocol.WellKnownNamespaces.data,
          position: -1,
          query: { feedIds: [serverDataFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));
      const traceResult = await clientFeedStore
        .query({
          spaceId,
          feedNamespace: FeedProtocol.WellKnownNamespaces.trace,
          position: -1,
          query: { feedIds: [serverTraceFeedId] },
        })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

      expect(dataResult.blocks).toHaveLength(1);
      expect(traceResult.blocks).toHaveLength(1);
      expect(dataResult.blocks[0].data).toEqual(new Uint8Array([1, 2, 3]));
      expect(traceResult.blocks[0].data).toEqual(new Uint8Array([7, 8, 9]));
    });
  });

  test('replicates a fact feed, and a store over it applies what arrives', async () => {
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer } = await createFeedSyncHarness({
      spaceId,
      syncNamespaces: [...syncNamespaces, FeedProtocol.WellKnownNamespaces.facts],
    });

    // A store on this device, over its own fact feed, before anything has replicated.
    const scope = Scope.makeUnsafe();
    onTestFinished(() => clientRuntime.runPromise(Scope.close(scope, Exit.void)));
    const store = await clientRuntime.runPromise(
      Effect.gen(function* () {
        const log = yield* factFeedLog({ feeds: clientFeedStore, spaceId, feedId });
        return yield* QuadStore.make({ prefix: 'rdf_test_', log });
      }).pipe(Scope.provide(scope)),
    );

    // Another device's write, as it reaches the server.
    const name = { termType: 'NamedNode', value: 'https://example.com/name' } as const;
    await serverFeedStore
      .appendLocal([
        {
          spaceId,
          feedId,
          feedNamespace: FactFeed.NAMESPACE,
          data: FactFeed.encodeBlock({
            id: 'b1',
            writes: [
              {
                _tag: 'insert',
                quads: [
                  {
                    s: { termType: 'NamedNode', value: 'https://example.com/dima' },
                    p: name,
                    o: { termType: 'Literal', value: 'Dima' },
                  },
                ],
              },
            ],
          }),
        },
      ])
      .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    await syncer.open(new Context());

    await vi.waitFor(async () => {
      const rows = await clientRuntime.runPromise(store.query('SELECT ?n WHERE { ?s <https://example.com/name> ?n }'));
      expect(rows.map(({ n }) => n?.value)).toEqual(['Dima']);
    });
  });

  test('announces a namespace-wide subscription for every synced namespace on open', async () => {
    const spaceId = SpaceId.random();
    const { syncer, sentMessages } = await createFeedSyncHarness({
      spaceId,
      pollingInterval: 60_000,
      syncNamespaces,
    });

    await syncer.open(new Context());

    await vi.waitFor(() => {
      const subscribes = sentMessages.filter((message) => message._tag === 'SubscribeRequest');
      expect(subscribes.map((message) => message.feedNamespace).sort()).toEqual([...syncNamespaces].sort());
      // Empty, because the client cannot enumerate a namespace's feed ids before it has pulled them.
      expect(subscribes.every((message) => message.feedIds.length === 0)).toBe(true);
      expect(subscribes.every((message) => message.spaceId === spaceId)).toBe(true);
    });
  });

  test('a server hint pulls the named space without waiting for the poll interval', async () => {
    const spaceId = SpaceId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer, pushToClient, waitForEmptyPull } =
      await createFeedSyncHarness({ spaceId, pollingInterval: 60_000 });
    const serverFeedId = EntityId.random();

    const queryClient = () =>
      clientFeedStore
        .query({ spaceId, feedNamespace: syncNamespace, position: -1, query: { feedIds: [serverFeedId] } })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

    const appendToServer = (data: Uint8Array) =>
      serverFeedStore
        .appendLocal([{ spaceId, feedId: serverFeedId, feedNamespace: syncNamespace, data }])
        .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    await appendToServer(new Uint8Array([1, 2, 3]));
    await syncer.open(new Context());

    await vi.waitFor(async () => {
      expect((await queryClient()).blocks).toHaveLength(1);
    });
    // The initial round is over only then, so the next append cannot ride it.
    await waitForEmptyPull();

    await appendToServer(new Uint8Array([7, 8, 9]));
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect((await queryClient()).blocks).toHaveLength(1);

    pushToClient({
      _tag: 'FeedAdvanced',
      spaceId,
      feedNamespace: syncNamespace,
      position: 2,
      senderPeerId: 'server',
      recipientPeerId: 'client',
    });

    await vi.waitFor(async () => {
      const { blocks } = await queryClient();
      expect(blocks).toHaveLength(2);
      expect(blocks[1].data).toEqual(new Uint8Array([7, 8, 9]));
    });
  });

  test('a server hint pulls only the named space, not every space the client syncs', async () => {
    const hintedSpaceId = SpaceId.random();
    const quietSpaceId = SpaceId.random();
    const { syncer, pushToClient, pullsOf, emptyPullsOf } = await createFeedSyncHarness({
      spaceId: hintedSpaceId,
      spaceIds: [hintedSpaceId, quietSpaceId],
      pollingInterval: 60_000,
    });

    await syncer.open(new Context());
    await vi.waitFor(() => {
      expect(emptyPullsOf(hintedSpaceId)).toHaveLength(1);
      expect(emptyPullsOf(quietSpaceId)).toHaveLength(1);
    });

    for (let hint = 0; hint < 3; hint++) {
      pushToClient({
        _tag: 'FeedAdvanced',
        spaceId: hintedSpaceId,
        feedNamespace: syncNamespace,
        position: hint,
        senderPeerId: 'server',
        recipientPeerId: 'client',
      });
      await vi.waitFor(() => expect(emptyPullsOf(hintedSpaceId)).toHaveLength(hint + 2));
    }

    expect(pullsOf(hintedSpaceId)).toHaveLength(4);
    expect(pullsOf(quietSpaceId)).toHaveLength(1);
  });

  test('every space is polled again once the interval elapses, without a hint', async () => {
    const spaceId = SpaceId.random();
    const otherSpaceId = SpaceId.random();
    const feedId = EntityId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer, sentMessages } =
      await createFeedSyncHarness({ spaceId, spaceIds: [spaceId, otherSpaceId], pollingInterval: 200 });

    await syncer.open(new Context());
    await vi.waitFor(() =>
      expect(sentMessages.some((message) => message._tag === 'QueryRequest' && message.spaceId === otherSpaceId)).toBe(
        true,
      ),
    );

    await serverFeedStore
      .appendLocal([{ spaceId: otherSpaceId, feedId, feedNamespace: syncNamespace, data: new Uint8Array([1]) }])
      .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    await vi.waitFor(
      async () => {
        const { blocks } = await clientFeedStore
          .query({ spaceId: otherSpaceId, feedNamespace: syncNamespace, position: -1, query: { feedIds: [feedId] } })
          .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));
        expect(blocks).toHaveLength(1);
      },
      { timeout: 5_000 },
    );
  });

  test('a hint for a space this client does not sync is ignored', async () => {
    const spaceId = SpaceId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer, pushToClient, waitForEmptyPull } =
      await createFeedSyncHarness({ spaceId, pollingInterval: 60_000 });
    const serverFeedId = EntityId.random();

    const queryClient = () =>
      clientFeedStore
        .query({ spaceId, feedNamespace: syncNamespace, position: -1, query: { feedIds: [serverFeedId] } })
        .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));

    const appendToServer = (data: Uint8Array) =>
      serverFeedStore
        .appendLocal([{ spaceId, feedId: serverFeedId, feedNamespace: syncNamespace, data }])
        .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    await appendToServer(new Uint8Array([1]));
    await syncer.open(new Context());

    await vi.waitFor(async () => {
      expect((await queryClient()).blocks).toHaveLength(1);
    });
    // The initial round is over only then, so the next append cannot ride it.
    await waitForEmptyPull();

    await appendToServer(new Uint8Array([2]));

    // Well-formed but untracked: the id is server-supplied, so validity alone must not drive a pull.
    pushToClient({
      _tag: 'FeedAdvanced',
      spaceId: SpaceId.random(),
      feedNamespace: syncNamespace,
      position: 2,
      senderPeerId: 'server',
      recipientPeerId: 'client',
    });

    await new Promise((resolve) => setTimeout(resolve, 250));
    expect((await queryClient()).blocks).toHaveLength(1);
  });

  // A space that is not done is polled again at once, which is right for paging and a tight loop
  // against the server for a pull that fails the same way every time.
  test('backs off between polls while a pull keeps failing', async () => {
    const spaceId = SpaceId.random();
    const failedAt: number[] = [];
    const { syncer } = await createFeedSyncHarness({
      spaceId,
      pollingInterval: 60_000,
      syncNamespaces,
      interceptRequest: (message) => {
        if (message._tag !== 'QueryRequest' || message.feedNamespace !== FeedProtocol.WellKnownNamespaces.trace) {
          return undefined;
        }
        failedAt.push(Date.now());
        return {
          _tag: 'Error',
          requestId: message.requestId,
          message: 'trace namespace unavailable',
          senderPeerId: 'server',
          recipientPeerId: 'client',
        };
      },
    });

    await syncer.open(new Context());
    await vi.waitFor(() => expect(failedAt.length).toBeGreaterThanOrEqual(3), { timeout: 5_000, interval: 10 });

    // Each gap is at least the delay scheduled before it, so a stalled runner can only widen them,
    // whereas an immediate re-poll would have sent the retries within milliseconds.
    const [firstGap, secondGap] = [failedAt[1] - failedAt[0], failedAt[2] - failedAt[1]];
    expect(firstGap).toBeGreaterThanOrEqual(250 - TIMER_SLACK_MS);
    expect(secondGap).toBeGreaterThanOrEqual(500 - TIMER_SLACK_MS);
  });

  // The back-off must leave the full-poll bookkeeping in place: the failing space stays in the set
  // to poll while every healthy space left it as done, so without the interval nothing but a hint
  // would ever poll the healthy ones again.
  test('a pull that keeps failing does not stop the other spaces from being polled', async () => {
    const failingSpaceId = SpaceId.random();
    const healthySpaceId = SpaceId.random();
    const healthyFeedId = EntityId.random();
    const { serverRuntime, clientRuntime, serverFeedStore, clientFeedStore, syncer, sentMessages } =
      await createFeedSyncHarness({
        spaceId: failingSpaceId,
        spaceIds: [failingSpaceId, healthySpaceId],
        pollingInterval: 200,
        interceptRequest: (message) =>
          message._tag === 'QueryRequest' && message.spaceId === failingSpaceId
            ? {
                _tag: 'Error',
                requestId: message.requestId,
                message: 'space unavailable',
                senderPeerId: 'server',
                recipientPeerId: 'client',
              }
            : undefined,
      });

    await syncer.open(new Context());
    // The first retry means the first round is over, with the healthy space polled and done.
    const failingPulls = () =>
      sentMessages.filter((message) => message._tag === 'QueryRequest' && message.spaceId === failingSpaceId);
    await vi.waitFor(() => expect(failingPulls().length).toBeGreaterThanOrEqual(2));

    await serverFeedStore
      .appendLocal([
        { spaceId: healthySpaceId, feedId: healthyFeedId, feedNamespace: syncNamespace, data: new Uint8Array([1]) },
      ])
      .pipe(RuntimeProvider.runPromise(serverRuntime.contextEffect));

    // No hint is sent, so only the interval-driven full poll can bring the block over.
    await vi.waitFor(
      async () => {
        const { blocks } = await clientFeedStore
          .query({
            spaceId: healthySpaceId,
            feedNamespace: syncNamespace,
            position: -1,
            query: { feedIds: [healthyFeedId] },
          })
          .pipe(RuntimeProvider.runPromise(clientRuntime.contextEffect));
        expect(blocks).toHaveLength(1);
      },
      { timeout: 5_000 },
    );
  });

  // The push back-off is one value for every space and namespace. Reset by any push that went
  // through, it never grew while one namespace kept failing next to a healthy one, so the failing
  // push was retried at the minimum delay for as long as the failure lasted.
  test('backs off between push retries while a push keeps failing next to a healthy namespace', async () => {
    const spaceId = SpaceId.random();
    const failedAt: number[] = [];
    const { clientRuntime, clientFeedStore, syncer } = await createFeedSyncHarness({
      spaceId,
      pollingInterval: 60_000,
      syncNamespaces,
      interceptRequest: (message) => {
        if (message._tag !== 'AppendRequest' || message.feedNamespace !== FeedProtocol.WellKnownNamespaces.trace) {
          return undefined;
        }
        failedAt.push(Date.now());
        return {
          _tag: 'Error',
          requestId: message.requestId,
          message: 'trace namespace unavailable',
          senderPeerId: 'server',
          recipientPeerId: 'client',
        };
      },
    });
    await seedBlocks(clientFeedStore, clientRuntime, spaceId, 1, FeedProtocol.WellKnownNamespaces.trace);

    await syncer.open(new Context());
    await vi.waitFor(() => expect(failedAt.length).toBeGreaterThanOrEqual(3), { timeout: 5_000, interval: 10 });

    const [firstGap, secondGap] = [failedAt[1] - failedAt[0], failedAt[2] - failedAt[1]];
    expect(firstGap).toBeGreaterThanOrEqual(250 - TIMER_SLACK_MS);
    expect(secondGap).toBeGreaterThanOrEqual(500 - TIMER_SLACK_MS);
  });

  // The server drops frames for a deleted space, so before this the client waited out its RPC timeout
  // on every request to it; with the reason named, the space costs nothing until the next connection.
  test('stops syncing a space the server reports deleted until the connection is re-established', async () => {
    const deletedSpaceId = SpaceId.random();
    const liveSpaceId = SpaceId.random();
    const { syncer, sentMessages, reconnect } = await createFeedSyncHarness({
      spaceId: liveSpaceId,
      spaceIds: [deletedSpaceId, liveSpaceId],
      pollingInterval: 100,
      interceptRequest: (message) =>
        (message._tag === 'QueryRequest' || message._tag === 'AppendRequest') && message.spaceId === deletedSpaceId
          ? {
              _tag: 'Error',
              requestId: message.requestId,
              message: 'space deleted',
              code: FeedProtocol.ErrorCode.SPACE_DELETED,
              senderPeerId: 'server',
              recipientPeerId: 'client',
            }
          : undefined,
    });
    const requestsFor = (spaceId: SpaceId) =>
      sentMessages.filter(
        (message) =>
          (message._tag === 'QueryRequest' || message._tag === 'AppendRequest') && message.spaceId === spaceId,
      ).length;

    await syncer.open(new Context());
    await vi.waitFor(() => expect(requestsFor(deletedSpaceId)).toBeGreaterThanOrEqual(1));
    const afterReport = requestsFor(deletedSpaceId);
    const liveBefore = requestsFor(liveSpaceId);

    // Several polling intervals: the live space keeps being polled, the deleted one is never asked again.
    await vi.waitFor(() => expect(requestsFor(liveSpaceId)).toBeGreaterThanOrEqual(liveBefore + 3));
    expect(requestsFor(deletedSpaceId)).toBe(afterReport);

    // A new connection may be to a server that revived the space, so the report is checked once more.
    reconnect();
    await vi.waitFor(() => expect(requestsFor(deletedSpaceId)).toBe(afterReport + 1));
    const liveAfterReconnect = requestsFor(liveSpaceId);
    await vi.waitFor(() => expect(requestsFor(liveSpaceId)).toBeGreaterThanOrEqual(liveAfterReconnect + 3));
    expect(requestsFor(deletedSpaceId)).toBe(afterReport + 1);
  });

  test('a hint for a space this client does not sync sends no request for it', async () => {
    const spaceId = SpaceId.random();
    const untrackedSpaceId = SpaceId.random();
    const { syncer, pushToClient, pullsOf, emptyPullsOf } = await createFeedSyncHarness({
      spaceId,
      pollingInterval: 60_000,
    });
    await syncer.open(new Context());
    await vi.waitFor(() => expect(emptyPullsOf(spaceId)).toHaveLength(1));

    // The tracked space comes second, so its pull shows that the hint before it was handled.
    for (const hinted of [untrackedSpaceId, spaceId]) {
      pushToClient({
        _tag: 'FeedAdvanced',
        spaceId: hinted,
        feedNamespace: syncNamespace,
        position: 1,
        senderPeerId: 'server',
        recipientPeerId: 'client',
      });
    }
    await vi.waitFor(() => expect(emptyPullsOf(spaceId)).toHaveLength(2));
    expect(pullsOf(untrackedSpaceId)).toHaveLength(0);
  });

  describe('a request to pull that arrives during a pull', () => {
    type Harness = Awaited<ReturnType<typeof createFeedSyncHarness>>;
    const hintFor = (spaceId: SpaceId): ProtocolMessage => ({
      _tag: 'FeedAdvanced',
      spaceId,
      feedNamespace: syncNamespace,
      position: 1,
      senderPeerId: 'server',
      recipientPeerId: 'client',
    });

    const requests: { name: string; request: (harness: Harness, spaceId: SpaceId) => void }[] = [
      { name: 'a server hint', request: ({ pushToClient }, spaceId) => pushToClient(hintFor(spaceId)) },
      { name: 'schedulePoll', request: ({ syncer }) => syncer.schedulePoll() },
      { name: 'a reconnect', request: ({ reconnect }) => reconnect() },
    ];
    test.each(requests)('$name brings the block that the pull missed', async ({ request }) => {
      const spaceId = SpaceId.random();
      const feedId = EntityId.random();
      let requested = false;
      const harness: Harness = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 60_000,
        beforeResponse: async (message) => {
          if (requested || message._tag !== 'QueryResponse') {
            return;
          }
          requested = true;
          // The empty page is already on its way, so only another pull can bring this block.
          await harness.serverFeedStore
            .appendLocal([{ spaceId, feedId, feedNamespace: syncNamespace, data: new Uint8Array([1]) }])
            .pipe(RuntimeProvider.runPromise(harness.serverRuntime.contextEffect));
          request(harness, spaceId);
        },
      });
      await harness.syncer.open(new Context());

      await vi.waitFor(async () => {
        const { blocks } = await harness.clientFeedStore
          .query({ spaceId, feedNamespace: syncNamespace, position: -1, query: { feedIds: [feedId] } })
          .pipe(RuntimeProvider.runPromise(harness.clientRuntime.contextEffect));
        expect(blocks).toHaveLength(1);
      });

      // The pull that missed the block, the one that brought it, and the one that found nothing more.
      await vi.waitFor(() => expect(harness.emptyPullsOf(spaceId)).toHaveLength(2));
      await sleep(300);
      expect(harness.pullsOf(spaceId)).toHaveLength(3);
    });

    test('any number of hints during one pull cause one more pull', async () => {
      const spaceId = SpaceId.random();
      let hinted = false;
      const harness: Harness = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 60_000,
        beforeResponse: (message) => {
          if (!hinted && message._tag === 'QueryResponse') {
            hinted = true;
            for (let hint = 0; hint < 5; hint++) {
              harness.pushToClient(hintFor(spaceId));
            }
          }
        },
      });
      await harness.syncer.open(new Context());

      await vi.waitFor(() => expect(harness.emptyPullsOf(spaceId)).toHaveLength(2));
      await sleep(300);
      expect(harness.pullsOf(spaceId)).toHaveLength(2);
    });

    test('schedulePoll during every pull stays within its throttle', async () => {
      const spaceId = SpaceId.random();
      const pulledAt: number[] = [];
      const harness: Harness = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 60_000,
        beforeResponse: (message) => {
          if (message._tag === 'QueryResponse') {
            pulledAt.push(Date.now());
            harness.syncer.schedulePoll();
          }
        },
      });
      await harness.syncer.open(new Context());

      await vi.waitFor(() => expect(pulledAt.length).toBeGreaterThanOrEqual(4), { timeout: 5_000 });
      // Taken from just before the first call, which is not throttled: each of the next two waits 250 ms more, and a
      // slow runner can only add to that.
      expect(pulledAt[3] - pulledAt[0]).toBeGreaterThanOrEqual(2 * (250 - TIMER_SLACK_MS));
    });

    test('a space reported deleted during a failing pull stays dropped', async () => {
      const spaceId = SpaceId.random();
      const liveSpaceId = SpaceId.random();
      const { syncer, pullsOf } = await createFeedSyncHarness({
        spaceId: liveSpaceId,
        spaceIds: [spaceId, liveSpaceId],
        pollingInterval: 60_000,
        syncNamespaces,
        interceptRequest: (message) =>
          message._tag === 'QueryRequest' && message.spaceId === spaceId
            ? {
                _tag: 'Error',
                requestId: message.requestId,
                message: 'unavailable',
                // The first namespace fails and would be retried; the last one reports the deletion.
                code:
                  message.feedNamespace === syncNamespaces[syncNamespaces.length - 1]
                    ? FeedProtocol.ErrorCode.SPACE_DELETED
                    : undefined,
                senderPeerId: 'server',
                recipientPeerId: 'client',
              }
            : undefined,
      });
      await syncer.open(new Context());

      await vi.waitFor(() => expect(pullsOf(spaceId)).toHaveLength(syncNamespaces.length));
      // Longer than the first retry's back-off.
      await sleep(600);
      expect(pullsOf(spaceId)).toHaveLength(syncNamespaces.length);
    });
  });

  test('a hint for an unknown space id is ignored rather than throwing', async () => {
    const spaceId = SpaceId.random();
    const { syncer, pushToClient } = await createFeedSyncHarness({ spaceId, pollingInterval: 60_000 });

    await syncer.open(new Context());

    expect(() =>
      pushToClient({
        _tag: 'FeedAdvanced',
        spaceId: 'not-a-space-id',
        feedNamespace: syncNamespace,
        position: 1,
        senderPeerId: 'server',
        recipientPeerId: 'client',
      }),
    ).not.toThrow();
  });

  describe('subscriptions', () => {
    test('a space added while connected is subscribed in every namespace and its hints are followed', async () => {
      const lateSpaceId = SpaceId.random();
      const { syncer, addSpace, subscribesOf, pullsOf, emptyPullsOf, pushToClient } = await createFeedSyncHarness({
        spaceId: SpaceId.random(),
        pollingInterval: 60_000,
        syncNamespaces,
        answerSubscribe: () => SUBSCRIPTION_TTL_MS,
      });
      await syncer.open(new Context());

      addSpace(lateSpaceId);
      await vi.waitFor(() => {
        expect(
          subscribesOf(lateSpaceId)
            .map((message) => message.feedNamespace)
            .sort(),
        ).toEqual([...syncNamespaces].sort());
        // The initial pull, one request per namespace, long before the poll interval.
        expect(emptyPullsOf(lateSpaceId)).toHaveLength(syncNamespaces.length);
      });

      pushToClient({
        _tag: 'FeedAdvanced',
        spaceId: lateSpaceId,
        feedNamespace: syncNamespace,
        position: 1,
        senderPeerId: 'server',
        recipientPeerId: 'client',
      });
      await vi.waitFor(() => expect(pullsOf(lateSpaceId)).toHaveLength(2 * syncNamespaces.length));
    });

    test('the interval relaxes only while every space is confirmed', async () => {
      const spaceId = SpaceId.random();
      const lateSpaceId = SpaceId.random();
      let answerLate = false;
      const { syncer, addSpace, pullsOf } = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 50,
        reconcilePollingInterval: 60_000,
        syncNamespaces,
        answerSubscribe: (message) => {
          // One namespace left unanswered is enough to leave the space unconfirmed.
          const answered = answerLate || message.spaceId === spaceId || message.feedNamespace === syncNamespace;
          return answered ? SUBSCRIPTION_TTL_MS : undefined;
        },
      });
      await syncer.open(new Context());
      await expectPollingRelaxed(() => pullsOf(spaceId).length);

      addSpace(lateSpaceId);
      await expectPollingTight(() => pullsOf(lateSpaceId).length);

      answerLate = true;
      await expectPollingRelaxed(() => pullsOf(lateSpaceId).length);
    });

    test('a lost subscribe is retried for the unconfirmed namespace only', async () => {
      const spaceId = SpaceId.random();
      const lateSpaceId = SpaceId.random();
      let lost = 0;
      const { syncer, addSpace, subscribesOf } = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 50,
        reconcilePollingInterval: 60_000,
        syncNamespaces,
        answerSubscribe: (message) => {
          if (message.spaceId === lateSpaceId && message.feedNamespace !== syncNamespace && lost < 2) {
            lost++;
            return undefined;
          }
          return SUBSCRIPTION_TTL_MS;
        },
      });
      await syncer.open(new Context());
      await vi.waitFor(() => expect(subscribesOf(spaceId).length).toBeGreaterThanOrEqual(syncNamespaces.length));

      addSpace(lateSpaceId);
      await vi.waitFor(() => expect(subscribesOf(lateSpaceId)).toHaveLength(4));
      await sleep(200);
      expect(subscribesOf(lateSpaceId).filter((message) => message.feedNamespace === syncNamespace)).toHaveLength(1);
      expect(subscribesOf(lateSpaceId)).toHaveLength(4);
      expect(subscribesOf(spaceId)).toHaveLength(syncNamespaces.length);
    });

    test('a server that never answers is asked once per space and namespace', async () => {
      const spaceId = SpaceId.random();
      const lateSpaceId = SpaceId.random();
      const { syncer, addSpace, subscribesOf, pullsOf } = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 50,
        reconcilePollingInterval: 60_000,
        syncNamespaces,
      });
      await syncer.open(new Context());
      addSpace(lateSpaceId);

      await expectPollingTight(() => pullsOf(lateSpaceId).length);
      expect(subscribesOf(spaceId)).toHaveLength(syncNamespaces.length);
      expect(subscribesOf(lateSpaceId)).toHaveLength(syncNamespaces.length);
    });

    test('a reconnect subscribes every space again and drops earlier confirmations', async () => {
      const spaceId = SpaceId.random();
      const lateSpaceId = SpaceId.random();
      let answering = true;
      const { syncer, addSpace, subscribesOf, pullsOf, reconnect } = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 50,
        reconcilePollingInterval: 60_000,
        syncNamespaces,
        answerSubscribe: () => (answering ? SUBSCRIPTION_TTL_MS : undefined),
      });
      await syncer.open(new Context());
      addSpace(lateSpaceId);
      await expectPollingRelaxed(() => pullsOf(lateSpaceId).length);

      answering = false;
      reconnect();
      await expectPollingTight(() => pullsOf(lateSpaceId).length);
      expect(subscribesOf(spaceId)).toHaveLength(2 * syncNamespaces.length);
      expect(subscribesOf(lateSpaceId)).toHaveLength(2 * syncNamespaces.length);
    });

    test('a space added while disconnected is subscribed by the reconnect', async () => {
      const lateSpaceId = SpaceId.random();
      const { syncer, addSpace, subscribesOf, pullsOf, disconnect, reconnect } = await createFeedSyncHarness({
        spaceId: SpaceId.random(),
        pollingInterval: 60_000,
        syncNamespaces,
        answerSubscribe: () => SUBSCRIPTION_TTL_MS,
      });
      // Added before open: the syncer is not listening yet, and open covers every known space.
      const earlySpaceId = SpaceId.random();
      addSpace(earlySpaceId);
      await syncer.open(new Context());
      await vi.waitFor(() => expect(subscribesOf(earlySpaceId)).toHaveLength(syncNamespaces.length));

      disconnect();
      addSpace(lateSpaceId);
      await sleep(100);
      expect(subscribesOf(lateSpaceId)).toHaveLength(0);

      reconnect();
      await vi.waitFor(() => expect(pullsOf(lateSpaceId)).toHaveLength(syncNamespaces.length));
      expect(subscribesOf(lateSpaceId)).toHaveLength(syncNamespaces.length);
    });

    test('a removed space does not hold the interval tight, and subscribes again when re-added', async () => {
      const spaceId = SpaceId.random();
      const removedSpaceId = SpaceId.random();
      let answering = false;
      const { syncer, addSpace, removeSpace, subscribesOf, pullsOf } = await createFeedSyncHarness({
        spaceId,
        spaceIds: [spaceId, removedSpaceId],
        pollingInterval: 50,
        reconcilePollingInterval: 60_000,
        answerSubscribe: (message) =>
          answering || message.spaceId !== removedSpaceId ? SUBSCRIPTION_TTL_MS : undefined,
      });
      await syncer.open(new Context());
      await expectPollingTight(() => pullsOf(spaceId).length);

      removeSpace(removedSpaceId);
      await expectPollingRelaxed(() => pullsOf(spaceId).length);

      answering = true;
      for (let round = 0; round < 2; round++) {
        const before = subscribesOf(removedSpaceId).length;
        removeSpace(removedSpaceId);
        addSpace(removedSpaceId);
        await vi.waitFor(() => expect(subscribesOf(removedSpaceId)).toHaveLength(before + 1));
        await expectPollingRelaxed(() => pullsOf(removedSpaceId).length);
      }
    });

    test('a space the server reports deleted is neither subscribed again nor counted', async () => {
      const spaceId = SpaceId.random();
      const deletedSpaceId = SpaceId.random();
      const { syncer, subscribesOf, pullsOf } = await createFeedSyncHarness({
        spaceId,
        spaceIds: [spaceId, deletedSpaceId],
        pollingInterval: 50,
        reconcilePollingInterval: 60_000,
        answerSubscribe: (message) => (message.spaceId === spaceId ? SUBSCRIPTION_TTL_MS : undefined),
        interceptRequest: (message) =>
          (message._tag === 'QueryRequest' || message._tag === 'AppendRequest') && message.spaceId === deletedSpaceId
            ? {
                _tag: 'Error',
                requestId: message.requestId,
                message: 'space deleted',
                code: FeedProtocol.ErrorCode.SPACE_DELETED,
                senderPeerId: 'server',
                recipientPeerId: 'client',
              }
            : undefined,
      });
      await syncer.open(new Context());

      await vi.waitFor(() => expect(pullsOf(spaceId).length).toBeGreaterThanOrEqual(1));
      await expectPollingRelaxed(() => pullsOf(spaceId).length);
      expect(subscribesOf(deletedSpaceId)).toHaveLength(1);
    });

    test('one refresh at a time renews every space, including one whose subscription expires sooner', async () => {
      const spaceId = SpaceId.random();
      const lateSpaceId = SpaceId.random();
      const sentAt = new Map<string | undefined, number[]>();
      const { syncer, addSpace, subscribesOf } = await createFeedSyncHarness({
        spaceId,
        pollingInterval: 60_000,
        answerSubscribe: (message) => {
          sentAt.set(message.spaceId, [...(sentAt.get(message.spaceId) ?? []), Date.now()]);
          return message.spaceId === lateSpaceId ? 600 : 1_000;
        },
      });
      await syncer.open(new Context());
      await vi.waitFor(() => expect(subscribesOf(spaceId).length).toBeGreaterThanOrEqual(1));
      addSpace(lateSpaceId);
      await vi.waitFor(() => expect(subscribesOf(lateSpaceId).length).toBeGreaterThanOrEqual(5), { timeout: 5_000 });

      // Half of the shortest lifetime; a second timer left running would subscribe in between.
      for (const times of [sentAt.get(spaceId) ?? [], sentAt.get(lateSpaceId) ?? []]) {
        expect(times.length).toBeGreaterThanOrEqual(5);
        const gaps = times.slice(1).map((time, index) => time - times[index]);
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(300 - TIMER_SLACK_MS);
      }
    });
  });
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Several more polls arrive: the 50ms interval is in force rather than the 60s one. */
const expectPollingTight = async (pulls: () => number) => {
  const before = pulls();
  await vi.waitFor(() => expect(pulls()).toBeGreaterThanOrEqual(before + 8), { timeout: 5_000 });
};

/** Polling goes quiet for many times the 50ms interval. */
const expectPollingRelaxed = (pulls: () => number) =>
  vi.waitFor(
    async () => {
      const before = pulls();
      await sleep(300);
      expect(pulls()).toBe(before);
    },
    { timeout: 5_000 },
  );

/** Appends `count` local blocks to one feed of a space. */
const seedBlocks = (
  feedStore: FeedStore,
  runtime: ReturnType<typeof createRuntime>,
  spaceId: SpaceId,
  count: number,
  feedNamespace: string = syncNamespace,
) =>
  feedStore
    .appendLocal(
      Array.from({ length: count }, (_unused, index) => ({
        spaceId,
        feedId: EntityId.random(),
        feedNamespace,
        data: new Uint8Array([index % 256]),
      })),
    )
    .pipe(RuntimeProvider.runPromise(runtime.contextEffect));
