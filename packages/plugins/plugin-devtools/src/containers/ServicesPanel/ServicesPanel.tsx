//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as AppHooks from '@dxos/app-framework/Hooks';
import * as DebugOperation from '@dxos/plugin-debug/DebugOperation';
import { ServiceList } from '@dxos/react-ui-trace';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { Devtools } from '#types';

import { ServiceGraphView } from '../../components/ServiceGraph/index.ts';
import { DevtoolsNamespace } from '../../namespace.ts';
import { HOST_ID, useServices } from './useServices.ts';

type View = 'list' | 'graph';

const isView = (value: string): value is View => value === 'list' || value === 'graph';

/** The services the app's resolver reaches, as cards or as a dependency graph, each tagged local or remote. */
export const ServicesPanel = () => {
  const { t } = Hooks.useTranslation(DevtoolsNamespace.key);
  const services = useServices();
  const [view, setView] = useState<View>('list');
  const { invokePromise } = AppHooks.useOperationInvoker();
  const handleOpen = useCallback(
    () => void invokePromise(DebugOperation.OpenPage, { nodeId: Devtools.getNodePath(Devtools.Services) }),
    [invokePromise],
  );

  const remote = services.filter((service) => service.host !== HOST_ID).length;
  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{t('services-count.label', { local: services.length - remote, remote })}</Toolbar.Text>
          <Toolbar.Separator variant='gap' />
          <Toolbar.ToggleGroup
            type='single'
            value={view}
            // Radix emits '' when the active item is toggled off; ignore it so a view is always selected.
            onValueChange={(next) => isView(next) && setView(next)}
            aria-label={t('services-view.label')}
          >
            <ToggleGroup.Item
              value='list'
              icon='ph--list--regular'
              label={t('services-view-list.label')}
              iconOnly
              data-testid='services-panel.view.list'
            />
            <ToggleGroup.Item
              value='graph'
              icon='ph--graph--regular'
              label={t('services-view-graph.label')}
              iconOnly
              data-testid='services-panel.view.graph'
            />
          </Toolbar.ToggleGroup>
          <Button.Root
            iconOnly
            variant='ghost'
            icon='ph--arrow-square-out--regular'
            label={t('services-open-article.label')}
            onClick={handleOpen}
            data-testid='services-panel.open'
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        {view === 'graph' ? (
          <ServiceGraphView hostId={HOST_ID} services={services} />
        ) : (
          <ScrollArea.Root>
            <ScrollArea.Viewport>
              <ServiceList hostId={HOST_ID} services={services} />
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};
