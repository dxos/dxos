//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { Tag } from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Typography from '@dxos/react-ui/Typography';

import { formatUsd } from '../format.ts';
import { type RegistryInfo, type ServiceView } from '../types.ts';
import { registryIcon } from './RegistryBar.tsx';

export type ServicePanelProps = {
  services: readonly ServiceView[];
  registries: readonly RegistryInfo[];
  budgetUsd: number;
  spentUsd: number;
};

/** One card per service the agent touched: its methods, the ones it called, and what it cost; the total against the budget below. */
export const ServicePanel = ({ services, registries, budgetUsd, spentUsd }: ServicePanelProps) => {
  const share = budgetUsd > 0 ? Math.min(spentUsd / budgetUsd, 1) : 0;
  return (
    <Panel.Root data-testid='services'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Services</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <Layout.Grid cols={['minmax(16rem, 1fr)', 'minmax(16rem, 1fr)']} gap='sm' classNames='p-2'>
              {services.map((service) => (
                <ServiceCard
                  key={service.key}
                  service={service}
                  registry={registries.find((registry) => registry.id === service.registry)}
                />
              ))}
            </Layout.Grid>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
      <Panel.Footer>
        <Layout.Flex align='center' gap='md' classNames='px-2 py-1' data-testid='budget'>
          <Typography.Text>
            Spent <strong>{formatUsd(spentUsd)}</strong> of {formatUsd(budgetUsd)}
          </Typography.Text>
          <Layout.Flex grow classNames='h-1.5 rounded-full bg-separator' role='meter' aria-valuenow={spentUsd}>
            <span className='rounded-full bg-accent-bg' style={{ width: `${share * 100}%` }} />
          </Layout.Flex>
          <Typography.Text tone='muted'>{formatUsd(Math.max(budgetUsd - spentUsd, 0))} left</Typography.Text>
        </Layout.Flex>
      </Panel.Footer>
    </Panel.Root>
  );
};

const sum = (counts: Record<string, number>): number =>
  Object.values(counts).reduce((total, count) => total + count, 0);

type ServiceCardProps = {
  service: ServiceView;
  registry?: RegistryInfo;
};

const ServiceCard = ({ service, registry }: ServiceCardProps) => {
  const callCount = sum(service.calls);
  const failureCount = sum(service.failures);
  return (
    <Card.Root data-testid={`service-${service.key}`}>
      <Card.Row
        icon={registryIcon(service.registry)}
        trailing={
          <Typography.Text mono data-testid='service-cost'>
            {formatUsd(service.costUsd)}
          </Typography.Text>
        }
      >
        <Typography.Text truncate>{service.title}</Typography.Text>
      </Card.Row>
      <Card.Row>
        <Typography.Text tone='muted' mono truncate classNames='text-sm'>
          {service.key}
        </Typography.Text>
      </Card.Row>
      <Card.Row
        trailing={
          <Typography.Text tone='muted' classNames='text-sm'>
            {callCount} {callCount === 1 ? 'call' : 'calls'}
            {failureCount > 0 && `, ${failureCount} failed`}
          </Typography.Text>
        }
      >
        <Typography.Text tone='muted' truncate classNames='text-sm'>
          {registry?.name ?? service.registry} · {service.pricing ?? 'free'}
          {service.auth === 'token' && ' · needs a token'}
        </Typography.Text>
      </Card.Row>
      <Layout.Flex wrap gap='xs' classNames='px-1 pb-1'>
        {service.methods.map((method) => {
          const calls = service.calls[method] ?? 0;
          const failed = calls > 0 && (service.failures[method] ?? 0) === calls;
          return (
            <Tag
              key={method}
              hue={calls === 0 ? 'neutral' : failed ? 'error' : 'info'}
              variant={calls === 0 ? 'outline' : 'fill'}
              data-called={calls > 0 ? '' : undefined}
            >
              {method}
              {calls > 0 && ` ×${calls}`}
            </Tag>
          );
        })}
      </Layout.Flex>
    </Card.Root>
  );
};
