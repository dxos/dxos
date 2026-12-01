//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as ServiceResolver from '@dxos/compute/ServiceResolver';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';

const BINDING_HUE = {
  local: 'emerald',
  host: 'neutral',
  remote: 'sky',
  missing: 'error',
} as const;

const BINDING_ICON = {
  local: 'ph--laptop--regular',
  host: 'ph--cpu--regular',
  remote: 'ph--cloud--regular',
  missing: 'ph--warning--regular',
} as const;

/** How a reader names a service: the last segment of its key, skipping a generic trailing `Service`. */
const shortName = (key: string) => {
  const segments = key.split('/').filter(Boolean);
  const last = segments.at(-1) === 'Service' ? segments.at(-2) : segments.at(-1);
  return last?.split('.').at(-1) ?? key;
};

export type ServiceCardProps = {
  service: ServiceResolver.ServiceInfo;
  /** Which side of the mesh the service runs on, as seen by the viewer's host; shown as a tag when given. */
  location?: 'local' | 'remote';
};

/** One provider of a host: its contract's methods, and where each of its requirements is bound. */
export const ServiceCard = ({ service, location }: ServiceCardProps) => {
  const name = shortName(service.key);
  return (
    <Card.Root grid data-testid='service-card' data-service={name} data-built={service.built}>
      <Card.Header>
        <Layout.Block rail='start'>
          <Icon.Icon icon={service.kind === 'contract' ? 'ph--plugs-connected--regular' : 'ph--link--regular'} />
        </Layout.Block>
        <Card.Title truncate>{name}</Card.Title>
        <Layout.Block rail='end'>
          <Icon.Icon
            icon={service.built ? 'ph--circle--fill' : 'ph--circle--regular'}
            classNames={service.built ? 'text-success-text' : 'text-fg-muted'}
            data-testid='service-built'
          />
        </Layout.Block>
      </Card.Header>
      <Card.Row
        icon='ph--identification-card--regular'
        trailing={
          location ? (
            <Tag.Tag hue={location === 'local' ? 'emerald' : 'sky'} data-testid='service-location'>
              {location === 'local' ? 'local' : `remote · ${service.host}`}
            </Tag.Tag>
          ) : undefined
        }
      >
        <Card.Text variant='muted' classNames='font-mono truncate'>
          {service.id}
        </Card.Text>
      </Card.Row>
      <Card.Row
        icon='ph--tag--regular'
        trailing={
          service.kind === 'contract' ? (
            <Card.Text variant='muted' data-testid='service-calls'>
              {service.calls} calls
            </Card.Text>
          ) : undefined
        }
      >
        <Card.Text variant='muted'>
          {service.kind === 'contract' ? `contract v${service.version}` : 'plain tag, by reference'} ·{' '}
          {service.lifecycle}
        </Card.Text>
      </Card.Row>
      {service.methods.length > 0 && (
        <Card.Row icon='ph--function--regular' data-testid='service-methods'>
          <div className='flex flex-wrap gap-1'>
            {service.methods.map((method) => (
              <Tag.Tag key={method} hue='indigo' classNames='font-mono'>
                {method}()
              </Tag.Tag>
            ))}
          </div>
        </Card.Row>
      )}
      {service.requires.map((requirement) => (
        <Card.Row
          key={requirement.key}
          icon={BINDING_ICON[requirement.binding]}
          trailing={
            <Tag.Tag hue={BINDING_HUE[requirement.binding]} data-testid='service-binding'>
              {requirement.binding}
            </Tag.Tag>
          }
          data-testid='service-requirement'
        >
          <Card.Text classNames='font-mono truncate'>{shortName(requirement.key)}</Card.Text>
        </Card.Row>
      ))}
    </Card.Root>
  );
};
