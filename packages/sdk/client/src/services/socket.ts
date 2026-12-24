//
// Copyright 2026 DXOS.org
//

import { Event, asyncTimeout } from '@dxos/async';
import { type ClientServicesProvider } from '@dxos/client-protocol';
import { RemoteServiceConnectionError } from '@dxos/protocols';

import { ClientServicesProxy } from './service-proxy.ts';

const CONNECT_TIMEOUT = 15_000;

/**
 * Client services of another process, over a WebSocket (`ws://`, `wss://`, or `ws+unix://` for a unix socket).
 */
export class SocketClientServices implements ClientServicesProvider {
  readonly closed = new Event<Error | undefined>();
  readonly #url: string;
  readonly #authenticationToken?: string;
  #connection?: { proxy: ClientServicesProxy; close: () => void };
  #opening?: AbortController;

  constructor(url: string, authenticationToken?: string) {
    this.#url = url;
    this.#authenticationToken = authenticationToken;
  }

  get rpc() {
    return this.#proxy.rpc;
  }

  get services() {
    return this.#proxy.services;
  }

  async open(): Promise<void> {
    if (this.#connection) {
      return;
    }

    const opening = new AbortController();
    this.#opening = opening;
    // Loaded on demand: only a client of remote services needs it.
    const { connectWebSocket } = await import('@dxos/websocket-rpc');
    if (opening.signal.aborted) {
      throw this.#error('Closed while connecting to the remote client services.');
    }
    const { connection: port, opened } = connectWebSocket(this.#url, this.#authenticationToken);
    const proxy = new ClientServicesProxy(port, CONNECT_TIMEOUT);
    const connection = { proxy, close: port.close };
    const lost = port.closed.then((reason) => {
      throw this.#error(reason ?? 'No connection to the remote client services.');
    });
    opening.signal.addEventListener('abort', port.close);
    try {
      // Also bounds the WebSocket handshake, which a server can leave unanswered.
      await asyncTimeout(
        Promise.race([opened.then(() => proxy.open()), lost]),
        CONNECT_TIMEOUT,
        this.#error('The remote client services did not answer.'),
      );
    } catch (error) {
      port.close();
      throw error;
    } finally {
      opening.signal.removeEventListener('abort', port.close);
    }

    this.#connection = connection;
    lost.catch(async (error) => {
      // Our own close also ends the socket, and is not a loss.
      if (this.#connection === connection) {
        await this.close();
        this.closed.emit(error);
      }
    });
  }

  async close(): Promise<void> {
    this.#opening?.abort();
    this.#opening = undefined;
    const connection = this.#connection;
    this.#connection = undefined;
    await connection?.proxy.close();
    connection?.close();
  }

  #error(message: string): RemoteServiceConnectionError {
    return new RemoteServiceConnectionError({ message, context: { url: this.#url } });
  }

  get #proxy(): ClientServicesProxy {
    if (!this.#connection) {
      throw new RemoteServiceConnectionError({ message: 'Remote client services are not open.' });
    }
    return this.#connection.proxy;
  }
}

/** Access to the client services of another process over a WebSocket. */
export const fromSocket = (url: string, authenticationToken?: string): ClientServicesProvider =>
  new SocketClientServices(url, authenticationToken);
