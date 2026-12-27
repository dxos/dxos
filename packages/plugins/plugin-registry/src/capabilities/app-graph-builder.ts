//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as SettingsOperation from '@dxos/app-toolkit/SettingsOperation';
import * as Operation from '@dxos/compute/Operation';
import * as GraphNodeMatcher from '@dxos/graph/GraphNodeMatcher';
import { DXN } from '@dxos/keys';
import * as SpaceSchema from '@dxos/plugin-space/SpaceSchema';
import * as Position from '@dxos/util/Position';

import { LOAD_PLUGIN_DIALOG, type RegistryPluginOptions } from '#types';

import { getCategoryPredicate, getPopulatedCategories, getRemotePluginIds } from '../categories.ts';
import {
  SPACE_SERVICES_ID,
  SPACE_SERVICES_REGISTRIES_DATA,
  SPACE_SERVICES_REGISTRIES_VARIANT,
  SPACE_SERVICES_TYPE,
  SPACE_SETTINGS_ID,
  SPACE_SETTINGS_TYPE,
} from '../constants.ts';
import { RegistryNamespace } from '../namespace.ts';
import { PLUGINS_SEGMENT, REGISTRY_ID } from '../paths.ts';

/**
 * Turns a registry catalog entry into a minimal {@link Plugin.Plugin} so it
 * can be attached as the graph node's `data`. The synthesized plugin has no
 * modules and only exists so the article surface can render details for
 * registry plugins that haven't been installed yet.
 */
const toDisplayPlugin = (entry: Plugin.Meta): Plugin.Plugin =>
  ({
    [Plugin.PluginTypeId]: Plugin.PluginTypeId,
    meta: Plugin.makeMeta({
      key: DXN.make(entry.profile.key),
      name: entry.profile.name,
      description: entry.profile.description,
      homePage: entry.profile.homePage,
      source: entry.profile.source,
      screenshots: entry.profile.screenshots,
      tags: entry.profile.tags,
      icon: entry.profile.icon,
      author: entry.profile.author,
    }),
    modules: [],
  }) as Plugin.Plugin;

