//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Typography from '@dxos/react-ui/Typography';

import { formatCount } from '../format.ts';
import { type RegistryInfo, type ServiceView } from '../types.ts';

const REGISTRY_ICONS: Record<string, string> = {
  'apis.guru': 'ph--brackets-curly--regular',
  'registry.modelcontextprotocol.io': 'ph--plugs-connected--regular',
  'apify.com': 'ph--storefront--regular',
  'composer': 'ph--puzzle-piece--regular',
};

export const registryIcon = (id: string): string => REGISTRY_ICONS[id] ?? 'ph--books--regular';

export type RegistryBarProps = {
  registries: readonly RegistryInfo[];
  services: readonly ServiceView[];
};

const REGISTRY_ORDER = Object.keys(REGISTRY_ICONS);

// Registries report their size in whatever order they answer, so the cards keep a fixed order instead of shuffling.
const rank = (registry: RegistryInfo) => {
  const index = REGISTRY_ORDER.indexOf(registry.id);
  return index === -1 ? REGISTRY_ORDER.length : index;
};

/** One card per enabled registry: how many services it states it holds, and how many of them this session used. */
export const RegistryBar = ({ registries, services }: RegistryBarProps) => (
  <Layout.Flex gap='sm' data-testid='registries'>
    {registries
      .toSorted((left, right) => rank(left) - rank(right))
      .map((registry) => {
        const used = services.filter((service) => service.registry === registry.id).length;
        return (
          <Card.Root key={registry.id} classNames='flex-1 min-w-0' data-testid={`registry-${registry.id}`}>
            <Card.Row
              icon={registryIcon(registry.id)}
              trailing={
                registry.count !== undefined ? (
                  <Typography.Text mono data-testid='registry-count'>
                    {formatCount(registry.count)}
                  </Typography.Text>
                ) : undefined
              }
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
