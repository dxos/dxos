//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import * as Tabs from '@dxos/react-ui/Tabs';

import { Clients } from './Clients.tsx';
import { Exceptions, useExceptions } from './Exceptions.tsx';
import { KnowledgeFacts } from './Facts.tsx';
import { Inbox } from './Inbox.tsx';
import { MasterTasks } from './MasterTasks.tsx';

/** The whole desk: the inbox with the demo's controls, beside the operator's views of the work. */
export const Desk = () => {
  const { waiting } = useExceptions();
  return (
    <Splitter.Root orientation='horizontal' defaultSize={24} resizable minSize={16} classNames='dx-fill'>
      <Splitter.Panel position='start'>
        <Inbox />
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <Tabs.Root defaultValue='master' asChild>
          <Panel.Root>
            <Panel.Header>
              <Tabs.List aria-label='Desk'>
                <Tabs.Trigger value='master' icon='ph--list-checks--regular' label='Master' />
                <Tabs.Trigger
                  value='exceptions'
                  icon='ph--hand-palm--regular'
                  label={waiting.length > 0 ? `Exceptions (${waiting.length})` : 'Exceptions'}
                />
                <Tabs.Trigger value='clients' icon='ph--columns--regular' label='Clients' />
                <Tabs.Trigger value='knowledge' icon='ph--scales--regular' label='Knowledge' />
              </Tabs.List>
            </Panel.Header>
            <Tabs.Content value='master' asChild>
              <Panel.Body>
                <MasterTasks />
              </Panel.Body>
            </Tabs.Content>
            <Tabs.Content value='exceptions' asChild>
              <Panel.Body>
                <Exceptions />
              </Panel.Body>
            </Tabs.Content>
            <Tabs.Content value='clients' asChild>
              <Panel.Body>
                <Clients />
              </Panel.Body>
            </Tabs.Content>
            <Tabs.Content value='knowledge' asChild>
              <Panel.Body>
                <KnowledgeFacts />
              </Panel.Body>
            </Tabs.Content>
          </Panel.Root>
        </Tabs.Root>
      </Splitter.Panel>
    </Splitter.Root>
  );
};
