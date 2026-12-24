//
// Copyright 2026 DXOS.org
//

import { type Plugin } from 'vite';

import { HostRelay } from './relay.ts';

const isFalse = (value?: string) => value === 'false' || value === '0';

/** Whether the dev server offers its app to `dx`; `DX_HOST_BRIDGE=false` opts out. */
export const isHostBridgeEnabled = (env = process.env): boolean => !isFalse(env.DX_HOST_BRIDGE);

/** How to point `dx` at the app served at `url`. */
export const formatInstructions = (url: string): string =>
  [
    '',
    '  ➜  CLI: run dx against this app, on its identity and spaces. Keep it open in a browser, then:',
    '',
    `       export DX_HOST=${url}`,
    '       dx space list',
    '       dx eval --space-id <id> "yield* print((yield* Database.query(Filter.everything()).run).length)"',
    '',
    '     In this repository dx is packages/devtools/cli/bin/dx. Agents: see the composer-cli skill.',
    '',
  ].join('\n');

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

    // With the URLs, so that they are printed again with them (the `u` shortcut) and are not lost above the banner.
    const printUrls = server.printUrls.bind(server);
    server.printUrls = () => {
      printUrls();
      const address = httpServer.address();
      if (typeof address === 'object' && address) {
        const url = `${config.server.https ? 'https' : 'http'}://localhost:${address.port}`;
        config.logger.info(formatInstructions(url));
      }
    };
  },
});
