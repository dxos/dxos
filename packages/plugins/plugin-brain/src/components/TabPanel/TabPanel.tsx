//
// Copyright 2026 DXOS.org
//

import React, { type ComponentPropsWithoutRef } from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as Tabs from '@dxos/react-ui/Tabs';

export type TabPanelProps = { tab: string } & ComponentPropsWithoutRef<typeof Panel.Body>;

/** The chosen tab's panel. Not `Tabs.Content`, which mounts hidden for a frame, where the canvas would measure zero. */
export const TabPanel = ({ tab, children, ...props }: TabPanelProps) => {
  const { hidden: _hidden, ...content } = Tabs.useContext().getContentProps({ value: tab });
  return (
    <Panel.Body {...content} {...props} classNames='min-h-0 dx-focus-ring'>
      {children}
    </Panel.Body>
  );
};

TabPanel.displayName = 'TabPanel';
