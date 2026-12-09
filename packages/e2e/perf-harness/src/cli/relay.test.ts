//
// Copyright 2026 DXOS.org
//

import { afterEach, describe, expect, test } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';

import { Cdp } from '../cdp.ts';
import { type Relay, startRelay } from './relay.ts';

type Sent = { id: number; method: string; params?: Record<string, unknown>; sessionId?: string };

/** A browser socket that answers every request and lets the test push events. */
const fakeBrowser = async () => {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const received: Sent[] = [];
  let socket: WebSocket | undefined;
  let sessions = 0;
  server.on('connection', (connection) => {
    socket = connection;
    connection.on('message', (data) => {
      const message: Sent = JSON.parse(data.toString());
      received.push(message);
      const result =
        message.method === 'Target.attachToTarget' ? { sessionId: `S${++sessions}` } : { echo: message.method };
      connection.send(JSON.stringify({ id: message.id, result, sessionId: message.sessionId }));
    });
  });
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return {
    url: `ws://127.0.0.1:${port}/devtools/browser/fake`,
    received,
    emit: (message: Record<string, unknown>) => socket?.send(JSON.stringify(message)),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

const relayEndpoint = (relay: Relay) => `ws://127.0.0.1:${relay.port}/devtools/browser/relay`;

const waitFor = async (check: () => boolean) => {
  for (let attempt = 0; attempt < 100 && !check(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  expect(check()).toBe(true);
};

describe('relay', () => {
  const cleanup: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    for (const step of cleanup.splice(0).reverse()) {
      await step();
    }
  });

  test('shares one browser connection between clients whose request ids collide', async () => {
    const browser = await fakeBrowser();
    cleanup.push(browser.close);
    const relay = await startRelay({ upstream: browser.url, port: 0 });
    cleanup.push(relay.close);

    const first = await Cdp.connect(relayEndpoint(relay));
    const second = await Cdp.connect(relayEndpoint(relay));
    cleanup.push(
      () => first.close(),
      () => second.close(),
    );

    // Each client's first request carries id 1; each must get its own answer.
    const [one, two] = await Promise.all([first.send('Browser.getVersion'), second.send('Target.getTargets')]);
    expect(one).toEqual({ echo: 'Browser.getVersion' });
    expect(two).toEqual({ echo: 'Target.getTargets' });
    expect(new Set(browser.received.map(({ id }) => id)).size).toBe(2);
  });

  test("routes a session's events only to the client that attached it, and detaches when it leaves", async () => {
    const browser = await fakeBrowser();
    cleanup.push(browser.close);
    const relay = await startRelay({ upstream: browser.url, port: 0 });
    cleanup.push(relay.close);

    const owner = await Cdp.connect(relayEndpoint(relay));
    const other = await Cdp.connect(relayEndpoint(relay));
    cleanup.push(() => other.close());
    const page = await owner.attachToTarget('page-1');

    const seen: string[] = [];
    page.on('Profiler.consoleProfileStarted', () => seen.push('owner'));
    other.session('S1').on('Profiler.consoleProfileStarted', () => seen.push('other'));
    browser.emit({ method: 'Profiler.consoleProfileStarted', sessionId: 'S1', params: {} });
    await waitFor(() => seen.length > 0);
    expect(seen).toEqual(['owner']);

    owner.close();
    await waitFor(() => browser.received.some(({ method }) => method === 'Target.detachFromTarget'));
    expect(browser.received.find(({ method }) => method === 'Target.detachFromTarget')?.params).toEqual({
      sessionId: 'S1',
    });
  });
});
