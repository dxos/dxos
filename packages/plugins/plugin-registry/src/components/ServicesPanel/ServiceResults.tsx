//
// Copyright 2026 DXOS.org
//

import React, { type MouseEvent } from 'react';

import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Typography from '@dxos/react-ui/Typography';
import { ACCENT_HUES } from '@dxos/ui-theme';

import { RegistryNamespace } from '../../namespace.ts';
import { type RegistryRow, type ServiceView, type SourceError, needsCredential } from '../../services.ts';
import { CardGrid } from '../CardGrid/index.ts';

export type ServiceResultsProps = {
  services: readonly ServiceView[];
  errors?: readonly SourceError[];
  registries: readonly RegistryRow[];
  /** Key of the selected listing. */
  selected?: string;
  onSelect: (key: string | undefined) => void;
};

/**
 * The listings in the plugin registry's card grid, each tagged with the registry that listed it, and a banner above for
 * each source that could not answer.
 */
export const ServiceResults = ({ services, errors = [], registries, selected, onSelect }: ServiceResultsProps) => {
  return (
    <Layout.Flex column gap='md'>
      {errors.map((error) => (
        <SourceErrorBanner key={error.registry} error={error} />
      ))}
      {services.length > 0 && (
        <div data-testid='services.results'>
          <CardGrid label='services'>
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

const SourceErrorBanner = ({ error }: { error: SourceError }) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  return (
    <Banner.Root valence='error' data-testid={`services.error.${error.registry}`}>
      <Banner.Title>{t('services.error.title', { registry: error.name })}</Banner.Title>
      <Banner.Body>{error.message}</Banner.Body>
    </Banner.Root>
  );
};

export type ServiceCardProps = {
  service: ServiceView;
  /** The source that listed it. */
  registry?: RegistryRow;
  selected?: boolean;
  onSelect: (key: string | undefined) => void;
};

/** A listing as a catalog card: what it is, what a call costs and needs, where from, and the method a script calls. */
export const ServiceCard = ({ service, registry, selected, onSelect }: ServiceCardProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const titleId = `service-${service.key}-title`;
  const hue = hueOf(service.key);
  const [method, ...others] = service.methods;
  const handleSelect = (event: MouseEvent) => {
    // The card is clickable too, so a button inside it must not toggle the selection a second time.
    event.stopPropagation();
    onSelect(selected ? undefined : service.key);
  };
  return (
    <Card.Root
      role='listitem'
      aria-labelledby={titleId}
      selected={selected}
      onClick={handleSelect}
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
          <Typography.Text tone='muted' lines={3}>
            {service.description}
          </Typography.Text>
        )}
        {service.price && (
          <Layout.Flex gap='sm' data-testid='services.result.price'>
            <Typography.Text tone='muted'>{t('services.price.label')}</Typography.Text>
            <Typography.Text truncate>{service.price}</Typography.Text>
          </Layout.Flex>
        )}
        <Button.Group>
          {service.recommended && (
            <Tag.Tag hue='green' data-testid='services.result.recommended'>
              {t('services.recommended.tag')}
            </Tag.Tag>
          )}
          {registry && <Tag.Tag hue='info'>{registry.name}</Tag.Tag>}
          {service.cost && (
            <Tag.Tag hue={service.cost === 'free' ? 'green' : 'amber'} data-testid='services.result.cost'>
              {t(`services.cost.${service.cost}.label`)}
            </Tag.Tag>
          )}
          {needsCredential(service) && (
            <Tag.Tag hue='neutral' title={t('services.auth.label')}>
              {authLabel(service.auth, t)}
            </Tag.Tag>
          )}
        </Button.Group>
        <Card.Footer justify='between' classNames='flex-nowrap gap-2'>
          <Typography.Link asChild variant='neutral'>
            <button type='button' onClick={handleSelect}>
              {t('services.details.label')}
            </button>
          </Typography.Link>
          {method && (
            <Button.Root
              variant='primary'
              // A long method name truncates rather than pushing the button under the Details link.
              classNames='overflow-hidden'
              label={
                others.length > 0
                  ? t('services.methods.count.label', { count: service.methods.length })
                  : `${method.name}()`
              }
              onClick={handleSelect}
              data-testid='services.result.methods'
            />
          )}
        </Card.Footer>
      </Card.Body>
    </Card.Root>
  );
};

/** A palette hue picked by the listing's key, so neighbouring cards differ and a card keeps its colour. */
const hueOf = (key: string) => {
  let hash = 0;
  for (const char of key) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0;
  }
  return ACCENT_HUES[Math.abs(hash) % ACCENT_HUES.length];
};

ServiceCard.displayName = 'ServiceCard';

/** How a listing authenticates, in words. */
export const authLabel = (auth: string | undefined, t: (key: string) => string): string =>
  auth === 'apiKey'
    ? t('services.auth.api-key.label')
    : auth === 'none' || auth === undefined
      ? t('services.auth.none.label')
      : auth;
