//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';

import { RegistryNamespace } from '../../namespace.ts';
import { type CredentialState, type RegistryRow, type ResultGroup } from '../../services.ts';
import { CardGrid } from '../CardGrid/index.ts';
import { SearchBar } from '../SearchBar/index.ts';
import { RegistryCard } from './RegistryCard.tsx';
import { ServiceDetail } from './ServiceDetail.tsx';
import { ServiceResults } from './ServiceResults.tsx';

export type ServicesPanelProps = {
  /** Every source a search reaches, the app's own providers included. */
  registries: readonly RegistryRow[];
  query: string;
  onQueryChange: (query: string) => void;
  /** True while a search is in flight. */
  searching?: boolean;
  /** What the last search found; absent before the first. */
  groups?: readonly ResultGroup[];
  /** Key of the selected listing. */
  selected?: string;
  onSelect: (key: string | undefined) => void;
  /** Whether the space holds the credential the selected listing needs. */
  credential?: CredentialState;
  compact?: boolean;
};

/**
 * The services a space's agents can reach: the registries searched, a search over all of them, and the selected
 * listing beside the results.
 *
 * Presentational: the container reads the registries from the app's capabilities and searches through its broker.
 */
export const ServicesPanel = ({
  registries,
  query,
  onQueryChange,
  searching,
  groups,
  selected,
  onSelect,
  credential,
  compact,
}: ServicesPanelProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const service = groups?.flatMap((group) => group.services).find((candidate) => candidate.key === selected);
  const registry = registries.find((row) => row.id === service?.registry);
  const split = service !== undefined && !compact;

  return (
    <Panel.Root data-testid='services.panel'>
      <Panel.Header>
        <SearchBar
          label={t('services.search.label')}
          placeholder={t('services.search.placeholder')}
          value={query}
          onChange={onQueryChange}
        />
      </Panel.Header>
      <Panel.Body asChild>
        <Layout.Grid cols={split ? 2 : 1} classNames='min-h-0'>
          {(!service || split) && (
            <ScrollArea.Root orientation='vertical' classNames='min-h-0'>
              <ScrollArea.Viewport>
                {/* The card grid starts a fresh column template only inside a Container's content track. */}
                <Layout.Container gutter='md' padBlock gap='md'>
                  <Heading title={t('services.registries.label')} />
                  <CardGrid label={t('services.registries.label')}>
                    {registries.map((row) => (
                      <RegistryCard key={row.id} registry={row} />
                    ))}
                  </CardGrid>
                  <Heading title={t('services.results.label')} />
                  {groups === undefined ? (
                    <Status.Empty icon='ph--magnifying-glass--regular'>
                      {t(searching ? 'services.searching.message' : 'services.prompt.message')}
                    </Status.Empty>
                  ) : (
                    <ServiceResults groups={groups} registries={registries} selected={selected} onSelect={onSelect} />
                  )}
                </Layout.Container>
              </ScrollArea.Viewport>
            </ScrollArea.Root>
          )}
          {service && (
            <ServiceDetail
              classNames={split ? 'border-s border-separator min-h-0' : 'min-h-0'}
              service={service}
              registry={registry}
              credential={credential}
              credentialSource={registry?.credential}
              compact={compact}
              onClose={() => onSelect(undefined)}
            />
          )}
        </Layout.Grid>
      </Panel.Body>
    </Panel.Root>
  );
};

ServicesPanel.displayName = 'ServicesPanel';

const Heading = ({ title }: { title: string }) => (
  <h2 className='pt-2 uppercase text-sm font-medium text-fg-subtle'>{title}</h2>
);
