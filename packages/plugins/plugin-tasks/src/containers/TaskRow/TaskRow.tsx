//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import { TaskList } from '@dxos/react-ui-task';
import { type Task } from '@dxos/types';

import { useDelegateActions, useTaskActions, useTaskAspect, useTaskMembers, useTaskUpdate } from '../../hooks/index.ts';

export type TaskRowProps = {
  subject: Task.Task;
};

/**
 * One task as a list row — status, title, assignee and the contributed actions menu — for a task shown
 * beside the object it relates to (e.g. under the email it was extracted from).
 */
export const TaskRow = ({ subject: task }: TaskRowProps) => {
  const readonly = ToolkitHooks.useReadOnly();
  const spaceId = Obj.getDatabase(task)?.spaceId;
  const getTaskActions = useTaskActions();
  const getDelegateActions = useDelegateActions();
  const handleUpdate = useTaskUpdate(spaceId);
  const members = useTaskMembers(spaceId);
  const renderAspect = useTaskAspect();
  const tasks = useMemo(() => [task], [task]);
  const working = ToolkitHooks.useWorkingTasks(tasks);

  // Ungrouped: one row needs no status heading, and its own status control already says it.
  return (
    <TaskList.Root
      tasks={tasks}
      flush
      groupByStatus={false}
      working={working}
      members={members}
      renderAspect={renderAspect}
      getTaskActions={readonly ? undefined : getTaskActions}
      getDelegateActions={readonly ? undefined : getDelegateActions}
      onTaskUpdate={readonly ? undefined : handleUpdate}
    >
      <TaskList.Content />
    </TaskList.Root>
  );
};
