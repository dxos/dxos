//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import {
  ObjectNavigator,
  type ObjectNavigatorCardMode,
  type ObjectNavigatorSource,
  type ObjectNavigatorViewMode,
} from '@dxos/react-ui-explorer';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { DevtoolsNamespace } from '../../namespace.ts';
import { serviceIds } from './layout.ts';
import { createServiceSource } from './service-source.ts';

/** The provider with the most dependents and requirements, so an unfocused view opens where there is most to see. */
const mostLinked = (source: ObjectNavigatorSource, ids: readonly string[]): string | undefined => {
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

/** Providers nothing else requires: the top of the stack, from which every other service is reachable. */
const roots = (source: ObjectNavigatorSource, ids: readonly string[]): string[] =>
  ids.filter((id) => source.getEdges(id, 'incoming').length === 0);

export type ServiceNavigatorProps = {
  hostId: string;
  services: readonly ServiceBroker.ServiceInfo[];
  /**
   * Service ids (`ServiceInfo.id`) focused until something else is picked; when unset, the most linked provider, or the
   * roots of the stack when the whole graph is open.
   */
  defaultFocus?: readonly string[];
  mode?: ObjectNavigatorViewMode;
  cardMode?: ObjectNavigatorCardMode;
  /** Opens every column of requirements and dependents at once, so the whole graph shows on one page. */
  expanded?: boolean;
};

/**
 * One service at a time with everything it depends on and everything that depends on it: dependents on the left,
 * the focused provider in the middle, its requirements on the right. Clicking a card re-centers on it.
 */
export const ServiceNavigator = ({
  hostId,
  services,
  defaultFocus,
  mode: initialMode = 'center',
  cardMode = 'full',
  expanded: initialExpanded = false,
}: ServiceNavigatorProps) => {
  const { t } = Hooks.useTranslation(DevtoolsNamespace.key);
  const [expanded, setExpanded] = useState(initialExpanded);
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
    if (matched.length > 0) {
      return matched;
    }
    const all = ids.map(([id]) => id);
    // A graph with every service in a cycle has no roots, so it opens on the hub like the single-service view.
    const top = expanded ? roots(source, all) : [];
    if (top.length > 0) {
      return top;
    }
    const hub = mostLinked(source, all);
    return hub ? [hub] : [];
  }, [present.join(), ids, source, expanded]);
  const [mode, setMode] = useState<ObjectNavigatorViewMode>(initialMode);
  const items = useMemo(() => ids.map(([id, service]) => ({ value: id, label: service.id })), [ids]);

  return (
    <ObjectNavigator.Root
      // A new layout remounts on its own default focus, so the graph and the menu cannot disagree about what is focused.
      key={expanded ? 'expanded' : 'focused'}
      source={source}
      defaultFocus={effectiveFocus}
      focus={effectiveFocus}
      mode={mode}
      expanded={expanded}
      cardMode={expanded ? 'compact' : cardMode}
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
              <Select.Trigger placeholder={t('services-explore-service.placeholder')} classNames='min-w-64' />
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
              aria-label={t('services-explore-navigation.label')}
            >
              <ToggleGroup.Item
                value='center'
                icon='ph--crosshair--regular'
                label={t('services-explore-center.label')}
                iconOnly
              />
              <ToggleGroup.Item
                value='expand'
                icon='ph--arrows-out-line-horizontal--regular'
                label={t('services-explore-expand.label')}
                iconOnly
              />
            </Toolbar.ToggleGroup>
            <Toolbar.ToggleGroup
              type='single'
              value={expanded ? 'all' : ''}
              onValueChange={(value) => {
                // A pick made in one layout means little in the other, so each opens on its own default.
                setPicked([]);
                setCurrent(undefined);
                setExpanded(value === 'all');
              }}
              aria-label={t('services-explore-layout.label')}
            >
              <ToggleGroup.Item
                value='all'
                icon='ph--tree-structure--regular'
                label={t('services-explore-all.label')}
                iconOnly
              />
            </Toolbar.ToggleGroup>
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body asChild>
          <ObjectNavigator.Viewport />
        </Panel.Body>
      </Panel.Root>
    </ObjectNavigator.Root>
  );
};
