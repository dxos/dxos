//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useEffect, useMemo, useState } from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Steps } from '@dxos/assistant';
import type * as Agent from '@dxos/compute/Agent';
import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { type TaskArrangement } from '@dxos/react-ui-task';
import { Task } from '@dxos/types';

import { FINISHED, type OrderedItem, arrangeTasks, nextHiddenAt } from './task-order.ts';

export type ChatTasks = {
  tasks: readonly Task.Task[];
  /** Time spent on each task and step, by id. */
  timings: Steps.View['timings'];
  /** Ids of the tasks and steps an agent is at work on now. */
  working: ReadonlySet<string>;
  /** Puts the rows in the chat's order, and leaves out those that finished a while ago. */
  arrange: TaskArrangement;
  /** How many of the tasks and steps are finished, shown or not. */
  done: number;
  total: number;
};

/**
 * The chat's tasks with the time spent on them and on the agent's steps, how many of both are finished, and the
 * arrangement of their rows, which changes as finished ones come due to leave the list. `active` says a turn of the
 * chat runs, which the chat knows before its process is listed.
 */
export const useChatTasks = (chat: Agent.Session | undefined, steps: Steps.View, active: boolean): ChatTasks => {
  // Both the chat (membership) and each ref (row objects): a query re-emits only on membership.
  const [chatSnapshot] = useObject(chat);
  const taskRefs = chatSnapshot?.tasks;
  const tasks = useAtomValue(
    useMemo(() => Atom.make((get) => Task.dedupeById((taskRefs ?? []).map((ref) => get(ref.atom)))), [taskRefs]),
  );

  // Every task's status is read here, since one changed while no agent ran is not among the session's events.
  const { items, timings, changed, done } = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) => {
          const items: readonly OrderedItem[] = [...tasks.map((task) => get(Obj.atom(task))), ...steps.steps];
          const { timings, changed } = Steps.withTasks(steps, tasks);
          const done = items.filter(({ status }) => status && FINISHED.has(status)).length;
          return { items, timings, changed, done };
        }),
      [steps, tasks],
    ),
  );
  // Steps are the session's own, so they are worked on while it is; a task may be another session's.
  const running = ToolkitHooks.useSessionRunning(chat);
  const atWork = active || running;
  const workingTasks = ToolkitHooks.useWorkingTasks(tasks, atWork ? chat : undefined);
  const working = useMemo(
    () => (atWork ? new Set([...workingTasks, ...steps.steps.map(({ id }) => id)]) : workingTasks),
    [atWork, workingTasks, steps],
  );

  const total = tasks.length + steps.steps.length;

  // The time the rows are arranged at, moved on whenever one is due to leave: no event of the chat marks that moment.
  const [now, setNow] = useState(() => Date.now());
  const hiddenAt = nextHiddenAt(items, changed, now);
  useEffect(() => {
    if (hiddenAt === undefined) {
      return;
    }
    const timer = setTimeout(() => setNow(Math.max(hiddenAt, Date.now())), Math.max(0, hiddenAt - Date.now()));
    return () => clearTimeout(timer);
  }, [hiddenAt]);
  // `items` is a new array whenever a status changes, which the arrangement reads from the tasks themselves.
  const arrange = useMemo(() => arrangeTasks(changed, now), [items, changed, now]);

  return { tasks, timings, working, arrange, done, total };
};
