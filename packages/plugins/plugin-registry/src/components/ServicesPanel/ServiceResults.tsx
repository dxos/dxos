//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Listbox } from '@dxos/react-ui-list';
import * as Banner from '@dxos/react-ui/Banner';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';

import { RegistryNamespace } from '../../namespace.ts';
import { type RegistryRow, type ResultGroup, type ServiceView, needsCredential } from '../../services.ts';

export type ServiceResultsProps = {
  groups: readonly ResultGroup[];
  registries: readonly RegistryRow[];
  /** Key of the selected listing. */
  selected?: string;
  onSelect: (key: string | undefined) => void;
};

/**
 * What a search found, one group per source in the order the registries are listed, and a banner for each source that
 * could not answer.
 */
export const ServiceResults = ({ groups, registries, selected, onSelect }: ServiceResultsProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const found = useMemo(() => groups.filter((group) => group.services.length > 0), [groups]);
  const items = useMemo(
    () =>
      found.flatMap((group) => {
        const icon = registries.find((row) => row.id === group.registry)?.icon ?? 'ph--plug--regular';
        return group.services.map((service) => ({
          value: service.key,
          label: service.title,
          icon,
          description: service.key,
        }));
      }),
    [found, registries],
  );

  return (
    <Layout.Flex column gap='md'>
      {groups
        .filter((group) => group.error !== undefined)
        .map((group) => (
          <Banner.Root key={group.registry} valence='error' data-testid={`services.error.${group.registry}`}>
            <Banner.Title>{t('services.error.title', { registry: group.name })}</Banner.Title>
            <Banner.Body>{group.error}</Banner.Body>
          </Banner.Root>
        ))}
      <Listbox.Root items={items} value={selected} onValueChange={onSelect} onDeselect={() => onSelect(undefined)}>
        <Listbox.Content aria-label={t('services.results.label')} data-testid='services.results'>
          {found.map((group) => (
            <Listbox.ItemGroup key={group.registry} data-testid={`services.group.${group.registry}`}>
              <Listbox.ItemGroupLabel>
                {t('services.group.label', { registry: group.name, count: group.services.length })}
              </Listbox.ItemGroupLabel>
              {group.services.map((service) => (
                <ServiceRow key={service.key} service={service} />
              ))}
            </Listbox.ItemGroup>
          ))}
          <Listbox.Empty>{t('services.results.empty.message')}</Listbox.Empty>
        </Listbox.Content>
      </Listbox.Root>
    </Layout.Flex>
  );
};

ServiceResults.displayName = 'ServiceResults';

const MAX_METHODS = 4;

/** A listing: its title, its key and methods under it, and what a call costs and needs at the end. */
const ServiceRow = ({ service }: { service: ServiceView }) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const methods = service.methods.map((method) => method.name);
  const shown = methods.slice(0, MAX_METHODS).join(', ');
  const more = methods.length > MAX_METHODS ? ` +${methods.length - MAX_METHODS}` : '';
  return (
    <Listbox.Item id={service.key} data-testid={`services.result.${service.key}`}>
      <Listbox.ItemIcon />
      <Listbox.ItemText />
      <Listbox.ItemDescription>
        <span className='font-mono'>{service.key}</span>
        {methods.length > 0 && (
          <span className='font-mono text-fg-subtle'>
            {' · '}
            {shown}
            {more}
          </span>
        )}
      </Listbox.ItemDescription>
      <Layout.Flex gap='xs' align='center'>
        {service.price && <Tag.Tag hue='amber'>{service.price}</Tag.Tag>}
        {needsCredential(service) && (
          <Tag.Tag hue='neutral' title={t('services.auth.label')}>
            {authLabel(service.auth, t)}
          </Tag.Tag>
        )}
      </Layout.Flex>
    </Listbox.Item>
  );
};

/** How a listing authenticates, in words. */
export const authLabel = (auth: string | undefined, t: (key: string) => string): string =>
  auth === 'apiKey'
    ? t('services.auth.api-key.label')
    : auth === 'none' || auth === undefined
      ? t('services.auth.none.label')
      : auth;
