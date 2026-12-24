//
// Copyright 2026 DXOS.org
//

import { Event } from '@dxos/async';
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

    // Loaded on demand: only a client of remote services needs it.
    const { connectWebSocket } = await import('@dxos/websocket-rpc');
    const { connection: port, opened } = connectWebSocket(this.#url, this.#authenticationToken);
    const proxy = new ClientServicesProxy(port, CONNECT_TIMEOUT);
    const connection = { proxy, close: port.close };
    const lost = port.closed.then((reason) => {
      throw new RemoteServiceConnectionError({
        message: reason ?? 'No connection to the remote client services.',
        context: { url: this.#url },
      });
    });
    try {
      await Promise.race([opened.then(() => proxy.open()), lost]);
    } catch (error) {
      port.close();
      throw error;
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
    const connection = this.#connection;
    this.#connection = undefined;
    await connection?.proxy.close();
    connection?.close();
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
