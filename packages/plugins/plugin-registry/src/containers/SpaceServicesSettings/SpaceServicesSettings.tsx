//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useMemo, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Space } from '@dxos/client/echo';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { ServicesPanel } from '#components';

import { type RegistrySource, useCredential, useRegistryRows, useServiceSearch } from '../../hooks/index.ts';
import { RegistryNamespace } from '../../namespace.ts';
import { groupResults, needsCredential } from '../../services.ts';

/**
 * The services a space's agents can reach, and a search over them.
 *
 * Reached from the space's settings section, so the space comes from context rather than surface data.
 */
export const SpaceServicesSettings = () => {
  const space = ToolkitHooks.useActiveSpace();
  if (!space) {
    return null;
  }

  return <ServicesSettings space={space} />;
};

SpaceServicesSettings.displayName = 'SpaceServicesSettings';

const ServicesSettings = ({ space }: { space: Space }) => {
  const { t } = UiHooks.useTranslation(RegistryNamespace.key);
  const layout = ToolkitHooks.useLayout();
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

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string>();
  const { searching, result } = useServiceSearch({ broker, space: space.id, text: query });
  const groups = useMemo(() => (result ? groupResults(result, registries) : undefined), [result, registries]);
  const service = groups?.flatMap((group) => group.services).find((candidate) => candidate.key === selected);
  // A registry reads the token it calls with from the space's credentials under its own id.
  const credential = useCredential({
    broker,
    space: space.id,
    source: service && needsCredential(service) ? service.registry : undefined,
  });

  return (
    <ServicesPanel
      registries={registries}
      query={query}
      onQueryChange={setQuery}
      searching={searching}
      groups={groups}
      selected={selected}
      onSelect={setSelected}
      credential={credential}
      compact={layout.mode === 'mobile'}
    />
  );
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
