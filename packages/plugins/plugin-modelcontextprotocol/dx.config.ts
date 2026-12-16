//
// Copyright 2026 DXOS.org
//

import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';

import { ModelContextProtocolNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: ModelContextProtocolNamespace.key,
    name: 'MCP Registry (modelcontextprotocol.io)',
    author: 'DXOS',
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-modelcontextprotocol',
    spec: 'PLUGIN.mdl',
    description:
      'Makes the remote servers of the official MCP registry (registry.modelcontextprotocol.io) searchable through the service broker: an agent finds a server by what it does and calls its tools with plain JSON. Tool output is third-party data.',
    icon: { key: 'ph--plugs--regular', hue: 'violet' },
    tags: ['labs'],
  },
  modules: [
    AppCapability.serviceRegistry(() => import('./src/capabilities/registry.ts', { with: { type: 'module-url' } })),
    AppCapability.pluginAsset({
      pluginId: ModelContextProtocolNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
  ],
});

export const { meta, make } = config;

export default config;
