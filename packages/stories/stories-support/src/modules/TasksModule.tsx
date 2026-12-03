//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import { type Database, Filter, Obj } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { Task, type TaskSet } from '@dxos/types';

import { ListModule, type ListRow } from './ListModule.tsx';
import { useSupport } from './SupportContext.tsx';

const TITLE = 'Tasks';
const EMPTY = 'No tasks yet.';
const TEST_ID = 'support.tasks';

/** A task given to an agent shows who has it; one left for a person shows why it was made. */
const holderOf = (task: Task.Task): string | undefined => {
  if (task.delegate?.role !== 'assistant') {
    return undefined;
  }
  const subject = task.delegate.subject?.peek();
  const who = (subject && Obj.getLabel(subject)) ?? 'an agent';
  return task.status === 'done' ? `Done by ${who}` : `Given to ${who}`;
};

const STATUS_ICON: Partial<Record<Task.Status, string>> = {
  started: 'ph--robot--regular',
  done: 'ph--check-square--regular',
};

type TaskRowsProps = {
  db: Database.Database;
  taskSet: TaskSet.TaskSet;
};

/** The set's tasks, newest first; the set's own list gives the order. */
const TaskRows = ({ db, taskSet }: TaskRowsProps) => {
  const tasks = useQuery(db, Filter.type(Task.Task));
  const [refs] = useObject(taskSet, 'tasks');
  // A query re-runs when tasks come and go, not when one changes; an agent taking or finishing a task changes it.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const unsubscribes = tasks.map((task) => Obj.subscribe(task, () => setVersion((value) => value + 1)));
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [tasks]);
  // A session named as a task's delegate may not be loaded yet; its label shows once it is.
  useEffect(() => {
    let active = true;
    for (const task of tasks) {
      const subject = task.delegate?.subject;
      if (subject && !subject.peek()) {
        // A session that no longer exists keeps the fallback label instead of rejecting.
        void subject.tryLoad().then((loaded) => {
          if (loaded && active) {
            setVersion((value) => value + 1);
          }
        });
      }
    }
    return () => {
      active = false;
    };
  }, [tasks, version]);
  const rows = useMemo<ListRow[]>(() => {
    const order = new Map(refs.map((ref, index) => [Task.refEntityId(ref), index]));
    return tasks
      .filter((task) => order.has(task.id))
      .sort((first, second) => (order.get(second.id) ?? 0) - (order.get(first.id) ?? 0))
      .map((task) => ({
        id: task.id,
        label: task.title,
        description: holderOf(task) ?? task.description?.split('\n')[0],
        icon: STATUS_ICON[task.status ?? 'todo'] ?? 'ph--check-square-offset--regular',
      }));
  }, [tasks, refs, version]);
  return <ListModule title={TITLE} rows={rows} empty={EMPTY} testId={TEST_ID} />;
};

/** The tasks made for people: every request, and every question the documents could not answer. */
export const TasksModule = () => {
  const support = useSupport();
  return support ? (
    <TaskRows db={support.space.db} taskSet={support.taskSet} />
  ) : (
    <ListModule title={TITLE} rows={[]} empty={EMPTY} testId={TEST_ID} />
  );
};
