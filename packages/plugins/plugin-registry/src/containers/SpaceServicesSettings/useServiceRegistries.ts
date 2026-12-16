//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { useMemo } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { type RegistrySource, useRegistryRows } from '../../hooks/index.ts';
import { RegistryNamespace } from '../../namespace.ts';
import { type RegistryRow } from '../../services.ts';

/** The app's broker and one row per source it searches, read from the enabled plugins' capabilities. */
export const useServiceRegistries = (): {
  broker?: ServiceBroker.ServiceBroker;
  registries: RegistryRow[];
} => {
  const { t } = UiHooks.useTranslation(RegistryNamespace.key);
  const broker = Hooks.useOptionalCapability(Capabilities.ServiceBroker);
  const sources = useRegistrySources();
  const composer = useMemo(
    () => ({
      name: t('services.composer.name'),
      site: t('services.composer.site'),
      icon: 'ph--squares-four--regular',
      hue: 'emerald',
    }),
    [t],
  );
  const registries = useRegistryRows({ sources, broker, composer });
  return { broker, registries };
};

/** Every contributed registry, with the enabled plugin whose module contributed it. */
const useRegistrySources = (): RegistrySource[] => {
  const manager = PluginManagerProvider.usePluginManager();
  const byModule = useAtomValue(manager.capabilities.atomByModule(Capabilities.ServiceRegistry));
  const plugins = useAtomValue(manager.plugins);
  return useMemo(
    () =>
      Object.entries(byModule).flatMap(([moduleId, registries]) => {
        const profile = plugins.find((plugin) => plugin.modules.some((module) => module.id === moduleId))?.meta.profile;
        return registries.map((registry) => ({
          registry,
          ...(profile
            ? { plugin: { name: profile.name ?? profile.key, icon: profile.icon?.key, hue: profile.icon?.hue } }
            : {}),
        }));
      }),
    [byModule, plugins],
  );
};
