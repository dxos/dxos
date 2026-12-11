//
// Copyright 2026 DXOS.org
//

import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';

import { YahooNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: YahooNamespace.key,
    name: 'Yahoo Finance',
    author: 'DXOS',
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-yahoo',
    spec: 'PLUGIN.mdl',
    description:
      "Provides the finance plugin's price source from Yahoo Finance's keyless chart endpoint: an instrument's closing prices over a year, five or ten years, or its whole history. Also feeds daily bars into the finance research pipeline.",
    icon: { key: 'ph--chart-line--regular', hue: 'violet' },
    tags: ['labs'],
  },
  modules: [
    AppCapability.serviceProvider(() => import('./src/capabilities/price-source.ts', { with: { type: 'module-url' } })),
    AppCapability.pluginAsset({
      pluginId: YahooNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
    AppCapability.translations(() => import('./src/translations.ts', { with: { type: 'module-url' } })),
  ],
});

export const { meta, make } = config;

export default config;
