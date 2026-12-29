//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { ANALYST } from '../fixtures/index.ts';
import { Analyst } from './Analyst.tsx';
import { Clients } from './Clients.tsx';
import { Exceptions, useExceptions } from './Exceptions.tsx';
import { KnowledgeFacts } from './Facts.tsx';
import { Inbox } from './Inbox.tsx';
import { MasterTasks } from './MasterTasks.tsx';

/** The whole desk: the inbox with the demo's controls, beside the operator's views of the work. */
export const Desk = () => {
  const { waiting } = useExceptions();
  const [tab, setTab] = useState('master');
  const [message, setMessage] = useState<string>();
  // The tasks of a message are in the master list, so choosing one goes there.
  const handleSelect = useCallback((id: string | undefined) => {
    setMessage(id || undefined);
    setTab('master');
  }, []);
  return (
    <Splitter.Root orientation='horizontal' defaultSize={24} resizable minSize={16} classNames='dx-fill'>
      <Splitter.Panel position='start'>
        <Inbox selected={message} onSelect={handleSelect} />
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <Tabs.Root value={tab} onValueChange={setTab} asChild>
          <Panel.Root>
            <Panel.Header>
              <Toolbar.Root>
                <Tabs.List aria-label='Desk'>
                  <Tabs.Trigger value='master' icon='ph--list-checks--regular' label='Master' />
                  <Tabs.Trigger
                    value='exceptions'
                    icon='ph--hand-palm--regular'
                    label={waiting.length > 0 ? `Exceptions (${waiting.length})` : 'Exceptions'}
                  />
                  <Tabs.Trigger value='clients' icon='ph--columns--regular' label='Clients' />
                  <Tabs.Trigger value='knowledge' icon='ph--scales--regular' label='Knowledge' />
                  <Tabs.Trigger value='analyst' icon={ANALYST.icon} label={ANALYST.name} />
                </Tabs.List>
              </Toolbar.Root>
            </Panel.Header>
            <Tabs.Content value='master' asChild>
              <Panel.Body>
                <MasterTasks message={message} onClear={() => setMessage(undefined)} />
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
            <Tabs.Content value='analyst' asChild>
              <Panel.Body>
                <Analyst />
              </Panel.Body>
            </Tabs.Content>
          </Panel.Root>
        </Tabs.Root>
      </Splitter.Panel>
    </Splitter.Root>
  );
};
