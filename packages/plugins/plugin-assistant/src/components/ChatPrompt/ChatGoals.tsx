//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useRef } from 'react';

import { type Goals } from '@dxos/assistant';
import { type TaskColumn, TaskList } from '@dxos/react-ui-task';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import type * as Util from '@dxos/react-ui/Util';
import { Task } from '@dxos/types';
import { mx } from '@dxos/ui-theme';

import { AssistantNamespace } from '../../namespace.ts';

const CHAT_GOALS_NAME = 'Chat.Goals';

/** The task status each goal state is drawn as, so a goal and a task in the same state look the same. */
const STATUS: Record<Goals.State, Task.Status> = {
  backlog: 'backlog',
  todo: 'todo',
  active: 'started',
  blocked: 'blocked',
  completed: 'done',
  cancelled: 'cancelled',
  failed: 'failed',
};

const FINISHED: ReadonlySet<Goals.State> = new Set<Goals.State>(['completed', 'cancelled', 'failed']);

const COLUMNS: readonly TaskColumn[] = ['status', 'title'];

/** Rows the list shows before it scrolls. */
const ROWS = 8;

export type ChatGoalsProps = Util.ThemedClassName<{
  /** The goals in the order the agent added them. Plain values, so every state can be shown without an agent. */
  goals: readonly Goals.Goal[];
}>;

/**
 * The goals the agent keeps for a chat: what it will do, what it is doing and what it is waiting on, in the order
 * it planned them. They are read-only rows of the list the chat's tasks are in, on the same surface, so the two read
 * alike above the prompt. Renders nothing while there are none, so a chat without goals looks as it did.
 */
export const ChatGoals = ({ classNames, goals }: ChatGoalsProps) => {
  const { t } = Hooks.useTranslation(AssistantNamespace.key);
  const tasks = useGoalTasks(goals);
  const notes = useMemo(() => new Map(tasks.map((task, index) => [task.id, goals[index].note])), [tasks, goals]);
  const renderNote = useCallback(
    (task: Task.Task) => {
      const note = notes.get(task.id);
      return note && <span className='pb-1 text-xs text-description'>{note}</span>;
    },
    [notes],
  );

  if (goals.length === 0) {
    return null;
  }

  const done = goals.filter((goal) => FINISHED.has(goal.state)).length;
  return (
    <div
      role='group'
      aria-label={t('goals.title')}
      data-testid='assistant.chat-goals'
      className={mx('dx-group-surface border border-separator-subtle rounded-sm px-1 text-fg-muted', classNames)}
    >
      <Layout.Flex align='center' justify='between' classNames='px-2 pt-1 text-xs text-description'>
        <span>{t('goals.title')}</span>
        <span data-testid='assistant.chat-goals.progress'>
          {t('goals.progress.label', { done, total: goals.length })}
        </span>
      </Layout.Flex>
      <TaskList.Root
        tasks={tasks}
        showGroupLabels={false}
        flush
        columns={COLUMNS}
        showMnemonics={false}
        renderAspect={renderNote}
      >
        <TaskList.Viewport rows={ROWS}>
          <TaskList.Content />
        </TaskList.Viewport>
      </TaskList.Root>
    </div>
  );
};

ChatGoals.displayName = CHAT_GOALS_NAME;

/**
 * The goals as unstored tasks. An unchanged goal keeps its task, so its row stays mounted; a changed one takes a new
 * task, since a row reads its task by identity.
 */
const useGoalTasks = (goals: readonly Goals.Goal[]): readonly Task.Task[] => {
  const cacheRef = useRef(new Map<string, Task.Task>());
  return useMemo(
    () =>
      goals.map(({ id, title, state }) => {
        const status = STATUS[state];
        const cached = cacheRef.current.get(id);
        if (cached && cached.title === title && cached.status === status) {
          return cached;
        }
        const task = Task.make({
          title,
          status,
          // Only the agent works a goal, which is what makes a started one spin.
          delegate: { role: 'assistant' },
        });
        cacheRef.current.set(id, task);
        return task;
      }),
    [goals],
  );
};
