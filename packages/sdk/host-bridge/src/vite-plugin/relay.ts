//
// Copyright 2026 DXOS.org
//

import { randomUUID } from 'node:crypto';
import { type IncomingMessage } from 'node:http';
import { type Duplex } from 'node:stream';
import { type WebSocket, WebSocketServer } from 'ws';

import { ACCEPT_PARAM, CLOSE_UNAVAILABLE, type ConnectRequest, HOST_PATH, ROLE_PARAM } from '../protocol.ts';

/** How long the app has to dial back; it only opens a socket, so more means that its tab is stuck. */
const ACCEPT_TIMEOUT = 10_000;

const NO_APP = 'Composer is not open on this dev server. Open it in a browser and try again.';
const APP_STUCK = 'Composer did not answer. Reload its browser tab and try again.';

export type HostRelayOptions = {
  /** Host names accepted beyond localhost and IP literals, as Vite's `server.allowedHosts` takes them. */
  allowedHosts?: readonly string[] | true;
  acceptTimeout?: number;
};

const isLoopback = (address: string | undefined): boolean =>
  address !== undefined && /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/.test(address);

/**
 * Whether the `Host` header names this machine: a page on a domain that DNS-rebinds to 127.0.0.1 has a matching
 * origin and a loopback peer, and only the name gives it away.
 */
const isAllowedHost = (hostname: string, allowedHosts: readonly string[] | true): boolean =>
  allowedHosts === true ||
  hostname === 'localhost' ||
  hostname.endsWith('.localhost') ||
  hostname.startsWith('[') ||
  /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) ||
  allowedHosts.some((allowed) =>
    allowed.startsWith('.') ? hostname === allowed.slice(1) || hostname.endsWith(allowed) : hostname === allowed,
  );

/** The dev server may listen on the LAN and any web page can open a WebSocket to it, so each side proves itself. */
const isAuthorized = (request: IncomingMessage, role: string | null, allowedHosts: readonly string[] | true) => {
  const { origin, host } = request.headers;
  // A tunnel or proxy on this machine has a loopback peer too, and says so in these headers.
  const forwarded = request.headers['x-forwarded-for'] ?? request.headers.forwarded;
  if (!isLoopback(request.socket.remoteAddress) || forwarded !== undefined) {
    return false;
  }
  if (role === 'cli') {
    // Browsers always send an origin and pages cannot remove it.
    return origin === undefined;
  }
  if (role === 'app' && origin !== undefined && URL.canParse(origin)) {
    const url = new URL(origin);
    return url.host === host && isAllowedHost(url.hostname, allowedHosts);
  }
  return false;
};

/** Relays messages both ways and ends either socket with the other. */
const splice = (cli: WebSocket, app: WebSocket) => {
  const forward = (from: WebSocket, to: WebSocket) => {
    from.on('message', (data, isBinary) => {
      if (to.readyState === to.OPEN) {
        to.send(data, { binary: isBinary });
      }
    });
    from.on('close', () => to.close());
  };
  forward(cli, app);
  forward(app, cli);
};

/**
 * Connects `dx` to the Composer page that a dev server serves.
 *
 * A page cannot listen, so it keeps a control socket open; for each CLI connection the relay asks the most recently
 * opened page to dial back, and then passes messages between the two sockets.
 */
export class HostRelay {
  readonly #server = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 0 });
  readonly #apps = new Set<WebSocket>();
  readonly #pending = new Map<string, (app: WebSocket) => void>();
  readonly #allowedHosts: readonly string[] | true;
  readonly #acceptTimeout: number;

  constructor({ allowedHosts = [], acceptTimeout = ACCEPT_TIMEOUT }: HostRelayOptions = {}) {
    this.#allowedHosts = allowedHosts;
    this.#acceptTimeout = acceptTimeout;
  }

  /** Handles an HTTP upgrade if it is for the bridge, and leaves every other one to the dev server. */
  readonly handleUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    // Any peer can send a target that does not parse, such as `//[`, and a throw here ends the dev server.
    const url = URL.parse(request.url ?? '/', 'http://localhost');
    if (url?.pathname !== HOST_PATH) {
      return;
    }

    const role = url.searchParams.get(ROLE_PARAM);
    if (!isAuthorized(request, role, this.#allowedHosts)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }

    this.#server.handleUpgrade(request, socket, head, (webSocket) => {
      // `ws` throws an error event that nobody handles, and a dropped peer must not take the dev server down.
      webSocket.on('error', () => webSocket.terminate());
      const id = url.searchParams.get(ACCEPT_PARAM);
      if (role === 'cli') {
        this.#connect(webSocket);
      } else if (id === null) {
        this.#apps.add(webSocket);
        webSocket.on('close', () => this.#apps.delete(webSocket));
      } else {
        const accept = this.#pending.get(id);
        if (accept) {
          accept(webSocket);
        } else {
          webSocket.close();
        }
      }
    });
  };

  close(): void {
    this.#server.clients.forEach((client) => client.terminate());
    this.#server.close();
  }

  #connect(cli: WebSocket): void {
    const app = [...this.#apps].at(-1);
    if (!app) {
      cli.close(CLOSE_UNAVAILABLE, NO_APP);
      return;
    }

    // Holds the CLI's first messages in its socket until there is somewhere to pass them on to.
    cli.pause();
    const id = randomUUID();
    const settle = () => {
      clearTimeout(timer);
      this.#pending.delete(id);
      app.off('close', abandon);
      cli.off('close', settle);
      cli.resume();
    };
    const abandon = () => {
      settle();
      cli.close(CLOSE_UNAVAILABLE, APP_STUCK);
    };
    const timer = setTimeout(abandon, this.#acceptTimeout);
    this.#pending.set(id, (peer) => {
      splice(cli, peer);
      settle();
    });
    app.on('close', abandon);
    cli.on('close', settle);

    const request: ConnectRequest = { type: 'connect', id };
    app.send(JSON.stringify(request));
  }
}
