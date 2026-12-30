//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useState } from 'react';

import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { AssistantNamespace } from '../../namespace.ts';

/** What a tab of the inspector shows. */
export type InspectionTab = 'chat' | 'details' | 'state' | 'usage' | 'context' | 'events';

/** Props of {@link InspectionTabs}. */
export type InspectionTabsProps = {
  /** The tabs offered, in order. */
  tabs: readonly {
    readonly id: InspectionTab;
    /** The content scrolls by itself, so the tab does not scroll around it. */
    readonly fill?: boolean;
    readonly render: () => ReactNode;
  }[];
};

/** Tabs that mount only the one shown, since each reads or renders a lot. A tab no longer offered yields to the first. */
export const InspectionTabs = ({ tabs }: InspectionTabsProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const [chosen, setChosen] = useState<string>();
  const current = tabs.find(({ id }) => id === chosen) ?? tabs[0];
  return (
    <Tabs.Root asChild orientation='horizontal' value={current.id} onValueChange={setChosen}>
      <Panel.Root>
        <Panel.Header>
          <Toolbar.Root>
            <Tabs.List>
              {tabs.map(({ id }) => (
                <Tabs.Trigger key={id} value={id} data-testid={`assistant.inspector.tab.${id}`}>
                  {t(`inspector.tab.${id}.label`)}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </Toolbar.Root>
        </Panel.Header>
        <InspectionPanel tab={current.id}>
          {current.fill ? (
            current.render()
          ) : (
            <ScrollArea.Root orientation='vertical'>
              <ScrollArea.Viewport>{current.render()}</ScrollArea.Viewport>
            </ScrollArea.Root>
          )}
        </InspectionPanel>
      </Panel.Root>
    </Tabs.Root>
  );
};

InspectionTabs.displayName = 'InspectionTabs';

/** Not `Tabs.Content`, which mounts hidden for a frame, where the thread would measure zero. */
const InspectionPanel = ({ tab, children }: { tab: string; children: ReactNode }) => {
  const { hidden: _hidden, ...content } = Tabs.useContext().getContentProps({ value: tab });
  return (
    <Panel.Body {...content} data-testid={`assistant.inspector.panel.${tab}`} classNames='min-h-0 dx-focus-ring'>
      {children}
    </Panel.Body>
  );
};
