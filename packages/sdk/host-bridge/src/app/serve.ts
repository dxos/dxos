//
// Copyright 2026 DXOS.org
//

import {
  type ClientServicesHandlers,
  type ClientServicesProvider,
  type ClientServicesRpc,
  makeHandlersFromRpc,
  serveClientServices,
} from '@dxos/client-protocol';
import { log } from '@dxos/log';
import { type RpcConnection } from '@dxos/websocket-rpc';

/** The part of a services provider that the bridge serves. */
export type HostedServices = Pick<ClientServicesProvider, 'rpc'>;

/** Serves the app's client services over one connection until it closes. */
export const serveConnection = async (connection: RpcConnection, services: HostedServices): Promise<void> => {
  let current: { rpc: ClientServicesRpc; handlers: Partial<ClientServicesHandlers> } | undefined;
  const server = await serveClientServices({
    port: connection,
    // Read per call because the provider replaces its rpc when the app's worker is replaced.
    services: () => {
      const { rpc } = services;
      if (current?.rpc !== rpc) {
        current = { rpc, handlers: makeHandlersFromRpc(rpc) };
      }
      return current.handlers;
    },
  });
  log('host bridge connection opened');
  await connection.closed;
  await server.close();
  log('host bridge connection closed');
};

/** Serves a connection in the background, reporting a failure instead of leaving it unhandled. */
export const serveInBackground = (connection: RpcConnection, services: HostedServices): void => {
  serveConnection(connection, services).catch((error) => {
    log.catch(error);
    connection.close();
  });
};
