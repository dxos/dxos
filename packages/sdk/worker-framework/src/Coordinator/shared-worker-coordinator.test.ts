//
// Copyright 2026 DXOS.org
//

import { describe, expect, onTestFinished, test } from 'vitest';

import { sleep } from '@dxos/async';

import { createOnConnect } from './coordinator-worker.ts';
import { SharedWorker, type SharedWorkerOptions } from './shared-worker-coordinator.ts';

type Connection = Pick<ReturnType<SharedWorkerOptions['createWorker']>, 'port' | 'onerror'>;

const PROBE_INTERVAL = 20;

/** Connects a coordinator to an in-process one through real ports, and records each connection it opens. */
const connect = (onConnect: (event: MessageEvent) => void) => {
  const connections: { worker: Connection; sever: () => void }[] = [];
  const coordinator = new SharedWorker({
    probeInterval: PROBE_INTERVAL,
    createWorker: () => {
      const { port1, port2 } = new MessageChannel();
      onConnect(new MessageEvent('connect', { ports: [port1] }));
      const worker: Connection = { port: port2, onerror: null };
      connections.push({ worker, sever: () => port1.close() });
      return worker;
    },
  });
  onTestFinished(() => coordinator.close());
  const received: string[] = [];
  coordinator.onMessage.on((message) => {
    received.push(message.type);
  });
  return { coordinator, connections, received };
};

describe('shared worker coordinator link', () => {
  test('reopens a link whose port died and delivers over the new one', async () => {
    const { coordinator, connections, received } = connect(createOnConnect());
    await sleep(PROBE_INTERVAL * 2);

    connections[0].sever();
    await expect.poll(() => connections.length).toBe(2);
    coordinator.sendMessage({ type: 'new-leader', leaderId: 'leader' });

    await expect.poll(() => received).toEqual(['new-leader']);
  });

  test('keeps a link that answers, and does not surface the probe', async () => {
    const { connections, received } = connect(createOnConnect());
    await sleep(PROBE_INTERVAL * 10);

    expect(connections).toHaveLength(1);
    expect(received).toEqual([]);
  });

  test('does not reopen a link that never answered', async () => {
    const { connections } = connect(() => {});
    await sleep(PROBE_INTERVAL * 10);

    expect(connections).toHaveLength(1);
  });

  test('stops probing once closed', async () => {
    const { coordinator, connections } = connect(createOnConnect());
    await sleep(PROBE_INTERVAL * 2);

    coordinator.close();
    await sleep(PROBE_INTERVAL * 10);

    expect(connections).toHaveLength(1);
  });
});
