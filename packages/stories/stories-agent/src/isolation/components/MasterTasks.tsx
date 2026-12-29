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
import { type Actor, Task } from '@dxos/types';

import { messageOf } from '../desk/index.ts';
import { ANALYST, CLIENTS } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { toGantt } from './gantt.ts';
import { useMessageIds, useSpaces, useTasks } from './hooks.ts';
import { taskTree } from './stages.ts';
import { TaskDetail } from './TaskDetail.tsx';

const COLUMNS: readonly TaskColumn[] = ['status', 'title', 'assignee'];

/** Each agent in a colour of its own, so a task's holder reads at a glance and delegated work stands out. */
const agentHue = ({ name }: Actor.Actor) =>
  name === ANALYST.name ? ANALYST.hue : CLIENTS.find(({ agent }) => agent === name)?.hue;

type Group = { readonly id: string; readonly label: string; readonly icon: string; readonly tasks: Task.Task[] };

/**
 * The tasks of the desk and its clients: a group for each space, each task followed by its steps. With a message, only
 * the tasks that came of it.
 */
const useGroups = (message: string | undefined) => {
  const { desk } = useDesk();
  const { tasks: all, version } = useTasks(useSpaces());
  const ids = useMessageIds(message);
  const tasks = useMemo(
    () =>
      message === undefined
        ? all
        : all.filter((task) => {
            const source = messageOf(Task.getParentTask(task) ?? task);
            return source !== undefined && ids.has(source);
          }),
    [all, message, ids, version],
  );
  const groups = useMemo<Group[]>(() => {
    const treeOf = (key: string | undefined) => taskTree(tasks.filter((task) => desk.clientOf(task) === key));
    return [
      ...CLIENTS.map(({ key, name, icon }) => ({ id: key, label: name, icon, tasks: treeOf(key) })),
      { id: 'desk', label: 'Desk', icon: 'ph--tray--regular', tasks: treeOf(undefined) },
    ].filter(({ tasks }) => tasks.length > 0);
  }, [desk, tasks, version]);
  return { groups, version };
};

type TimelineProps = { groups: readonly Group[]; selected?: string; onSelect: (id: string) => void };

const Timeline = ({ groups, selected, onSelect }: TimelineProps) => {
  const data = toGantt(groups);
  return data ? (
    <Gantt.Root
      {...data}
      axis='time'
      showNow={false}
      selected={selected}
      onLaneSelect={({ id }) => onSelect(id)}
      classNames='dx-fill'
    >
      <Gantt.Legend />
      <Gantt.Chart />
    </Gantt.Root>
  ) : (
    <Status.Empty icon='ph--chart-bar-horizontal--regular'>No tasks yet.</Status.Empty>
  );
};

export type MasterTasksProps = {
  /** Shows only the tasks that came of this Desk message. */
  message?: string;
  /** Shows every task again. */
  onClear?: () => void;
};

/**
 * The master task list: the task tree of every client, with the agent on each row. It is the operator's query across
 * the spaces they belong to; no agent could make it, and no task is copied to make it.
 */
export const MasterTasks = ({ message, onClear }: MasterTasksProps) => {
  const { groups, version } = useGroups(message);
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState<'list' | 'timeline'>('list');
  const tasks = useMemo(() => groups.flatMap(({ tasks }) => tasks), [groups]);
  const roots = tasks.filter((task) => Task.getParentTask(task) === undefined);
  const open = roots.filter(({ status }) => status !== 'done').length;
  // A message's own task needs no second click; the full list waits for a choice.
  const current = tasks.find(({ id }) => id === selected) ?? (message === undefined ? undefined : roots.at(0));
  const heading = message === undefined ? 'Tasks' : 'Tasks from this message';
  const title = roots.length > 0 ? `${heading}: ${open} open of ${roots.length}` : heading;
  const menu = useMenuBuilder((): ActionGraphProps => {
    const builder = MenuBuilder.make().text('title', { label: title });
    if (message !== undefined && onClear) {
      builder.action(
        'clear',
        {
          label: 'Show every task',
          icon: 'ph--funnel-x--regular',
          disposition: 'toolbar',
          testId: 'desk.clear',
        },
        onClear,
      );
    }
    return builder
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
      .build();
  }, [title, view, message, onClear]);
  return (
    <Splitter.Root orientation='horizontal' anchor='end' defaultSize={28} resizable minSize={16} classNames='dx-fill'>
      <Splitter.Panel position='start'>
        <Panel.Root data-testid='desk.master'>
          <Panel.Header>
            <ActionToolbar {...menu} alwaysActive />
          </Panel.Header>
          <Panel.Body>
            {tasks.length === 0 ? (
              <Status.Empty icon='ph--list-checks--regular'>
                {message === undefined ? 'No tasks yet.' : 'No tasks from this message.'}
              </Status.Empty>
            ) : view === 'timeline' ? (
              <Timeline groups={groups} selected={current?.id} onSelect={setSelected} />
            ) : (
              <TaskList.Root
                tasks={tasks}
                groups={groups}
                hierarchical
                showDescription
                columns={COLUMNS}
                getAssigneeHue={agentHue}
                selected={current?.id}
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
        <TaskDetail task={current} version={version} />
      </Splitter.Panel>
    </Splitter.Root>
  );
};
