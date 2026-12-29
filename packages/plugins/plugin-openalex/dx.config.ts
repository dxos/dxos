//
// Copyright 2026 DXOS.org
//

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import * as ConnectorEvents from '@dxos/plugin-connector/ConnectorEvents';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';

import { OpenAlexNamespace } from './src/namespace.ts';
import type * as OpenAlexCapabilities from './src/types/OpenAlexCapabilities.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig<OpenAlexCapabilities.PluginOptions> =
  Plugin.config<OpenAlexCapabilities.PluginOptions>({
    plugin: {
      key: OpenAlexNamespace.key,
      name: 'OpenAlex',
      author: 'DXOS',
      description:
        'Shows the OpenAlex catalog of research in a space that has an OpenAlex connection: institutions, authors and works appear as organizations, people and publications, read from the service as you browse.',
      source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-openalex',
      icon: { key: 'ph--books--regular', hue: 'teal' },
      spec: 'PLUGIN.mdl',
      tags: ['labs', 'connector'],
      dependsOn: ['org.dxos.plugin.orm'],
    },
    modules: [
      AppCapability.schema(() => import('./src/capabilities/schema.ts', { with: { type: 'module-url' } })),
      Capability.lazyModule(
        'Connector',
        { provides: [ConnectorSpec.Connector], activatesOn: ConnectorEvents.Start },
        () => import('./src/capabilities/connector.ts', { with: { type: 'module-url' } }),
      ),
      Capability.lazyModule(
        'MountSource',
        { provides: [OrmCapabilities.Source], activatesOn: ClientEvents.SpacesAvailable },
        () => import('./src/capabilities/mount-source.ts', { with: { type: 'module-url' } }),
      ),
      AppCapability.skillDefinition(
        () => import('./src/capabilities/skill-definition.ts', { with: { type: 'module-url' } }),
      ),
      AppCapability.surface(() => import('./src/capabilities/react-surface.ts', { with: { type: 'module-url' } }), {
        roles: [AppSurface.Article],
      }),
      AppCapability.translations(() => import('./src/translations.ts', { with: { type: 'module-url' } })),
      AppCapability.pluginAsset({
        pluginId: OpenAlexNamespace.key,
        path: 'PLUGIN.mdl',
        content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
        mimeType: 'application/x-mdl',
      }),
    ],
  });

export const { meta, make } = config;

export default config;
