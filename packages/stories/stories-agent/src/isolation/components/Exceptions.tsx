//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import * as Splitter from '@dxos/react-ui/Splitter';
import { Task } from '@dxos/types';

import { REASON_LABELS, isWaiting, reasonOf } from '../desk/index.ts';
import { clientOf } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { useSpaces, useTasks } from './hooks.ts';
import { ListPanel, type ListRow } from './ListPanel.tsx';
import { TaskDetail } from './TaskDetail.tsx';

const askedAt = (task: Task.Task): string => Task.getPendingQuestions(task.history).at(0)?.date ?? '';

/** The tasks that wait for the operator, oldest first. */
export const useExceptions = () => {
  const { tasks, version } = useTasks(useSpaces());
  const waiting = useMemo(
    () => tasks.filter(isWaiting).sort((first, second) => askedAt(first).localeCompare(askedAt(second))),
    [tasks, version],
  );
  return { waiting, version };
};

/** The operator's queue. Answering a task lets its agent go on, and takes it off the list. */
export const Exceptions = () => {
  const { desk } = useDesk();
  const { waiting, version } = useExceptions();
  const [selected, setSelected] = useState<string>();
  // With nothing chosen, or once the chosen one is answered, the oldest is next.
  const current = waiting.find(({ id }) => id === selected) ?? waiting.at(0);
  const rows = useMemo<ListRow[]>(
    () =>
      waiting.map((task) => {
        const client = desk.clientOf(task);
        const reason = reasonOf(task);
        return {
          id: task.id,
          label: task.title,
          description: `${client ? clientOf(client).name : 'Desk'} · ${reason ? REASON_LABELS[reason] : 'Question'}`,
          icon: client ? clientOf(client).icon : 'ph--tray--regular',
        };
      }),
    [desk, waiting],
  );
  return (
    <Splitter.Root orientation='horizontal' defaultSize={24} resizable minSize={16} classNames='dx-fill'>
      <Splitter.Panel position='start'>
        <ListPanel
          title='Waiting for you'
          rows={rows}
          empty={{ icon: 'ph--hand-palm--regular', label: 'Nothing to decide.' }}
          testId='desk.exceptions'
          selected={current?.id}
          onSelect={setSelected}
        />
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <TaskDetail task={current} version={version} />
      </Splitter.Panel>
    </Splitter.Root>
  );
};
