//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import {
  Hypercube,
  type HypercubeCardMode,
  type HypercubeSource,
  type HypercubeViewMode,
} from '@dxos/react-ui-explorer';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { serviceIds } from './layout.ts';
import { createServiceSource } from './service-source.ts';

/** The provider with the most dependents and requirements, so an unfocused view opens where there is most to see. */
const mostLinked = (source: HypercubeSource, ids: readonly string[]): string | undefined => {
  const degree = (id: string) =>
    [...source.getEdges(id, 'incoming'), ...source.getEdges(id, 'outgoing')].reduce(
      (count, group) => count + group.nodes.length,
      0,
    );
  return ids.reduce<string | undefined>(
    (best, id) => (best === undefined || degree(id) > degree(best) ? id : best),
    undefined,
  );
};

export type ServiceHypercubeProps = {
  hostId: string;
  services: readonly ServiceBroker.ServiceInfo[];
  /** Service ids (`ServiceInfo.id`) focused until something else is picked; the most linked provider when unset. */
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
  // Only a pick from the menu re-centers; what clicks choose just updates the menu, so expand mode keeps its columns.
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [current, setCurrent] = useState<string>();
  // The list arrives after mount and changes as services come and go, so a pick with nothing left of it falls back.
  const present = picked.filter((id) => source.getNode(id));
  const effectiveFocus = useMemo(() => {
    if (present.length > 0) {
      return present;
    }
    const matched = ids.filter(([, service]) => defaultFocus?.includes(service.id)).map(([id]) => id);
    const hub = mostLinked(
      source,
      ids.map(([id]) => id),
    );
    return matched.length > 0 ? matched : hub ? [hub] : [];
  }, [present.join(), ids, source]);
  const [mode, setMode] = useState<HypercubeViewMode>(initialMode);
  const items = useMemo(() => ids.map(([id, service]) => ({ value: id, label: service.id })), [ids]);

  return (
    <Hypercube.Root
      source={source}
      defaultFocus={effectiveFocus}
      focus={effectiveFocus}
      mode={mode}
      cardMode={cardMode}
      onFocusChange={(ids) => {
        setCurrent(ids[0]);
        // In center mode a click already re-centers, so the pick follows it and picking the old one again still moves.
        if (mode === 'center') {
          setPicked(ids);
        }
      }}
    >
      <Panel.Root>
        <Panel.Header>
          <Toolbar.Root>
            <Select.Root
              value={[current && source.getNode(current) ? current : effectiveFocus[0]]}
              onValueChange={({ value: [value] }) => value && (setPicked([value]), setCurrent(value))}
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
