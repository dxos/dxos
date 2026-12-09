//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { RegistryNamespace } from '../../namespace.ts';
import { type CredentialState, type RegistryRow, type ServicesTab, type VisibleServices } from '../../services.ts';
import { ServiceDetail } from './ServiceDetail.tsx';
import { ServiceResults } from './ServiceResults.tsx';

/** The selected listing's pane is this wide, in rem, beside the cards; the cards keep their width and reflow. */
export const SERVICE_DETAIL_WIDTH = 24;

const TABS: readonly ServicesTab[] = ['recommended', 'all'];

export type ServicesPanelProps = {
  /** Every source a search reaches, the app's own providers included. */
  registries: readonly RegistryRow[];
  tab: ServicesTab;
  onTabChange: (tab: ServicesTab) => void;
  query: string;
  onQueryChange: (query: string) => void;
  /** True while a search is in flight. */
  searching?: boolean;
  /** The cards to show; absent until any are known. */
  visible?: VisibleServices;
  /** Key of the selected listing. */
  selected?: string;
  onSelect: (key: string | undefined) => void;
  /** Whether the space holds the credential the selected listing needs. */
  credential?: CredentialState;
  compact?: boolean;
};

/**
 * The services a space's agents can reach: one toolbar with the tabs (the recommended services, or everything every
 * registry holds) and a search over them, the services as a masonry of fixed-width cards, and the selected listing in a
 * fixed-width pane beside them, so selecting a card reflows the columns without resizing any card.
 *
 * Presentational: the container reads the registries from the app's capabilities and searches through its broker.
 */
export const ServicesPanel = ({
  registries,
  tab,
  onTabChange,
  query,
  onQueryChange,
  searching,
  visible,
  selected,
  onSelect,
  credential,
  compact,
}: ServicesPanelProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  const service = visible?.services.find((candidate) => candidate.key === selected);
  const registry = registries.find((row) => row.id === service?.registry);
  const split = service !== undefined && !compact;

  return (
    <Panel.Root data-testid='services.panel'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.ToggleGroup
            type='single'
            value={tab}
            onValueChange={(next) => {
              const chosen = TABS.find((candidate) => candidate === next);
              if (chosen) {
                onTabChange(chosen);
              }
            }}
            aria-label={t('services.tabs.label')}
          >
            {TABS.map((value) => (
              <ToggleGroup.Item key={value} value={value} data-testid={`services.tab.${value}`}>
                {t(`services.tab.${value}.label`)}
              </ToggleGroup.Item>
            ))}
          </Toolbar.ToggleGroup>
          <Input.Root
            aria-label={t('services.search.label')}
            placeholder={t('services.search.placeholder')}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <Layout.Grid cols={split ? ['fill', `${SERVICE_DETAIL_WIDTH}rem`] : 1} classNames='min-h-0'>
          {(!service || split) && (
            <ScrollArea.Root orientation='vertical' classNames='min-h-0'>
              <ScrollArea.Viewport>
                <Layout.Container gutter='md' padBlock>
                  {visible === undefined ? (
                    <Status.Empty icon='ph--magnifying-glass--regular'>
                      {t(searching ? 'services.searching.message' : 'services.loading.message')}
                    </Status.Empty>
                  ) : visible.services.length === 0 && visible.errors.length === 0 ? (
                    <Status.Empty icon='ph--magnifying-glass--regular'>
                      {t(
                        searching
                          ? 'services.searching.message'
                          : tab === 'recommended'
                            ? 'services.recommended.empty.message'
                            : 'services.results.empty.message',
                      )}
                    </Status.Empty>
                  ) : (
                    <ServiceResults
                      services={visible.services}
                      errors={visible.errors}
                      registries={registries}
                      selected={selected}
                      onSelect={onSelect}
                    />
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
