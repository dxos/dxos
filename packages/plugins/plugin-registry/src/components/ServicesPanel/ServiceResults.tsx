//
// Copyright 2026 DXOS.org
//

import React, { createContext, useContext, useMemo } from 'react';

import { Masonry } from '@dxos/react-ui-masonry';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Typography from '@dxos/react-ui/Typography';
import { ACCENT_HUES, cardDefaultInlineSize } from '@dxos/ui-theme';

import { RegistryNamespace } from '../../namespace.ts';
import { type RegistryRow, type ServiceView, type SourceError, needsCredential } from '../../services.ts';

/** Every card is this wide, in rem, so the columns that fit change with the room and a card never does. */
export const SERVICE_CARD_WIDTH = cardDefaultInlineSize;

export type ServiceResultsProps = {
  services: readonly ServiceView[];
  errors?: readonly SourceError[];
  registries: readonly RegistryRow[];
  /** Key of the selected listing. */
  selected?: string;
  onSelect: (key: string | undefined) => void;
};

type CardOptions = Pick<ServiceResultsProps, 'registries' | 'selected' | 'onSelect'>;

const CardOptionsContext = createContext<CardOptions>({ registries: [], onSelect: () => {} });

/**
 * The listings as the standard masonry of fixed-width cards, each tagged with the registry that listed it, and a banner
 * above for each source that could not answer.
 */
export const ServiceResults = ({ services, errors = [], registries, selected, onSelect }: ServiceResultsProps) => {
  const options = useMemo(() => ({ registries, selected, onSelect }), [registries, selected, onSelect]);
  return (
    <Layout.Flex column gap='md'>
      {errors.map((error) => (
        <SourceErrorBanner key={error.registry} error={error} />
      ))}
      {services.length > 0 && (
        <CardOptionsContext.Provider value={options}>
          <Masonry.Root
            Tile={ServiceTile}
            minColumnWidth={SERVICE_CARD_WIDTH}
            maxColumnWidth={SERVICE_CARD_WIDTH}
            centered={false}
          >
            <Masonry.Viewport items={services} getId={getKey} scroll={false} data-testid='services.results' />
          </Masonry.Root>
        </CardOptionsContext.Provider>
      )}
    </Layout.Flex>
  );
};

ServiceResults.displayName = 'ServiceResults';

const getKey = (service: ServiceView): string => service.key;

const ServiceTile = ({ data: service }: { data: ServiceView }) => {
  const { registries, selected, onSelect } = useContext(CardOptionsContext);
  return (
    <ServiceCard
      service={service}
      registry={registries.find((row) => row.id === service.registry)}
      selected={service.key === selected}
      onSelect={onSelect}
    />
  );
};

const SourceErrorBanner = ({ error }: { error: SourceError }) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  return (
    <Banner.Root valence='error' data-testid={`services.error.${error.registry}`}>
      <Banner.Title>{t('services.error.title', { registry: error.name })}</Banner.Title>
      <Banner.Body>{error.message}</Banner.Body>
    </Banner.Root>
  );
};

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
          {service.recommended && (
            <Tag.Tag hue='green' data-testid='services.result.recommended'>
              {t('services.recommended.tag')}
            </Tag.Tag>
          )}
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
