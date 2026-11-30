//
// Copyright 2025 DXOS.org
//

import type { Plugin } from 'esbuild-wasm';

/**
 * Resolves every bare import to `<url><specifier>.js`, a module of the vendored script runtime.
 */
export const PluginR2VendoredPackages = ({ url }: { url: string }): Plugin => ({
  name: 'r2-vendored-packages',
  setup: (build) => {
    build.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind === 'entry-point') {
        return;
      }

      return {
        // NOTE: Use .js extension for tsdown
        path: new URL(`${args.path}.js`, url).href,
        namespace: 'http-url', // Uses http plugin.
      };
    });
  },
});
