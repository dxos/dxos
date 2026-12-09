//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Typography from '@dxos/react-ui/Typography';
import { ACCENT_HUES } from '@dxos/ui-theme';

import { RegistryNamespace } from '../../namespace.ts';
import { type CredentialState, type RegistryRow, formatCount } from '../../services.ts';

export type ServiceRegistriesProps = {
  /** Every source a search reaches, the app's own providers included. */
  registries: readonly RegistryRow[];
  /** Whether the space holds the credential each registry that reads one calls with, by `AccessToken` source. */
  credentials?: Readonly<Record<string, CredentialState>>;
};

/**
 * The sources a space's search reaches, as the Services page's companion: each registry's name, site and the plugin
 * that added it as the plugin registry's cards, whether it answered with its size, and whether the space holds the credential it calls with.
 */
export const ServiceRegistries = ({ registries, credentials = {} }: ServiceRegistriesProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  return (
    <Panel.Root data-testid='services.registries'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{t('services.registries.label')}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <Layout.Container gutter='md' padBlock>
              <Layout.Flex column gap='md' role='list' aria-label={t('services.registries.label')}>
                {registries.map((registry) => (
                  <RegistryItem
                    key={registry.id}
                    registry={registry}
                    credential={registry.credential ? credentials[registry.credential] : undefined}
                  />
                ))}
              </Layout.Flex>
            </Layout.Container>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

ServiceRegistries.displayName = 'ServiceRegistries';

const RegistryItem = ({ registry, credential }: { registry: RegistryRow; credential?: CredentialState }) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  // A plugin's hue is a free string; only a palette hue reaches the icon.
  const hue = ACCENT_HUES.find((candidate) => candidate === registry.hue);
  const titleId = `services.registry.${registry.id}.title`;
  const description = [registry.site, registry.plugin && t('services.registry.plugin', { plugin: registry.plugin })]
    .filter(Boolean)
    .join(' · ');
  const showCredential = registry.credential !== undefined && credential !== undefined;
  return (
    <Card.Root role='listitem' aria-labelledby={titleId} data-testid={`services.registry.${registry.id}`}>
      <Card.Tile icon={registry.icon ?? 'ph--database--regular'} hue={hue} />
      <Card.Body>
        <Card.Header>
          <Card.Title id={titleId} truncate>
            {registry.name}
          </Card.Title>
          {registry.count !== undefined && (
            <Tag.Tag hue='neutral' data-testid='services.registry.count'>
              {t('services.registry.count.label', {
                // A lower bound reads as plural whatever its number.
                count: registry.exact === false ? 2 : registry.count,
                size: formatCount(registry.count, registry.exact),
              })}
            </Tag.Tag>
          )}
          {showCredential && (
            <Tag.Tag
              hue={credential === 'present' ? 'green' : credential === 'missing' ? 'amber' : 'neutral'}
              title={t(`services.credential.${credential}.message`, { source: registry.credential })}
              data-testid='services.registry.credential'
              data-state={credential}
            >
              {t(`services.registry.credential.${credential}.label`)}
            </Tag.Tag>
          )}
          {registry.error && (
            <Icon.Icon
              icon='ph--warning-circle--regular'
              valence='error'
              label={t('services.registry.unanswered.label')}
            />
          )}
        </Card.Header>
        {description && (
          <Typography.Text tone='muted' lines={2}>
            {description}
          </Typography.Text>
        )}
        {registry.error && (
          <Typography.Text tone='muted' data-testid='services.registry.error'>
            {t('services.registry.error.message', { error: registry.error })}
          </Typography.Text>
        )}
      </Card.Body>
    </Card.Root>
  );
};
