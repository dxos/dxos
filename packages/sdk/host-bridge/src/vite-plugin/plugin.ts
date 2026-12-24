//
// Copyright 2026 DXOS.org
//

import { type Plugin } from 'vite';

import { HostRelay } from './relay.ts';

const isFalse = (value?: string) => value === 'false' || value === '0';

/** Whether the dev server offers its app to `dx`; `DX_HOST_BRIDGE=false` opts out. */
export const isHostBridgeEnabled = (env = process.env): boolean => !isFalse(env.DX_HOST_BRIDGE);

/** Lets `DX_HOST=<dev server URL> dx …` run against the app open in the browser. */
export const HostBridgePlugin = (): Plugin => ({
  name: 'dxos-host-bridge',
  apply: 'serve',
  configureServer(server) {
    const { httpServer, config } = server;
    if (!httpServer || !isHostBridgeEnabled()) {
      return;
    }

    const relay = new HostRelay({
      // Rebinding cannot present a certificate for its name, which is also why Vite skips the check on HTTPS.
      allowedHosts: config.server.https ? true : config.server.allowedHosts,
    });
    httpServer.on('upgrade', relay.handleUpgrade);
    httpServer.once('close', () => relay.close());
    httpServer.once('listening', () => {
      const address = httpServer.address();
      if (typeof address === 'object' && address) {
        const protocol = config.server.https ? 'https' : 'http';
        config.logger.info(`  ➜  CLI:     DX_HOST=${protocol}://localhost:${address.port} dx`);
      }
    });
  },
});
