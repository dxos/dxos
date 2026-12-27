//
// Copyright 2026 DXOS.org
//

import { log } from '@dxos/log';
import { createRpcConnection } from '@dxos/websocket-rpc';

import { type HostedServices, serveInBackground } from './serve.ts';

/** The part of `@tauri-apps/api/core` the bridge uses, passed in so that web builds do not load it. */
export type TauriCore = {
  invoke: (
    command: string,
    args?: Record<string, unknown> | Uint8Array,
    options?: { headers: Record<string, string> },
  ) => Promise<unknown>;
  Channel: new <T>(onmessage: (message: T) => void) => object;
};

export type RegisterTauriHostOptions = {
  services: HostedServices;
  core: TauriCore;
};

/** Header that names the connection a raw `dx_host_send` body belongs to. */
const CONNECTION_HEADER = 'dx-host-connection';

/** Offers the main window's client services to `dx` through the socket the desktop shell listens on. */
export const registerTauriHost = async ({ services, core }: RegisterTauriHostOptions): Promise<void> => {
  const { invoke, Channel } = core;

  const accept = async (id: number) => {
    // Each `invoke` is a request of its own, so only waiting for the last one keeps the messages in order.
    let sending = Promise.resolve<unknown>(undefined);
    const { connection, receive, end } = createRpcConnection({
      send: async (message) => {
        // Copied because the caller may reuse the buffer while the message waits for its turn.
        const body = message.slice();
        const sent = sending.then(() => invoke('dx_host_send', body, { headers: { [CONNECTION_HEADER]: String(id) } }));
        sending = sent.catch(() => {});
        await sent;
      },
      close: () => {
        invoke('dx_host_close', { id }).catch((error) => log.catch(error));
      },
    });

    serveInBackground(connection, services);
    await invoke('dx_host_accept', {
      id,
      onMessage: new Channel<ArrayBuffer | number[]>((data) => {
        const message = new Uint8Array(data);
        // No rpc message is empty, so the shell sends an empty one to mark the end.
        if (message.byteLength === 0) {
          end();
        } else {
          receive(message);
        }
      }),
    });
  };

  await invoke('dx_host_listen', {
    onConnection: new Channel<number>((id) => {
      accept(id).catch((error) => log.warn('host bridge connection not accepted', { error }));
    }),
  });
};
