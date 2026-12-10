//
// Copyright 2026 DXOS.org
//

import { cbor } from '@automerge/automerge-repo';
import { create } from '@bufbuild/protobuf';
import { describe, onTestFinished, test, vi } from 'vitest';

import { sleep } from '@dxos/async';
import { PublicKey } from '@dxos/keys';
import { type AutomergeProtocolMessage, type PeerId } from '@dxos/protocols';
import { PeerInfoSchema, type SyncMessage } from '@dxos/protocols/buf/dxos/mesh/teleport/automerge_pb';
import {
  AutomergeReplicator,
  type AutomergeReplicatorCallbacks,
  type AutomergeReplicatorProps,
} from '@dxos/teleport-extension-automerge-replicator';

import { MeshReplicatorConnection } from './mesh-echo-replicator-connection.ts';

// PeerId is a brand with no constructor.
const REMOTE_PEER_ID = 'remote' as PeerId;
const LOCAL_PEER_ID = 'local' as PeerId;

type PendingSend = { documentId: string; resolve: () => void; reject: (err: Error) => void };

/** Holds each sync message until the test acknowledges or fails it, as a slow remote would. */
class FakeReplicator extends AutomergeReplicator {
  readonly sends: PendingSend[] = [];
  inFlight = 0;
  maxInFlight = 0;

  override async sendSyncMessage({ payload }: SyncMessage): Promise<void> {
    const { documentId } = cbor.decode<{ documentId: string }>(payload);
    this.inFlight++;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      await new Promise<void>((resolve, reject) => this.sends.push({ documentId, resolve, reject }));
    } finally {
      this.inFlight--;
    }
  }
}

const message = (index: number): AutomergeProtocolMessage => ({
  type: 'sync',
  senderId: LOCAL_PEER_ID,
  targetId: REMOTE_PEER_ID,
  documentId: `doc-${index}`,
  data: new Uint8Array([index]),
});

const setup = async () => {
  let fake: FakeReplicator | undefined;
  let props: AutomergeReplicatorProps | undefined;
  let callbacks: AutomergeReplicatorCallbacks | undefined;
  const onRemoteDisconnected = vi.fn();
  const connection = new MeshReplicatorConnection({
    ownPeerId: LOCAL_PEER_ID,
    onRemoteConnected: () => {},
    onRemoteDisconnected,
    shouldAdvertise: async () => true,
    shouldSyncCollection: () => true,
    replicatorFactory: ([replicatorProps, replicatorCallbacks]) => {
      props = replicatorProps;
      callbacks = replicatorCallbacks;
      fake = new FakeReplicator(replicatorProps, replicatorCallbacks);
      return fake;
    },
  });
  if (!fake || !props || !callbacks?.onStartReplication) {
    throw new Error('replicator was not created');
  }
  await callbacks.onStartReplication(create(PeerInfoSchema, { id: REMOTE_PEER_ID }), PublicKey.random());
  connection.enable();
  const writer = connection.writable.getWriter();
  const sends = fake.sends;
  onTestFinished(() => sends.forEach((send) => send.resolve()));
  return { connection, fake, props, writer, onRemoteDisconnected };
};

describe('MeshReplicatorConnection', () => {
  test('sends are issued in order with at most 32 in flight', async ({ expect }) => {
    const { fake, writer } = await setup();
    const writes = Array.from({ length: 40 }, (_, index) => writer.write(message(index)));

    await expect.poll(() => fake.sends.length).toBe(32);
    // Nothing more is issued until an acknowledgement frees a slot.
    await sleep(20);
    expect(fake.sends.length).toBe(32);

    fake.sends[0].resolve();
    await expect.poll(() => fake.sends.length).toBe(33);

    for (let index = 1; index < 40; index++) {
      await expect.poll(() => fake.sends.length).toBeGreaterThan(index);
      fake.sends[index].resolve();
    }
    await Promise.all(writes);
    await writer.close();

    expect(fake.sends.map((send) => send.documentId)).toEqual(Array.from({ length: 40 }, (_, index) => `doc-${index}`));
    expect(fake.maxInFlight).toBe(32);
  });

  test('a failed send errors the stream and disconnects', async ({ expect }) => {
    const { fake, props, writer, onRemoteDisconnected } = await setup();
    // A retried frame would land behind the frames issued after it.
    expect(props.sendSyncRetryPolicy?.maxRetries).toBe(1);

    await writer.write(message(0));
    await writer.write(message(1));
    await expect.poll(() => fake.sends.length).toBe(2);

    const error = new Error('stream closed');
    fake.sends[0].reject(error);

    await expect(writer.closed).rejects.toBe(error);
    await expect(writer.write(message(2))).rejects.toBe(error);
    expect(onRemoteDisconnected).toHaveBeenCalledOnce();
  });

  test('close waits for the sends in flight', async ({ expect }) => {
    const { fake, writer } = await setup();
    for (let index = 0; index < 3; index++) {
      await writer.write(message(index));
    }
    await expect.poll(() => fake.sends.length).toBe(3);

    let closed = false;
    const closing = writer.close().then(() => {
      closed = true;
    });
    await sleep(20);
    expect(closed).toBe(false);

    fake.sends.forEach((send) => send.resolve());
    await closing;
    expect(closed).toBe(true);
  });
});
