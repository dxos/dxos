//
// Copyright 2026 DXOS.org
//

import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { activePortEndpoint } from '../cdp.ts';
import { HarnessError } from './workspace.ts';

/** Where the relay listens unless told otherwise; one above Chrome's 9222, so the two are easy to tell apart. */
export const RELAY_PORT = 9333;

const RELAY_PATH = '/devtools/browser/relay';

export type Relay = {
  /** The port the relay listens on; pass it to `capture --attach`. */
  port: number;
  /** Closes the relay, its clients and its one browser connection. */
  close: () => Promise<void>;
  /** Resolves when the browser connection closes, from either side. */
  closed: Promise<void>;
};

type CdpMessage = {
  id?: number;
  method?: string;
  sessionId?: string;
  params?: { sessionId?: string };
  result?: { sessionId?: string };
};

const parse = (data: RawData): CdpMessage | undefined => {
  try {
    const message: CdpMessage = JSON.parse(data.toString());
    return message;
  } catch {
    return undefined;
  }
};

/**
 * Holds one connection to a browser socket and shares it with every client that connects to the relay.
 *
 * Chrome asks the user to approve each connection to its in-browser remote debugging switch, so a capture that opens
 * its own connection interrupts them every run; through the relay they approve once per browser session. Clients
 * speak CDP as to the browser socket, attaching to targets with `flatten`: request ids are rewritten so two clients'
 * ids cannot collide, and events of a session go only to the client that attached it.
 */
export const startRelay = async ({ upstream, port }: { upstream: string; port: number }): Promise<Relay> => {
  const browser = new WebSocket(upstream);
  await new Promise<void>((resolve, reject) => {
    browser.once('open', () => resolve());
    browser.once('error', (error) => reject(new HarnessError(`relay could not reach ${upstream}: ${error.message}`)));
  });

  let nextId = 0;
  // A request whose client left stays here until its reply, so a session it attached can still be detached.
  const pending = new Map<number, { client: WebSocket | undefined; id: number; method?: string }>();
  const owners = new Map<string, WebSocket>();
  const clients = new Set<WebSocket>();

  const deliver = (client: WebSocket | undefined, message: CdpMessage) => {
    if (client?.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  };

  const detach = (sessionId: string) => {
    if (browser.readyState === WebSocket.OPEN) {
      browser.send(JSON.stringify({ id: ++nextId, method: 'Target.detachFromTarget', params: { sessionId } }));
    }
  };

  browser.on('message', (data) => {
    const message = parse(data);
    if (!message) {
      return;
    }
    if (message.id !== undefined) {
      // A reply goes only to the client that asked; ids are rewritten per client, so another could take it as its own.
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (!request) {
        return;
      }
      const attached = request.method === 'Target.attachToTarget' ? message.result?.sessionId : undefined;
      if (attached && request.client) {
        owners.set(attached, request.client);
      } else if (attached) {
        detach(attached);
      }
      deliver(request.client, { ...message, id: request.id });
      return;
    }
    if (message.method === 'Target.attachedToTarget' && message.params?.sessionId) {
      // A session auto-attached under another belongs to whoever owns that one.
      const owner = message.sessionId === undefined ? undefined : owners.get(message.sessionId);
      if (owner) {
        owners.set(message.params.sessionId, owner);
      }
    }
    const owner = message.sessionId === undefined ? undefined : owners.get(message.sessionId);
    if (owner) {
      deliver(owner, message);
    } else {
      for (const client of clients) {
        deliver(client, message);
      }
    }
    if (message.method === 'Target.detachedFromTarget' && message.params?.sessionId) {
      owners.delete(message.params.sessionId);
    }
  });

  const listening = (): number => {
    const address = server.address();
    return typeof address === 'object' && address !== null ? address.port : port;
  };

  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    if (request.url === '/json/version') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({ Browser: 'perf relay', webSocketDebuggerUrl: `ws://127.0.0.1:${listening()}${RELAY_PATH}` }),
      );
      return;
    }
    response.writeHead(404).end();
  });

  const sockets = new WebSocketServer({
    server,
    path: RELAY_PATH,
    // Only a browser page sends an Origin; Chrome refuses such pages on its own debugging socket, and so does the relay.
    verifyClient: ({ origin }: { origin?: string }) => !origin,
  });
  sockets.on('connection', (client) => {
    clients.add(client);
    client.on('message', (data) => {
      const message = parse(data);
      if (!message || message.id === undefined || browser.readyState !== WebSocket.OPEN) {
        return;
      }
      const id = ++nextId;
      pending.set(id, { client, id: message.id, method: message.method });
      browser.send(JSON.stringify({ ...message, id }));
    });
    client.on('close', () => {
      clients.delete(client);
      for (const request of pending.values()) {
        if (request.client === client) {
          request.client = undefined;
        }
      }
      // A client that exits without detaching would leave its targets attached, and paused ones held.
      for (const [sessionId, owner] of owners) {
        if (owner === client) {
          owners.delete(sessionId);
          detach(sessionId);
        }
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const closed = new Promise<void>((resolve) => browser.once('close', () => resolve()));
  const close = async () => {
    for (const client of clients) {
      client.close();
    }
    sockets.close();
    browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };
  void closed.then(close);

  return { port: listening(), close, closed };
};

/** `pnpm perf relay`: runs until the browser closes the connection or the user stops it. */
export const relay = async ({ attach, port }: { attach: number; port: number }): Promise<number> => {
  const upstream = activePortEndpoint(attach);
  if (!upstream) {
    throw new HarnessError(
      `no Chrome profile's DevToolsActivePort names port ${attach}; turn on remote debugging at chrome://inspect/#remote-debugging`,
    );
  }
  process.stderr.write(`connecting to ${upstream}: click Allow in Chrome\n`);
  const running = await startRelay({ upstream, port });
  process.stderr.write(
    `relay ready: pnpm perf capture --attach ${running.port} …  (approved once; stop with Ctrl-C)\n`,
  );
  const stop = () => void running.close();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  await running.closed;
  process.stderr.write('relay closed\n');
  return 0;
};
