//
// Copyright 2026 DXOS.org
//

import WebSocket from 'isomorphic-ws';

import { log } from '@dxos/log';
import { type RpcPort } from '@dxos/rpc';

import { WebSocketWithTokenAuth } from './token-auth.ts';

/** An {@link RpcPort} over a transport that can go away, for effect-rpc clients and servers. */
export type RpcConnection = RpcPort & {
  /** Resolves once the connection has ended, with the reason the other side gave, if any. */
  readonly closed: Promise<string | undefined>;
  close: () => void;
};

export type RpcConnectionTransport = {
  send: (message: Uint8Array) => void | Promise<void>;
  close: () => void;
};

export type RpcConnectionController = {
  readonly connection: RpcConnection;
  /** Delivers a message from the transport. */
  receive: (message: Uint8Array) => void;
  /** Reports that the transport has ended. */
  end: (reason?: string) => void;
};

/** Adapts a message transport to an {@link RpcConnection}. */
export const createRpcConnection = (transport: RpcConnectionTransport): RpcConnectionController => {
  const listeners = new Set<(message: Uint8Array) => void>();
  // The peer may speak before the rpc layer has subscribed, and nothing resends what it missed.
  const backlog: Uint8Array[] = [];
  const { promise: closed, resolve } = Promise.withResolvers<string | undefined>();
  let open = true;

  const end = (reason?: string) => {
    open = false;
    resolve(reason);
  };

  return {
    connection: {
      closed,
      send: (message) => {
        if (!open) {
          throw new Error('Connection is closed.');
        }
        return transport.send(message);
      },
      subscribe: (listener) => {
        listeners.add(listener);
        backlog.splice(0).forEach(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      close: () => {
        if (open) {
          end();
          transport.close();
        }
      },
    },
    receive: (message) => {
      if (listeners.size === 0) {
        backlog.push(message);
        return;
      }
      listeners.forEach((listener) => listener(message));
    },
    end,
  };
};

/** Adapts a WebSocket that carries one rpc message per binary message to an {@link RpcConnection}. */
export const createWebSocketConnection = (socket: WebSocket | globalThis.WebSocket): RpcConnection => {
  socket.binaryType = 'arraybuffer';
  const { connection, receive, end } = createRpcConnection({
    // Copied into an ArrayBuffer-backed view, the only kind the browser's `send` is typed to take.
    send: (message) => socket.send(new Uint8Array(message)),
    close: () => socket.close(),
  });
  // Handler properties, because the overloads of `addEventListener` differ between `ws` and the browser.
  socket.onmessage = ({ data }: { data: unknown }) => {
    if (data instanceof ArrayBuffer) {
      receive(new Uint8Array(data));
    }
  };
  socket.onclose = ({ reason }: { reason: string }) => end(reason || undefined);
  return connection;
};

/**
 * Dials a WebSocket (`ws:`, `wss:`, or `ws+unix:` outside of browsers). `opened` resolves once messages can be sent; a
 * failure to connect ends the connection instead.
 */
export const connectWebSocket = (
  url: string,
  authenticationToken?: string,
): { connection: RpcConnection; opened: Promise<void> } => {
  const socket = authenticationToken ? new WebSocketWithTokenAuth(url, authenticationToken) : new WebSocket(url);
  const opened = new Promise<void>((resolve) => {
    socket.onopen = () => resolve();
  });
  // The close event that follows ends the connection, and `ws` throws an error event nobody listens to.
  socket.onerror = ({ message }) => log('socket error', { url, message });
  return { connection: createWebSocketConnection(socket), opened };
};
