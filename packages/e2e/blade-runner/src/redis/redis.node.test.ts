//
// Copyright 2024 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { type Any, AnySchema } from '@bufbuild/protobuf/wkt';
import { Redis, type RedisOptions } from 'ioredis';
import { describe, expect, onTestFinished, test } from 'vitest';

import { Context } from '@dxos/context';
import {
  EchoTestBuilder,
  TestReplicator,
  TestReplicatorConnection,
  createDataAssertion,
} from '@dxos/echo-client/testing';
import { PublicKey } from '@dxos/keys';
import { RpcPeer } from '@dxos/rpc';
import { openAndClose } from '@dxos/test-utils';

import { REDIS_PORT } from './defaults.ts';
import { createRedisReadableStream, createRedisRpcPort, createRedisWritableStream } from './util.ts';

/**
 * NOTE(mykola): This test is disabled because it requires a running Redis server.
 *               `redis-server --port 6378` to start a Redis server on port 6378.
 * TODO(mykola): Mock Redis server.
 */
/** A frame the Redis streams carry through cbor; the test only checks that it round-trips. */
type TestMessage = { type: string; senderId: string; targetId: string; data: Uint8Array };

describe.skip('Redis', () => {
  test('two redis client can exchange messages', async () => {
    const client = await setupRedisClient();
    const server = await setupRedisClient();

    const key = 'message-' + PublicKey.random().toHex();
    const value = 'hello';
    const message = server.blpop(key, 0);

    await client.rpush(key, value);

    expect(await message).to.deep.equal([key, value]);
  });

  test('RPC connection between two redis clients', async () => {
    const [alicePort, bobPort] = await createLinkedRedisPorts();

    const alice = new RpcPeer({
      callHandler: async (method, msg) => {
        expect(method).to.eq('method');
        expect(msg.value).to.deep.eq(Buffer.from('request'));
        return createPayload('response');
      },
      port: alicePort,
      noHandshake: true,
    });
    const bob = new RpcPeer({
      callHandler: async (method, msg) => createPayload(),
      port: bobPort,
      noHandshake: true,
    });

    await openAndClose(alice, bob);

    const response = await bob.call('method', createPayload('request'));
    expect(response).to.deep.eq(createPayload('response'));
  });

  test('pass web-stream through Redis', async () => {
    const { readStream: streamAlice, writeStream: streamBob } = await createLinkedReadWriteStreams();
    const reader = streamAlice.getReader();
    onTestFinished(() => reader.releaseLock());
    onTestFinished(() => reader.cancel());
    const receivedMessage = reader.read();

    const data = { info: 'hello', data: new Uint8Array([1, 2, 3]) };
    await streamBob.getWriter().write(data);
    expect((await receivedMessage).value).to.deep.eq(data);
  });

  test('echo connection', async () => {
    const [aliceConnection, bobConnection] = await createLinkedTestEchoConnections();

    const checkConnection = async (readable: ReadableStream<TestMessage>, writable: WritableStream<TestMessage>) => {
      const reader = readable.getReader();
      const writer = writable.getWriter();
      onTestFinished(() => reader.releaseLock());
      onTestFinished(() => reader.cancel());
      onTestFinished(() => writer.releaseLock());
      onTestFinished(() => writer.abort());
      const receivedMessage = reader.read();

      const data: TestMessage = {
        type: 'sync',
        senderId: 'sender',
        targetId: 'receiver',
        data: new Uint8Array([1, 2, 3]),
      };
      await writer.write(data);
      expect((await receivedMessage).value).to.deep.eq(data);
    };

    {
      await checkConnection(aliceConnection.readable, bobConnection.writable);
    }
    {
      await checkConnection(bobConnection.readable, aliceConnection.writable);
    }
  });

  test('echo replication through Redis', async () => {
    const builder = await new EchoTestBuilder().open();
    onTestFinished(() => builder.close());
    const [spaceKey] = PublicKey.randomSequence();
    const dataAssertion = createDataAssertion();

    const aliceReplicator: TestReplicator = new TestReplicator({
      onConnect: async () => {},
      onDisconnect: async () => {},
    });

    let aliceConnection: TestReplicatorConnection | undefined;
    let bobConnection: TestReplicatorConnection | undefined;
    const bobReplicator: TestReplicator = new TestReplicator({
      onConnect: async () => {
        [aliceConnection, bobConnection] = await createLinkedTestEchoConnections(
          bobReplicator.context!.peerId,
          aliceReplicator.context!.peerId,
        );
        aliceReplicator.context!.onConnectionOpen(aliceConnection);
        bobReplicator.context!.onConnectionOpen(bobConnection);
      },
      onDisconnect: async () => {
        aliceReplicator.context!.onConnectionClosed(aliceConnection!);
        bobReplicator.context!.onConnectionClosed(bobConnection!);
      },
    });

    await using alice = await builder.createPeer();
    await using bob = await builder.createPeer();
    await alice.host.addReplicator(Context.default(), aliceReplicator);
    await bob.host.addReplicator(Context.default(), bobReplicator);

    await using db1 = await alice.createDatabase(spaceKey);
    await dataAssertion.seed(db1);

    await using db2 = await bob.openDatabase(spaceKey, db1.rootUrl!);
    await dataAssertion.verify(db2);
  });
});

const createLinkedRedisPorts = async () => {
  const alice = 'alice-' + PublicKey.random().toHex();
  const bob = 'bob-' + PublicKey.random().toHex();

  const alicePort = createRedisRpcPort({
    sendClient: await setupRedisClient(),
    receiveClient: await setupRedisClient(),
    sendQueue: bob,
    receiveQueue: alice,
  });

  const bobPort = createRedisRpcPort({
    sendClient: await setupRedisClient(),
    receiveClient: await setupRedisClient(),
    sendQueue: alice,
    receiveQueue: bob,
  });
  return [alicePort, bobPort];
};

const createLinkedReadWriteStreams = async () => {
  const queue = 'stream-queue' + PublicKey.random().toHex();
  const readClient = await setupRedisClient();
  const writeClient = await setupRedisClient();
  const readStream = createRedisReadableStream({ client: readClient, queue });
  const writeStream = createRedisWritableStream({ client: writeClient, queue });
  return { readStream, writeStream };
};

const createLinkedTestEchoConnections = async (
  connection1Peer = 'alice-' + PublicKey.random().toHex(),
  connection2Peer = 'bob-' + PublicKey.random().toHex(),
) => {
  const { readStream: aliceReadable, writeStream: bobWritable } = await createLinkedReadWriteStreams();
  const { readStream: bobReadable, writeStream: aliceWritable } = await createLinkedReadWriteStreams();
  const aliceConnection = new TestReplicatorConnection(connection1Peer, aliceReadable, aliceWritable);
  const bobConnection = new TestReplicatorConnection(connection2Peer, bobReadable, bobWritable);
  aliceConnection.otherSide = bobConnection;
  bobConnection.otherSide = aliceConnection;
  return [aliceConnection, bobConnection];
};

const setupRedisClient = async () => {
  const redis = new Redis({ port: REDIS_PORT } as RedisOptions);
  onTestFinished(() => redis.disconnect());
  return redis;
};

const createPayload = (value = ''): Any => create(AnySchema, { typeUrl: 'dxos.test', value: Buffer.from(value) });
