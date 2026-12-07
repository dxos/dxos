//
// Copyright 2026 DXOS.org
//

import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import { trim } from '@dxos/util';

import { ViewportNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: ViewportNamespace.key,
    name: 'Viewport',
    author: 'DXOS',
    description: trim`
      Lets the assistant see what the user sees. A Viewport skill gives the agent three read-only
      tools: the planks and surfaces visible right now (with the object each shows), the app graph
      behind them (nodes, children and the actions the UI offers), and a PNG screenshot of one
      visible surface that the model can look at.

      The tools are backed by a service only the browser window provides, so they work only while
      the agent runs inside the user's app — never on the server, in a sandbox or in the background.
    `,
    icon: { key: 'ph--eye--regular', hue: 'sky' },
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-viewport',
    spec: 'PLUGIN.mdl',
    tags: ['labs', 'assistant'],
  },
  modules: [
    AppCapability.operationHandler(
      () => import('./src/capabilities/operation-handler.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.pluginAsset({
      pluginId: ViewportNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
    /** Only the window the user looks at can answer what is on it. */
    AppCapability.serviceProvider(
      () => import('./src/capabilities/viewport-service.ts', { with: { type: 'module-url' } }),
      {
        name: 'ViewportService',
        environments: ['browser', 'tauri'],
      },
    ),
    AppCapability.skillDefinition(
      () => import('./src/capabilities/skill-definition.ts', { with: { type: 'module-url' } }),
    ),
  ],
});

export const { meta, make } = config;

export default config;