export default Capability.makeModule(
  Effect.fnUntraced(function* ({ externalPlugins = true }: RegistryPluginOptions = {}) {
    // Hoisted so connector bodies read reactively via `get(...)` instead of a sync
    // `Capability.get`, establishing a dependency that heals once the capability lands.
    const pluginManagerAtom = yield* Capability.atom(Capabilities.PluginManager);

    const extensions = yield* Effect.all([
      // The plugins panel in each space's settings section (spec D-78).
      AppGraphBuilder.createExtension({
        id: 'spaceSettingsPlugins',
        url: { key: SPACE_SETTINGS_ID, kind: 'singleton', path: [SpaceSchema.SETTINGS_SECTION_ID] },
        match: GraphNodeMatcher.whenNodeType(SpaceSchema.SETTINGS_SECTION_TYPE),
        connector: () =>
          Effect.succeed([
            AppNode.makeSettingsPanel({
              id: SPACE_SETTINGS_ID,
              type: SPACE_SETTINGS_TYPE,
              label: ['space-plugins.label', { ns: RegistryNamespace.key }],
              icon: 'ph--squares-four--regular',
              iconHue: 'emerald',
              position: Position.last,
            }),
          ]),
      }),
      // The services panel beside it: the registries a space's agents reach, and a search over them.
      AppGraphBuilder.createExtension({
        id: 'spaceSettingsServices',
        url: { key: SPACE_SERVICES_ID, kind: 'singleton', path: [SpaceSchema.SETTINGS_SECTION_ID] },
        match: GraphNodeMatcher.whenNodeType(SpaceSchema.SETTINGS_SECTION_TYPE),
        connector: () =>
          Effect.succeed([
            AppNode.makeSettingsPanel({
              id: SPACE_SERVICES_ID,
              type: SPACE_SERVICES_TYPE,
              label: ['space-services.label', { ns: RegistryNamespace.key }],
              icon: 'ph--plugs-connected--regular',
              iconHue: 'emerald',
              position: Position.last,
            }),
          ]),
      }),
      // Beside the services panel, the registries its search reaches: what each holds and the credential it calls with.
      AppGraphBuilder.createExtension({
        id: 'spaceServicesRegistries',
        relation: AppNode.companion,
        match: GraphNodeMatcher.whenNodeType(SPACE_SERVICES_TYPE),
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: SPACE_SERVICES_REGISTRIES_VARIANT,
              label: ['services.registries.label', { ns: RegistryNamespace.key }],
              icon: 'ph--books--regular',
              data: SPACE_SERVICES_REGISTRIES_DATA,
              position: Position.first,
            }),
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'openRegistry',
        match: GraphNodeMatcher.whenRoot,
        actions: () =>
          Effect.succeed([
            {
              id: 'openRegistry',
              data: () => Operation.invoke(SettingsOperation.OpenPluginRegistry, {}),
              properties: {
                label: ['open-plugin-registry.label', { ns: RegistryNamespace.key }],
                icon: 'ph--squares-four--regular',
                disposition: 'menu',
              },
            },
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'registry',
        match: GraphNodeMatcher.whenRoot,
        // Breaks the `Position.first` tie with the settings node so the registry pins above it.
        position: Position.first,
        // REGISTRY_ID is a pinned workspace (the URL's workspace anchor), so it carries no key of its
        // own; its category and plugin children are the addressable planks (see `categories`/`plugins`).
        connector: () =>
          Effect.succeed([
            AppGraphNode.make({
              id: REGISTRY_ID,
              type: RegistryNamespace.key,
              properties: {
                label: ['plugin-registry.label', { ns: RegistryNamespace.key }],
                icon: 'ph--squares-four--regular',
                disposition: 'pin-end',
                position: Position.first,
                testId: 'treeView.pluginRegistry',
              },
            }),
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'categories',
        url: { key: 'category', kind: 'item', path: [], workspace: (workspace) => workspace === REGISTRY_ID },
        match: GraphNodeMatcher.whenId(`root/${REGISTRY_ID}`),
        connector: (_node, get) => {
          const [manager] = get(pluginManagerAtom);
          if (!manager) {
            return Effect.succeed([]);
          }
          const plugins = get(manager.plugins);
          const filterContext = {
            core: get(manager.core),
            enabled: get(manager.enabled),
            remoteIds: getRemotePluginIds(),
          };
          const categoryCount = (category: string) => {
            if (category !== 'registry') {
              return plugins.filter(getCategoryPredicate(category, filterContext)).length;
            }
            return externalPlugins ? get(manager.pluginRegistry.plugins).entries.length : 0;
          };

          return Effect.succeed(
            getPopulatedCategories(categoryCount).map(({ id, labelKey, icon, testId, count }) =>
              AppGraphNode.make({
                id,
                type: 'category',
                data: id,
                properties: {
                  label: [labelKey, { ns: RegistryNamespace.key }],
                  icon,
                  testId,
                  count,
                },
              }),
            ),
          );
        },
      }),
      ...(externalPlugins
        ? [
            AppGraphBuilder.createExtension({
              id: 'actions',
              match: GraphNodeMatcher.whenId(`root/${REGISTRY_ID}`),
              actions: () =>
                Effect.succeed([
                  {
                    id: 'loadByUrl',
                    data: Effect.fnUntraced(function* () {
                      yield* Operation.invoke(LayoutOperation.UpdateDialog, {
                        subject: LOAD_PLUGIN_DIALOG,
                        state: true,
                      });
                    }),
                    properties: {
                      label: ['load-by-url.label', { ns: RegistryNamespace.key }],
                      icon: 'ph--cloud-arrow-down--regular',
                      disposition: 'list-item-primary',
                    },
                  },
                ]),
            }),
          ]
        : []),
      AppGraphBuilder.createExtension({
        id: 'plugins',
        url: { key: 'registry', kind: 'item', path: [PLUGINS_SEGMENT] },
        match: GraphNodeMatcher.whenId(`root/${REGISTRY_ID}`),
        connector: (_node, get) => {
          const [manager] = get(pluginManagerAtom);
          if (!manager) {
            return Effect.succeed([]);
          }
          // Through the atom, so a plugin loaded after startup (by URL) gets its detail node at once
          // rather than after a reload.
          const plugins = get(manager.plugins);
          const installedIds = new Set(plugins.map((plugin) => plugin.meta.profile.key));

          const installedNodes = plugins.map((plugin) =>
            AppGraphNode.make({
              id: plugin.meta.profile.key,
              type: 'org.dxos.plugin',
              data: plugin,
              properties: {
                label: plugin.meta.profile.name ?? plugin.meta.profile.key,
                icon: plugin.meta.profile.icon?.key ?? 'ph--circle--regular',
                disposition: 'hidden',
              },
            }),
          );

          const registryEntries = externalPlugins ? get(manager.pluginRegistry.plugins).entries : [];
          const registryNodes = registryEntries
            // `profile.key` is the bare NSID on both sides; comparing against a `dxn:`-prefixed
            // URI here would never match and would duplicate every installed plugin's node.
            .filter((entry) => !installedIds.has(entry.profile.key))
            .map((entry) => {
              const plugin = toDisplayPlugin(entry);
              return AppGraphNode.make({
                id: plugin.meta.profile.key,
                type: 'org.dxos.plugin',
                data: plugin,
                properties: {
                  label: plugin.meta.profile.name ?? plugin.meta.profile.key,
                  icon: plugin.meta.profile.icon?.key ?? 'ph--circle--regular',
                  disposition: 'hidden',
                },
              });
            });

          // Under their own hidden node, so a plugin's id can never be mistaken for a category's.
          return Effect.succeed([
            AppGraphNode.make({
              id: PLUGINS_SEGMENT,
              type: `${RegistryNamespace.key}.plugins`,
              properties: { disposition: 'hidden' },
              nodes: [...installedNodes, ...registryNodes],
            }),
          ]);
        },
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
