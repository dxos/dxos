//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Space } from '@dxos/client/echo';

import { ServiceRegistries } from '#components';

import { useCredentials } from '../../hooks/index.ts';
import { useServiceRegistries } from '../SpaceServicesSettings/useServiceRegistries.ts';

/** The Services page's companion: the registries a space's search reaches, and the credentials they call with. */
export const SpaceServicesRegistries = () => {
  const space = ToolkitHooks.useActiveSpace();
  if (!space) {
    return null;
  }

  return <Registries space={space} />;
};

SpaceServicesRegistries.displayName = 'SpaceServicesRegistries';

const Registries = ({ space }: { space: Space }) => {
  const { broker, registries } = useServiceRegistries();
  const sources = useMemo(
    () => registries.flatMap((registry) => (registry.credential !== undefined ? [registry.credential] : [])),
    [registries],
  );
  const credentials = useCredentials({ broker, space: space.id, sources });
  return <ServiceRegistries registries={registries} credentials={credentials} />;
};
