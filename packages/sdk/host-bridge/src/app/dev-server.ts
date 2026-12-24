//
// Copyright 2026 DXOS.org
//

import { createWebSocketConnection } from '@dxos/websocket-rpc';

import { ACCEPT_PARAM, HOST_PATH, ROLE_PARAM, isConnectRequest } from '../protocol.ts';
import { type HostedServices, serveInBackground } from './serve.ts';

/** Matches a dev server restart, which is the only reason that the control socket drops under a live page. */
const RECONNECT_INTERVAL = 1_000;

export type RegisterDevServerHostOptions = {
  services: HostedServices;
  /** Origin of the dev server; the page's own by default. */
  origin?: string;
};

/**
 * Offers this page's client services to `dx` through the dev server it was loaded from.
 * Returns a function that withdraws the offer and drops the connections being served.
 */
export const registerDevServerHost = ({
  services,
  origin = window.location.origin,
}: RegisterDevServerHostOptions): (() => void) => {
  const url = (params: Record<string, string>) =>
    `${origin.replace(/^http/, 'ws')}${HOST_PATH}?${new URLSearchParams({ [ROLE_PARAM]: 'app', ...params })}`;

  const connections = new Set<() => void>();
  let control: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const accept = (id: string) => {
    const connection = createWebSocketConnection(new WebSocket(url({ [ACCEPT_PARAM]: id })));
    connections.add(connection.close);
    void connection.closed.then(() => connections.delete(connection.close));
    serveInBackground(connection, services);
  };

  const register = () => {
    control = new WebSocket(url({}));
    control.addEventListener('message', ({ data }) => {
      const message: unknown = typeof data === 'string' ? JSON.parse(data) : undefined;
      if (isConnectRequest(message)) {
        accept(message.id);
      }
    });
    control.addEventListener('close', () => {
      if (!disposed) {
        timer = setTimeout(register, RECONNECT_INTERVAL);
      }
    });
  };

  register();

  return () => {
    disposed = true;
    clearTimeout(timer);
    control?.close();
    connections.forEach((close) => close());
  };
};
