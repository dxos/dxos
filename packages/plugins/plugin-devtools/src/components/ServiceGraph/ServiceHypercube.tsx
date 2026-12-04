//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Hypercube, type HypercubeCardMode, type HypercubeViewMode } from '@dxos/react-ui-explorer';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { serviceIds } from './layout.ts';
import { createServiceSource } from './service-source.ts';

export type ServiceHypercubeProps = {
  hostId: string;
  services: readonly ServiceBroker.ServiceInfo[];
  /** Service ids (`ServiceInfo.id`) focused on mount; the first provider when unset. */
  defaultFocus?: readonly string[];
  mode?: HypercubeViewMode;
  cardMode?: HypercubeCardMode;
};

/**
 * One service at a time with everything it depends on and everything that depends on it: dependents on the left,
 * the focused provider in the middle, its requirements on the right. Clicking a card re-centers on it.
 */
export const ServiceHypercube = ({
  hostId,
  services,
  defaultFocus,
  mode: initialMode = 'center',
  cardMode = 'full',
}: ServiceHypercubeProps) => {
  const source = useMemo(() => createServiceSource(hostId, services), [hostId, services]);
  const ids = useMemo(() => [...serviceIds(services)], [services]);
  const initial = useMemo(() => {
    const matched = ids.filter(([, service]) => defaultFocus?.includes(service.id)).map(([id]) => id);
    return matched.length > 0 ? matched : ids.slice(0, 1).map(([id]) => id);
  }, []);
  const [focus, setFocus] = useState<readonly string[]>(initial);
  const [mode, setMode] = useState<HypercubeViewMode>(initialMode);
  const items = useMemo(() => ids.map(([id, service]) => ({ value: id, label: service.id })), [ids]);

  return (
    <Hypercube.Root
      source={source}
      defaultFocus={initial}
      focus={focus}
      mode={mode}
      cardMode={cardMode}
      onFocusChange={setFocus}
    >
      <Panel.Root>
        <Panel.Header>
          <Toolbar.Root>
            <Select.Root
              value={[focus[0]]}
              onValueChange={({ value: [value] }) => value && setFocus([value])}
              items={items}
            >
              <Select.Trigger placeholder='Service' classNames='min-w-64' />
              <Select.Content>
                {items.map((item) => (
                  <Select.Item key={item.value} item={item} />
                ))}
              </Select.Content>
            </Select.Root>
            <Toolbar.ToggleGroup
              type='single'
              value={mode}
              onValueChange={(value) => value && setMode(value === 'expand' ? 'expand' : 'center')}
              aria-label='Navigation'
            >
              <ToggleGroup.Item value='center' icon='ph--crosshair--regular' label='Re-center on click' iconOnly />
              <ToggleGroup.Item
                value='expand'
                icon='ph--arrows-out-line-horizontal--regular'
                label='Expand on click'
                iconOnly
              />
            </Toolbar.ToggleGroup>
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body asChild>
          <Hypercube.Viewport />
        </Panel.Body>
      </Panel.Root>
    </Hypercube.Root>
  );
};
