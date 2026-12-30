//
// Copyright 2026 DXOS.org
//

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapability from '@dxos/app-toolkit/AppCapability';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import * as ProjectCapabilities from '@dxos/plugin-projects/ProjectCapabilities';
import * as ProjectsEvents from '@dxos/plugin-projects/ProjectsEvents';
import { trim } from '@dxos/util';

import { CodingCapabilities } from '#types';

import { CodingNamespace } from './src/namespace.ts';

// Annotated: the capability modules import `meta` from here, so inferring it would be circular.
const config: Plugin.PluginConfig = Plugin.config({
  plugin: {
    key: CodingNamespace.key,
    name: 'Coding',
    author: 'DXOS',
    description: trim`
      Gives a project, or a single chat, a folder on this computer for its agents to work in, and has them follow the
      instructions and skills of the repository there.
    `,
    source: 'https://github.com/dxos/dxos/tree/main/packages/plugins/plugin-coding',
    icon: { key: 'ph--folder-simple--regular', hue: 'amber' },
    spec: 'PLUGIN.mdl',
    tags: ['labs'],
    dependsOn: ['org.dxos.plugin.assistant', 'org.dxos.plugin.projects'],
  },
  modules: [
    // The desktop app; a dev server's page has them from the dev shell.
    Capability.lazyModule(
      'LocalFolders',
      { provides: [CodingCapabilities.LocalFolders], activatesOn: ActivationEvents.Startup, environments: ['tauri'] },
      () => import('./src/capabilities/local-folders.ts', { with: { type: 'module-url' } }),
    ),
    // Folders chosen before projects carried their own are copied onto the projects as each space loads.
    // `SchemaRegistered` pulls the idle-gated type registration ahead of it: the spaces load first on a cold boot.
    Capability.lazyModule(
      'MigrateProjectFolders',
      {
        requires: [
          Capabilities.AtomRegistry,
          ClientCapabilities.Client,
          ClientCapabilities.SchemaRegistered,
          CodingCapabilities.State,
        ],
        provides: [],
        activatesOn: ClientEvents.SpacesAvailable,
        environments: ['browser', 'node', 'tauri'],
      },
      () => import('./src/capabilities/migrate-project-folders.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.operationHandler(
      () => import('./src/capabilities/operation-handler.ts', { with: { type: 'module-url' } }),
      { activatesOn: ActivationEvents.Idle },
    ),
    AppCapability.pluginAsset({
      pluginId: CodingNamespace.key,
      path: 'PLUGIN.mdl',
      content: () => import('./PLUGIN.mdl?raw', { with: { type: 'module-url' } }),
      mimeType: 'application/x-mdl',
    }),
    Capability.lazyModule(
      'ProjectConfig',
      {
        requires: [CodingCapabilities.State],
        provides: [ProjectCapabilities.ConfigGroup],
        activatesOn: ProjectsEvents.Start,
      },
      () => import('./src/capabilities/project-config.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'Repository',
      // An EDGE worker has no machine with a folder on it.
      {
        provides: [AssistantCapabilities.HarnessExtension, AssistantCapabilities.DefaultSkill],
        activatesOn: ActivationEvents.Startup,
        environments: ['browser', 'node', 'tauri'],
      },
      () => import('./src/capabilities/repository.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'SessionAspect',
      { provides: [AssistantCapabilities.SessionAspect], activatesOn: ActivationEvents.Startup },
      () => import('./src/capabilities/session-aspect.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.skillDefinition(
      () => import('./src/capabilities/skill-definition.ts', { with: { type: 'module-url' } }),
    ),
    Capability.lazyModule(
      'State',
      { provides: [CodingCapabilities.State], activatesOn: ActivationEvents.Startup },
      () => import('./src/capabilities/state.ts', { with: { type: 'module-url' } }),
    ),
    AppCapability.surface(() => import('./src/capabilities/react-surface.ts', { with: { type: 'module-url' } }), {
      roles: [AppSurface.ObjectProperties],
    }),
    AppCapability.translations(() => import('./src/translations.ts', { with: { type: 'module-url' } })),
  ],
});

export const { meta, make } = config;

export default config;
