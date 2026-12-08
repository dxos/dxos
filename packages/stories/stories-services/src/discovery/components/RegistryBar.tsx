//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Typography from '@dxos/react-ui/Typography';

import { formatRegistryCount } from '../format.ts';
import { type RegistryInfo, type ServiceView } from '../types.ts';

const REGISTRY_ICONS: Record<string, string> = {
  'apis.guru': 'ph--brackets-curly--regular',
  'apify.com': 'ph--storefront--regular',
  'registry.modelcontextprotocol.io': 'ph--plugs-connected--regular',
  'composer': 'ph--puzzle-piece--regular',
};

export const registryIcon = (id: string): string => REGISTRY_ICONS[id] ?? 'ph--books--regular';

export type RegistryBarProps = {
  registries: readonly RegistryInfo[];
  services: readonly ServiceView[];
};

/** One card per enabled registry: how many services it holds, and how many of them this session used. */
export const RegistryBar = ({ registries, services }: RegistryBarProps) => (
  <Layout.Flex gap='sm' data-testid='registries'>
    {registries.map((registry) => {
      const used = services.filter((service) => service.registry === registry.id).length;
      return (
        <Card.Root key={registry.id} classNames='w-60' data-testid={`registry-${registry.id}`}>
          <Card.Row
            icon={registryIcon(registry.id)}
            trailing={<Typography.Text mono>{formatRegistryCount(registry)}</Typography.Text>}
          >
            <Typography.Text truncate>{registry.name}</Typography.Text>
          </Card.Row>
          <Card.Row trailing={used > 0 ? <Typography.Text tone='muted'>{used} used</Typography.Text> : undefined}>
            <Typography.Text tone='muted' truncate>
              {registry.site}
            </Typography.Text>
          </Card.Row>
        </Card.Root>
      );
    })}
  </Layout.Flex>
);
