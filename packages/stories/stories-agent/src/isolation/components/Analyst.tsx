//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as Layout from '@dxos/react-ui/Layout';
import { type Task } from '@dxos/types';

import { CLIENTS } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { RulebookFacts } from './Facts.tsx';
import { useTasks } from './hooks.ts';
import { ListPanel, type ListRow } from './ListPanel.tsx';

const askedAt = ({ history }: Task.Task): string => history?.at(0)?.date ?? '';

/** What the clients' agents asked the Rules analyst, newest first: all it ever sees of a client. */
const Requests = () => {
  const { desk } = useDesk();
  const spaces = useMemo(
    () => CLIENTS.map((client) => ({ ...client, space: desk.client(client.key).requests })),
    [desk],
  );
  const { tasks, version } = useTasks(useMemo(() => spaces.map(({ space }) => space), [spaces]));
  const rows = useMemo<ListRow[]>(
    () =>
      [...tasks]
        .sort((first, second) => askedAt(second).localeCompare(askedAt(first)))
        .map((task) => {
          const client = spaces.find(({ space }) => space.db.getObjectById(task.id) !== undefined);
          return {
            id: task.id,
            label: task.title,
            description: `${client?.agent ?? 'An agent'} · ${task.description ?? 'Being answered'}`,
            icon: task.status === 'done' ? 'ph--check--regular' : 'ph--hourglass--regular',
          };
        }),
    [tasks, version, spaces],
  );
  return (
    <ListPanel
      title='Requests'
      rows={rows}
      empty={{ icon: 'ph--question--regular', label: 'No requests yet.' }}
      testId='desk.analyst.requests'
    />
  );
};

/** The Rules analyst: what it was asked, and the Rulebook that it alone reads. */
export const Analyst = () => (
  <Layout.Grid cols={2} classNames='dx-fill divide-x divide-separator'>
    <Requests />
    <RulebookFacts />
  </Layout.Grid>
);
