//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import { Steps } from '@dxos/assistant';
import type * as Agent from '@dxos/compute/Agent';
import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { Task } from '@dxos/types';

/** Statuses that count towards the list's progress. */
const FINISHED: ReadonlySet<Task.Status> = new Set<Task.Status>(['done', 'duplicate', 'cancelled', 'failed']);

export type ChatTasks = {
  tasks: readonly Task.Task[];
  /** Time spent on each task and step, by id. */
  timings: Steps.View['timings'];
  /** How many of the tasks and steps are finished. */
  done: number;
  total: number;
};

/** The chat's tasks, with the time spent on them and on the agent's steps, and how many of both are finished. */
export const useChatTasks = (chat: Agent.Session | undefined, steps: Steps.View): ChatTasks => {
  // Both the chat (membership) and each ref (row objects): a query re-emits only on membership.
  const [chatSnapshot] = useObject(chat);
  const taskRefs = chatSnapshot?.tasks;
  const tasks = useAtomValue(
    useMemo(() => Atom.make((get) => Task.dedupeById((taskRefs ?? []).map((ref) => get(ref.atom)))), [taskRefs]),
  );

  // Every task's status is read here, since one changed while no agent ran is not among the session's events.
  const { timings, done } = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) => {
          const statuses = [...tasks.map((task) => get(Obj.atom(task))), ...steps.steps].map(({ status }) => status);
          return {
            timings: Steps.withTasks(steps, tasks).timings,
            done: statuses.filter((status) => status && FINISHED.has(status)).length,
          };
        }),
      [steps, tasks],
    ),
  );
  const total = tasks.length + steps.steps.length;

  return { tasks, timings, done, total };
};
