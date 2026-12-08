//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Tag from '@dxos/react-ui/Tag';
import * as Typography from '@dxos/react-ui/Typography';
import { ACCENT_HUES } from '@dxos/ui-theme';

import { RegistryNamespace } from '../../namespace.ts';
import { type RegistryRow, formatCount } from '../../services.ts';

export type RegistryCardProps = {
  registry: RegistryRow;
};

/** One source of services: its name, where it lives, how many services it holds, and the plugin that added it. */
export const RegistryCard = ({ registry }: RegistryCardProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const titleId = `registry-${registry.id}-title`;
  // A plugin's hue is a free string; only a palette hue reaches the tile.
  const hue = ACCENT_HUES.find((candidate) => candidate === registry.hue);
  return (
    <Card.Root role='listitem' aria-labelledby={titleId} data-testid={`services.registry.${registry.id}`}>
      <Card.Tile icon={registry.icon} hue={hue} />
      <Card.Body>
        <Card.Header>
          <Card.Title id={titleId} truncate>
            {registry.name}
          </Card.Title>
          {registry.count !== undefined && (
            <Typography.Text mono tone='muted' data-testid='services.registry.count'>
              {formatCount(registry.count, registry.exact)}
            </Typography.Text>
          )}
        </Card.Header>
        <Card.Row>
          <Typography.Text tone='muted' truncate>
            {registry.site}
          </Typography.Text>
        </Card.Row>
        {registry.error && (
          <Card.Row>
            <Typography.Text tone='muted' lines={2} classNames='text-error-text'>
              {registry.error}
            </Typography.Text>
          </Card.Row>
        )}
        {registry.plugin && (
          <Card.Row>
            <Tag.Tag hue='indigo' title={t('services.registry.plugin.label')}>
              {registry.plugin}
            </Tag.Tag>
          </Card.Row>
        )}
      </Card.Body>
    </Card.Root>
  );
};

RegistryCard.displayName = 'RegistryCard';
