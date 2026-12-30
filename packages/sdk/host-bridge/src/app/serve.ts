//
// Copyright 2026 DXOS.org
//

import * as Layer from 'effect/Layer';
import * as RpcGroup from 'effect/rpc/RpcGroup';

import {
  type ClientServicesHandlers,
  type ClientServicesProvider,
  type ClientServicesRpc,
  ClientServicesRpcs,
  Rpc,
  makeClientServicesHandlers,
  makeHandlersFromRpc,
} from '@dxos/client-protocol';
import { log } from '@dxos/log';
import { layerProtocolRpcPortServer } from '@dxos/rpc';
import { type RpcConnection } from '@dxos/websocket-rpc';

import { HostOperationRpcs, type InvokeOperation, makeHostOperationHandlers } from '../operation-rpc.ts';

/** The part of a services provider that the bridge serves, and how the app runs an operation asked for over it. */
export type HostedServices = Pick<ClientServicesProvider, 'rpc'> & { invokeOperation?: InvokeOperation };

class HostRpcs extends RpcGroup.make().merge(ClientServicesRpcs, HostOperationRpcs) {}

/** Serves the app's client services over one connection until it closes. */
export const serveConnection = async (connection: RpcConnection, services: HostedServices): Promise<void> => {
  let current: { rpc: ClientServicesRpc; handlers: Partial<ClientServicesHandlers> } | undefined;
  const clientServices = makeClientServicesHandlers({
    // Read per call because the provider replaces its rpc when the app's worker is replaced.
    services: () => {
      const { rpc } = services;
      if (current?.rpc !== rpc) {
        current = { rpc, handlers: makeHandlersFromRpc(rpc) };
      }
      return current.handlers;
    },
  });
  const server = Rpc.serveOverProtocol(
    layerProtocolRpcPortServer(connection),
    HostRpcs,
    Layer.merge(clientServices, makeHostOperationHandlers(services.invokeOperation)),
    { disableTracing: true, concurrency: 'unbounded' },
  );
  await server.open();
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
