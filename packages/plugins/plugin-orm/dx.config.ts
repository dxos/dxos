//
// Copyright 2026 DXOS.org
//

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';

import { OrmNamespace } from './src/namespace.ts';
import * as OrmCapabilities from './src/types/OrmCapabilities.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: OrmNamespace.key,
    name: 'Sources',
    author: 'DXOS',
    description:
      'Mounts external sources into a space. A plugin describes a source, and the source is attached to each space that holds a connection to it, so that its rows are among the objects of the space.',
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-orm',
    icon: { key: 'ph--plugs-connected--regular', hue: 'teal' },
    spec: 'PLUGIN.mdl',
    tags: ['labs'],
  },
  modules: [
    // Headless: the rows are read by other plugins' views, so this waits for spaces and not for a surface of its own.
    Capability.lazyModule(
      'SpaceMounts',
      {
        requires: [Capabilities.AtomRegistry, ClientCapabilities.Client],
        provides: [OrmCapabilities.Mounted, OrmCapabilities.Complete],
        activatesOn: ClientEvents.SpacesAvailable,
        environments: ['browser', 'tauri'],
      },
      () => import('./src/capabilities/space-mounts.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.pluginAsset({
      pluginId: OrmNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
  ],
});

export const { meta, make } = config;

export default config;
