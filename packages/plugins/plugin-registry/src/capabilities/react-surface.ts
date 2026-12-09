//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import { type ComponentProps } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { DisableDependentsAlert } from '#components';
import {
  LoadPluginDialog,
  PluginArticle,
  PublicRegistryArticle,
  RegistrySettingsContainer,
  SpacePluginsSettings,
  SpaceServicesRegistries,
  SpaceServicesSettings,
} from '#containers';
import { LOAD_PLUGIN_DIALOG, type RegistryPluginOptions } from '#types';

import {
  DISABLE_DEPENDENTS_DIALOG,
  SPACE_SERVICES_REGISTRIES_DATA,
  SPACE_SERVICES_TYPE,
  SPACE_SETTINGS_TYPE,
} from '../constants.ts';
import { RegistryNamespace } from '../namespace.ts';
import { RegistryCategoryArticle } from './RegistryCategoryArticle.tsx';

export default Capability.makeModule(({ externalPlugins = true }: RegistryPluginOptions = {}) => {
  const externalPluginSurfaces = externalPlugins
    ? [
        Surface.create({
          id: 'registry',
          filter: AppSurface.literal(AppSurface.Article, 'registry'),
          component: PublicRegistryArticle,
          props: ({ data: { attendableId } }) => ({ contextId: attendableId }),
        }),
        Surface.create({
          id: LOAD_PLUGIN_DIALOG,
          filter: AppSurface.component(AppSurface.Dialog, LOAD_PLUGIN_DIALOG),
          component: LoadPluginDialog,
        }),
        Surface.create({
          id: 'pluginSettings',
          filter: AppSurface.settings(AppSurface.Article, RegistryNamespace.key),
          component: RegistrySettingsContainer,
          props: ({ data: { subject } }) => ({ subject }),
        }),
      ]
    : [];

  return Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      // The plugins panel in a space's settings section: which plugins the space runs, for everyone.
      Surface.create({
        id: 'spaceSettings',
        filter: AppSurface.literal(AppSurface.Article, SPACE_SETTINGS_TYPE),
        component: SpacePluginsSettings,
      }),
      // The services panel in a space's settings section: the registries its agents reach, searched as the space.
      Surface.create({
        id: 'spaceServices',
        filter: AppSurface.literal(AppSurface.Article, SPACE_SERVICES_TYPE),
        component: SpaceServicesSettings,
      }),
      // Its companion: the registries the search reaches.
      Surface.create({
        id: 'spaceServicesRegistries',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, SPACE_SERVICES_REGISTRIES_DATA),
          AppSurface.companion(AppSurface.Article, SPACE_SERVICES_TYPE),
        ),
        component: SpaceServicesRegistries,
      }),
      Surface.create({
        id: 'bundled',
        filter: AppSurface.literal(AppSurface.Article, 'bundled'),
        component: RegistryCategoryArticle,
        props: ({ data: { attendableId } }) => ({ contextId: attendableId, category: 'bundled' }),
      }),
      Surface.create({
        id: 'installed',
        filter: AppSurface.literal(AppSurface.Article, 'installed'),
        component: RegistryCategoryArticle,
        props: ({ data: { attendableId } }) => ({ contextId: attendableId, category: 'installed' }),
      }),
      Surface.create({
        id: 'recommended',
        filter: AppSurface.literal(AppSurface.Article, 'recommended'),
        component: RegistryCategoryArticle,
        props: ({ data: { attendableId } }) => ({ contextId: attendableId, category: 'recommended' }),
      }),
      Surface.create({
        id: 'labs',
        filter: AppSurface.literal(AppSurface.Article, 'labs'),
        component: RegistryCategoryArticle,
        props: ({ data: { attendableId } }) => ({ contextId: attendableId, category: 'labs' }),
      }),
      Surface.create({
        id: 'pluginDetails',
        filter: AppSurface.subject(AppSurface.Article, Plugin.isPlugin),
        component: PluginArticle,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: DISABLE_DEPENDENTS_DIALOG,
        filter: AppSurface.component<ComponentProps<typeof DisableDependentsAlert>>(
          AppSurface.Dialog,
          DISABLE_DEPENDENTS_DIALOG,
        ),
        component: DisableDependentsAlert,
        props: ({ data: { props } }) => ({ ...props }),
      }),
      ...externalPluginSurfaces,
    ]),
  );
});
