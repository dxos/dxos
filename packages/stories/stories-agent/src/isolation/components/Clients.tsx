//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { type TaskColumn, TaskList } from '@dxos/react-ui-task';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { type ClientFixture, type ClientKey, CLIENTS } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { ClientFacts } from './Facts.tsx';
import { useFacts, useMessages, useTasks } from './hooks.ts';
import { ListPanel, type ListRow } from './ListPanel.tsx';
import { STAGES, stageOf, taskTree } from './stages.ts';

const COLUMNS: readonly TaskColumn[] = ['status', 'title'];

const ClientMessages = ({ client }: { client: ClientKey }) => {
  const { desk } = useDesk();
  const { space, feed } = desk.client(client);
  const messages = useMessages(space, feed);
  const facts = useFacts(space);
  const { tasks, version } = useTasks(useMemo(() => [space], [space]));
  const rows = useMemo<ListRow[]>(
    () =>
      messages.map((message) => {
        const { label, icon } = STAGES[stageOf(message, facts, tasks)];
        return { id: message.id, label: `${message.properties?.subject}`, description: label, icon };
      }),
    [messages, facts, tasks, version],
  );
  return (
    <ListPanel
      title='Messages'
      rows={rows}
      empty={{ icon: 'ph--envelope-simple--regular', label: 'No mail yet.' }}
      testId={`desk.messages.${client}`}
    />
  );
};

/** One client's tasks with their steps, newest first. */
export const ClientTasks = ({ client }: { client: ClientKey }) => {
  const { desk } = useDesk();
  const { space } = desk.client(client);
  const { tasks, version } = useTasks(useMemo(() => [space], [space]));
  const ordered = useMemo(() => taskTree(tasks), [tasks, version]);
  return (
    <Panel.Root data-testid={`desk.tasks.${client}`}>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Tasks</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        {tasks.length === 0 ? (
          <Status.Empty icon='ph--list-checks--regular'>No tasks yet.</Status.Empty>
        ) : (
          <TaskList.Root tasks={ordered} hierarchical columns={COLUMNS}>
            {/* The body is no flex container, so the list must fill it to be bounded: rows scroll inside it. */}
            <TaskList.Viewport classNames='dx-expand'>
              <TaskList.Content />
            </TaskList.Viewport>
          </TaskList.Root>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};

type ClientPanelProps = {
  client: ClientFixture;
  /** Whether this client is the only one shown. */
  wide: boolean;
  onWide: (wide: boolean) => void;
};

/** All the desk knows of one client: its messages, its tasks and its facts, from its own space. */
export const ClientPanel = ({ client: { key, name, icon, hue }, wide, onWide }: ClientPanelProps) => {
  const label = wide ? 'Show every client' : `Show ${name} only`;
  return (
    <Panel.Root classNames='overflow-hidden border border-separator rounded-md' data-testid={`desk.client.${key}`}>
      <Panel.Header>
        {/* The panel frames the card, so the card adds no inset and its columns are those of the rows below. */}
        <Card.Root grid border={false} classNames='border-0 px-0' data-testid={`desk.client.${key}.header`}>
          <Card.Header>
            <Layout.Block>
              <Icon.Icon icon={icon} hue={hue} />
            </Layout.Block>
            <Card.Title truncate>{name}</Card.Title>
            <Button.Root
              variant='ghost'
              icon={wide ? 'ph--arrows-in--regular' : 'ph--arrows-out--regular'}
              iconOnly
              label={label}
              data-testid={`desk.wide.${key}`}
              onClick={() => onWide(!wide)}
            />
          </Card.Header>
        </Card.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <Layout.Grid
          grow
          {...(wide ? { cols: 3 } : { rows: 3 })}
          classNames={wide ? 'divide-x divide-separator' : 'divide-y divide-separator'}
        >
          <ClientMessages client={key} />
          <ClientTasks client={key} />
          <ClientFacts client={key} />
        </Layout.Grid>
      </Panel.Body>
    </Panel.Root>
  );
};

/** The clients side by side, each from its own space. Opening one shows it alone, full width. */
export const Clients = () => {
  const [wide, setWide] = useState<ClientKey>();
  const shown = wide ? CLIENTS.filter(({ key }) => key === wide) : CLIENTS;
  return (
    <Layout.Columns minColumnWidth={22} maxColumns={shown.length} gap={0.5} follow={false} classNames='dx-fill p-2'>
      {shown.map((client) => (
        <ClientPanel
          key={client.key}
          client={client}
          wide={wide !== undefined}
          onWide={(wide) => setWide(wide ? client.key : undefined)}
        />
      ))}
    </Layout.Columns>
  );
};
