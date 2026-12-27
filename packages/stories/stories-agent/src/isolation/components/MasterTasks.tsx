//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { type ActionGraphProps, ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import { type TaskColumn, TaskList } from '@dxos/react-ui-task';
import { Gantt } from '@dxos/react-ui-trace';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import * as Status from '@dxos/react-ui/Status';
import { Task } from '@dxos/types';

import { CLIENTS } from '../fixtures/index.ts';
import { agentTag } from './AgentTag.tsx';
import { useDesk } from './DeskProvider.tsx';
import { toGantt } from './gantt.ts';
import { useSpaces, useTasks } from './hooks.ts';
import { taskTree } from './stages.ts';
import { TaskDetail } from './TaskDetail.tsx';

const COLUMNS: readonly TaskColumn[] = ['status', 'title'];

type Group = { readonly id: string; readonly label: string; readonly icon: string; readonly tasks: Task.Task[] };

/** Every task of the desk and its clients: a group for each space, each task followed by its steps. */
const useGroups = () => {
  const { desk } = useDesk();
  const { tasks, version } = useTasks(useSpaces());
  const groups = useMemo<Group[]>(() => {
    const treeOf = (key: string | undefined) => taskTree(tasks.filter((task) => desk.clientOf(task) === key));
    return [
      ...CLIENTS.map(({ key, name, icon }) => ({ id: key, label: name, icon, tasks: treeOf(key) })),
      { id: 'desk', label: 'Desk', icon: 'ph--tray--regular', tasks: treeOf(undefined) },
    ].filter(({ tasks }) => tasks.length > 0);
  }, [desk, tasks, version]);
  return { groups, version };
};

const Timeline = ({ groups, onSelect }: { groups: readonly Group[]; onSelect: (id: string) => void }) => {
  const data = toGantt(groups);
  return data ? (
    <Gantt.Root {...data} axis='time' showNow={false} onLaneSelect={({ id }) => onSelect(id)} classNames='dx-fill'>
      <Gantt.Legend />
      <Gantt.Chart />
    </Gantt.Root>
  ) : (
    <Status.Empty icon='ph--chart-bar-horizontal--regular'>Nothing has started yet.</Status.Empty>
  );
};

/**
 * The master task list: the task tree of every client, with the agent on each row. It is the operator's query across
 * the spaces they belong to; no agent could make it, and no task is copied to make it.
 */
export const MasterTasks = () => {
  const { groups, version } = useGroups();
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState<'list' | 'timeline'>('list');
  const tasks = useMemo(() => groups.flatMap(({ tasks }) => tasks), [groups]);
  const roots = tasks.filter((task) => Task.getParentTask(task) === undefined);
  const open = roots.filter(({ status }) => status !== 'done').length;
  const title = roots.length > 0 ? `Tasks: ${open} open of ${roots.length}` : 'Tasks';
  const menu = useMenuBuilder(
    (): ActionGraphProps =>
      MenuBuilder.make()
        .text('title', { label: title })
        .action(
          'view',
          {
            label: view === 'list' ? 'Show the timeline' : 'Show the list',
            icon: view === 'list' ? 'ph--chart-bar-horizontal--regular' : 'ph--list-checks--regular',
            disposition: 'toolbar',
            testId: 'desk.view',
          },
          () => setView(view === 'list' ? 'timeline' : 'list'),
        )
        .build(),
    [title, view],
  );
  return (
    <Splitter.Root orientation='horizontal' anchor='end' defaultSize={28} resizable minSize={16} classNames='dx-fill'>
      <Splitter.Panel position='start'>
        <Panel.Root data-testid='desk.master'>
          <Panel.Header>
            <ActionToolbar {...menu} alwaysActive />
          </Panel.Header>
          <Panel.Body>
            {tasks.length === 0 ? (
              <Status.Empty icon='ph--list-checks--regular'>No tasks yet.</Status.Empty>
            ) : view === 'timeline' ? (
              <Timeline groups={groups} onSelect={setSelected} />
            ) : (
              <TaskList.Root
                tasks={tasks}
                groups={groups}
                hierarchical
                showDescription
                columns={COLUMNS}
                renderAspect={agentTag}
                selected={selected}
                onTaskSelect={(task) => setSelected(task?.id)}
              >
                {/* The body is no flex container, so the list must fill it to be bounded: rows scroll inside it. */}
                <TaskList.Viewport classNames='dx-expand'>
                  <TaskList.Content />
                </TaskList.Viewport>
              </TaskList.Root>
            )}
          </Panel.Body>
        </Panel.Root>
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <TaskDetail
          task={tasks.find(({ id }) => id === selected)}
          version={version}
          empty='Select a task to see its email, its sources and its reply.'
        />
      </Splitter.Panel>
    </Splitter.Root>
  );
};
