//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Space } from '@dxos/client/echo';

import { ServicesPanel } from '#components';

import { useServicesPage } from '../../hooks/index.ts';
import { useServiceRegistries } from './useServiceRegistries.ts';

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
  const layout = ToolkitHooks.useLayout();
  const { broker, registries } = useServiceRegistries();
  const page = useServicesPage({ broker, space: space.id, registries });
  return <ServicesPanel registries={registries} {...page} compact={layout.mode === 'mobile'} />;
};
