//
// Copyright 2026 DXOS.org
//

import type * as Devtools from '@dxos/app-framework/Devtools';
import { type Client, type ClientServicesProvider } from '@dxos/client';
import { type HostedServices } from '@dxos/host-bridge';
import { SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';

/**
 * What `dx` may run in the app: any local process can connect, so it gets no other operation. Named by key, as this
 * module loads before the plugins do.
 */
const HOSTED_OPERATIONS: ReadonlySet<string> = new Set(['org.dxos.operation.assistant.sendToSession']);

export type OfferClientServicesOptions = {
  client: Client;
  services: ClientServicesProvider;
  /** Runs operations once the app's plugins have started. */
  composer: Devtools.ComposerDevtools;
  /** The desktop shell listens for `dx` on a unix socket. */
  isDesktopApp: boolean;
  /** The dev server that served this page relays `dx` connections to it. */
  isDevServer: boolean;
};

/** Lets `dx` run against this app when it is started with `DX_HOST`. */
export const offerClientServices = async ({
  client,
  services: provider,
  composer,
  isDesktopApp,
  isDevServer,
}: OfferClientServicesOptions): Promise<void> => {
  if (!isDesktopApp && !isDevServer) {
    return;
  }

  try {
    await client.waitUntilServicesReady();
    const { registerDevServerHost, registerTauriHost } = await import('@dxos/host-bridge');
    const services: HostedServices = {
      // Read per call, as the provider replaces it with the app's worker.
      get rpc() {
        return provider.rpc;
      },
      invokeOperation: async (key, input, { spaceId }) => {
        if (!HOSTED_OPERATIONS.has(key)) {
          throw new Error(`Not an operation that dx may run: ${key}`);
        }
        if (!composer.invoke) {
          throw new Error(`Composer is still starting, and cannot run ${key} yet.`);
        }
        if (spaceId !== undefined && !SpaceId.isValid(spaceId)) {
          throw new Error(`Not a space id: ${spaceId}`);
        }
        return composer.invoke(key, input, { spaceId });
      },
    };
    if (isDevServer) {
      registerDevServerHost({ services });
    }
    if (isDesktopApp) {
      await registerTauriHost({ services, core: await import('@tauri-apps/api/core') });
    }
  } catch (error) {
    log.warn('client services not offered to dx', { error });
  }
};
