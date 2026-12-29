//
// Copyright 2026 DXOS.org
//

import { type TaskArrangement, type TaskNode } from '@dxos/react-ui-task';
import { type Task } from '@dxos/types';

/** Statuses of a task or step that is over, whatever came of it. */
export const FINISHED: ReadonlySet<Task.Status> = new Set<Task.Status>(['done', 'duplicate', 'cancelled', 'failed']);

const NOT_STARTED: ReadonlySet<Task.Status> = new Set<Task.Status>(['backlog', 'todo']);

/** How long a finished task or step stays in the chat's list. */
export const FINISHED_SHOWN_MS = 10 * 60_000;

/** When the status of each task and step last changed, in epoch milliseconds, by id. */
export type ChangeTimes = Readonly<Record<string, number>>;

/** A row of the chat's list as its order needs it. */
export type OrderedItem = { readonly id: string; readonly status?: Task.Status };

/** When a finished item leaves the list; undefined for one that is not finished, or whose time is not known. */
const hidesAt = ({ id, status = 'todo' }: OrderedItem, changed: ChangeTimes): number | undefined =>
  FINISHED.has(status) && changed[id] !== undefined ? changed[id] + FINISHED_SHOWN_MS : undefined;

const toItem = ({ id, task, step }: TaskNode): OrderedItem => ({ id, status: task?.status ?? step?.status });

/** Finished, then in progress, then every other status, then not started. */
const rank = ({ status = 'todo' }: OrderedItem): number =>
  FINISHED.has(status) ? 0 : status === 'started' ? 1 : NOT_STARTED.has(status) ? 3 : 2;

/**
 * The chat's order of its tasks and steps at `now`: among siblings, finished ones first, then those in progress, the
 * others, and those not started, each in the order they had. One finished {@link FINISHED_SHOWN_MS} ago is left out,
 * unless something beneath it still shows.
 */
export const arrangeTasks = (changed: ChangeTimes, now: number): TaskArrangement => {
  const arrange = (node: TaskNode): TaskNode => ({
    ...node,
    children: node.children
      .map(arrange)
      .filter((child) => child.children.length > 0 || (hidesAt(toItem(child), changed) ?? Infinity) > now)
      .sort((left, right) => rank(toItem(left)) - rank(toItem(right))),
  });
  return arrange;
};

/** When, after `now`, the next of `items` leaves the list; undefined while none is due to. */
export const nextHiddenAt = (items: readonly OrderedItem[], changed: ChangeTimes, now: number): number | undefined => {
  const times = items.map((item) => hidesAt(item, changed)).filter((time) => time !== undefined && time > now);
  return times.reduce<number | undefined>(
    (next, time) => (time !== undefined && (next === undefined || time < next) ? time : next),
    undefined,
  );
};
