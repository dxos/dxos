//
// Copyright 2026 DXOS.org
//

import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';

import { ApifyNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: ApifyNamespace.key,
    name: 'Apify',
    author: 'DXOS',
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-apify',
    spec: 'PLUGIN.mdl',
    description:
      'Makes the actors of the Apify Store searchable through the service broker, each stating its price, so an agent can choose one that fits a budget. Runs are billed to the Apify account whose access token is stored in the space.',
    icon: { key: 'ph--storefront--regular', hue: 'green' },
    tags: ['labs'],
  },
  modules: [
    AppCapability.serviceRegistry(() => import('./src/capabilities/registry.ts', { with: { type: 'module-url' } })),
    AppCapability.pluginAsset({
      pluginId: ApifyNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
  ],
});

export const { meta, make } = config;

export default config;
