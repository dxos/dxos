//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import * as Tag from '@dxos/react-ui/Tag';
import * as Typography from '@dxos/react-ui/Typography';
import { ACCENT_HUES } from '@dxos/ui-theme';

import { RegistryNamespace } from '../../namespace.ts';
import { type RegistryRow, type ResultGroup, type ServiceView, needsCredential } from '../../services.ts';
import { CardGrid } from '../CardGrid/index.ts';

export type ServiceResultsProps = {
  groups: readonly ResultGroup[];
  registries: readonly RegistryRow[];
  /** Key of the selected listing. */
  selected?: string;
  onSelect: (key: string | undefined) => void;
};

/**
 * What a search found, as one flat grid of cards in the order the registries are listed, each card tagged with the
 * registry that listed it, and a banner above for each source that could not answer.
 */
export const ServiceResults = ({ groups, registries, selected, onSelect }: ServiceResultsProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const services = useMemo(() => groups.flatMap((group) => group.services), [groups]);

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
      {services.length === 0 ? (
        <Status.Empty icon='ph--magnifying-glass--regular'>{t('services.results.empty.message')}</Status.Empty>
      ) : (
        <div data-testid='services.results'>
          <CardGrid label={t('services.results.label')}>
            {services.map((service) => (
              <ServiceCard
                key={service.key}
                service={service}
                registry={registries.find((row) => row.id === service.registry)}
                selected={service.key === selected}
                onSelect={onSelect}
              />
            ))}
          </CardGrid>
        </div>
      )}
    </Layout.Flex>
  );
};

ServiceResults.displayName = 'ServiceResults';

const MAX_METHODS = 4;

export type ServiceCardProps = {
  service: ServiceView;
  /** The source that listed it. */
  registry?: RegistryRow;
  selected?: boolean;
  onSelect: (key: string | undefined) => void;
};

/** A listing as a catalog card: what it is, the methods a script calls, what a call costs and needs, and where from. */
export const ServiceCard = ({ service, registry, selected, onSelect }: ServiceCardProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const titleId = `service-${service.key}-title`;
  // A plugin's hue is a free string; only a palette hue reaches the tile.
  const hue = ACCENT_HUES.find((candidate) => candidate === registry?.hue);
  const methods = service.methods.map((method) => method.name);
  const more = methods.length - MAX_METHODS;
  return (
    <Card.Root
      role='listitem'
      aria-labelledby={titleId}
      selected={selected}
      onClick={() => onSelect(selected ? undefined : service.key)}
      data-testid={`services.result.${service.key}`}
    >
      <Card.Tile icon={registry?.icon ?? 'ph--plug--regular'} hue={hue} />
      <Card.Body>
        <Card.Header>
          <Card.Title id={titleId} truncate>
            {service.title}
          </Card.Title>
        </Card.Header>
        <Typography.Text mono tone='muted' truncate>
          {service.key}
        </Typography.Text>
        {service.description && (
          <Typography.Text tone='muted' lines={2}>
            {service.description}
          </Typography.Text>
        )}
        {methods.length > 0 && (
          <Typography.Text mono lines={2} classNames='text-sm' data-testid='services.result.methods'>
            {methods.slice(0, MAX_METHODS).join(', ')}
            {more > 0 && <span className='text-fg-subtle'>{` +${more}`}</span>}
          </Typography.Text>
        )}
        <Button.Group>
          {registry && <Tag.Tag hue='info'>{registry.name}</Tag.Tag>}
          {service.price && <Tag.Tag hue='amber'>{service.price}</Tag.Tag>}
          {needsCredential(service) && (
            <Tag.Tag hue='neutral' title={t('services.auth.label')}>
              {authLabel(service.auth, t)}
            </Tag.Tag>
          )}
        </Button.Group>
      </Card.Body>
    </Card.Root>
  );
};

ServiceCard.displayName = 'ServiceCard';

/** How a listing authenticates, in words. */
export const authLabel = (auth: string | undefined, t: (key: string) => string): string =>
  auth === 'apiKey'
    ? t('services.auth.api-key.label')
    : auth === 'none' || auth === undefined
      ? t('services.auth.none.label')
      : auth;
