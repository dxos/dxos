//
// Copyright 2026 DXOS.org
//

import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';

import { CloudflareAiNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: CloudflareAiNamespace.key,
    name: 'Cloudflare AI',
    author: 'DXOS',
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-cloudflare-ai',
    spec: 'PLUGIN.mdl',
    description:
      "Offers the text-to-video models of Cloudflare's AI catalog as discoverable services: one video generator per model, each stating its price per second, so an agent can choose one that fits a budget. Runs are billed to the Cloudflare account connected through the Cloudflare plugin.",
    icon: { key: 'ph--cloud--regular', hue: 'orange' },
    dependsOn: ['org.dxos.plugin.studio', 'org.dxos.plugin.cloudflare'],
    tags: ['labs'],
  },
  modules: [
    AppCapability.serviceProvider(
      () => import('./src/capabilities/video-generators.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.pluginAsset({
      pluginId: CloudflareAiNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
  ],
});

export const { meta, make } = config;

export default config;
