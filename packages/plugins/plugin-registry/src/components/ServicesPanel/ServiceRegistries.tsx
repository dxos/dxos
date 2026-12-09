//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Listbox } from '@dxos/react-ui-list';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';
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
 * that added it, whether it answered with its size, and whether the space holds the credential it calls with.
 */
export const ServiceRegistries = ({ registries, credentials = {} }: ServiceRegistriesProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  return (
    <Panel.Root data-testid='services.registries'>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <Listbox.Root
              items={registries.map((registry) => ({
                value: registry.id,
                label: registry.name,
                icon: registry.icon,
                description: [
                  registry.site,
                  registry.plugin && t('services.registry.plugin', { plugin: registry.plugin }),
                ]
                  .filter(Boolean)
                  .join(' · '),
              }))}
            >
              <Listbox.Content aria-label={t('services.registries.label')}>
                <Listbox.ItemGroup>
                  <Listbox.ItemGroupLabel>{t('services.registries.label')}</Listbox.ItemGroupLabel>
                  {registries.map((registry) => (
                    <RegistryItem
                      key={registry.id}
                      registry={registry}
                      credential={registry.credential ? credentials[registry.credential] : undefined}
                    />
                  ))}
                </Listbox.ItemGroup>
              </Listbox.Content>
            </Listbox.Root>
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
  return (
    <Listbox.Item id={registry.id} data-testid={`services.registry.${registry.id}`}>
      <Listbox.ItemIcon hue={hue} />
      <Listbox.ItemText />
      {registry.error ? (
        <Listbox.ItemDescription data-testid='services.registry.error'>
          {t('services.registry.error.message', { error: registry.error })}
        </Listbox.ItemDescription>
      ) : (
        <Listbox.ItemDescription />
      )}
      {registry.credential !== undefined && credential !== undefined && (
        <Tag.Tag
          hue={credential === 'present' ? 'green' : credential === 'missing' ? 'amber' : 'neutral'}
          title={t(`services.credential.${credential}.message`, { source: registry.credential })}
          data-testid='services.registry.credential'
          data-state={credential}
        >
          {t(`services.registry.credential.${credential}.label`)}
        </Tag.Tag>
      )}
      {registry.error ? (
        <Icon.Icon icon='ph--warning-circle--regular' valence='error' label={t('services.registry.unanswered.label')} />
      ) : registry.count !== undefined ? (
        <Tag.Tag hue='neutral' data-testid='services.registry.count'>
          {formatCount(registry.count, registry.exact)}
        </Tag.Tag>
      ) : (
        <Tag.Tag hue='neutral' title={t('services.registry.unsized.message')}>
          {t('services.registry.unsized.label')}
        </Tag.Tag>
      )}
    </Listbox.Item>
  );
};
