//
// Copyright 2026 DXOS.org
//

import { type Client, type ClientServicesProvider } from '@dxos/client';
import { log } from '@dxos/log';

export type OfferClientServicesOptions = {
  client: Client;
  services: ClientServicesProvider;
  /** The desktop shell listens for `dx` on a unix socket. */
  isDesktopApp: boolean;
  /** The dev server that served this page relays `dx` connections to it. */
  isDevServer: boolean;
};

/** Lets `dx` run against this app when it is started with `DX_HOST`. */
export const offerClientServices = async ({
  client,
  services,
  isDesktopApp,
  isDevServer,
}: OfferClientServicesOptions): Promise<void> => {
  if (!isDesktopApp && !isDevServer) {
    return;
  }

  try {
    await client.waitUntilServicesReady();
    const { registerDevServerHost, registerTauriHost } = await import('@dxos/host-bridge');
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
