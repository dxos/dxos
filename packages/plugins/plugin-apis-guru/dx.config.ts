//
// Copyright 2026 DXOS.org
//

import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';

import { ApisGuruNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: ApisGuruNamespace.key,
    name: 'APIs.guru',
    author: 'DXOS',
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-apis-guru',
    spec: 'PLUGIN.mdl',
    description:
      'Makes the APIs.guru directory of public OpenAPI definitions searchable through the service broker: an agent finds an API by what it does, reads whether it needs a key, and calls its operations with plain JSON.',
    icon: { key: 'ph--plugs-connected--regular', hue: 'teal' },
    tags: ['labs'],
  },
  modules: [
    AppCapability.serviceRegistry(() => import('./src/capabilities/registry.ts', { with: { type: 'module-url' } })),
    AppCapability.pluginAsset({
      pluginId: ApisGuruNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
  ],
});

export const { meta, make } = config;

export default config;
