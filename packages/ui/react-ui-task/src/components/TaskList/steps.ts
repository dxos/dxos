//
// Copyright 2026 DXOS.org
//

import { type Task } from '@dxos/types';

/**
 * A light task a session keeps for itself: a row of the tree that is a plain value rather than an object, so it has
 * none of the fields (or controls) a stored task does. Structural, so any host can render its own.
 */
export type TaskStep = {
  readonly id: string;
  readonly title: string;
  readonly status: Task.Status;
  /** The id of the step or the task it is part of; one the list does not hold leaves the step a root. */
  readonly parent?: string;
  /** Why it is blocked, or what completed it. */
  readonly note?: string;
};

/** Time spent on a row's item. */
export type TaskTime = {
  /** Milliseconds of the finished stretches of work. */
  readonly spent: number;
  /** When the stretch now running began, in epoch milliseconds; absent while nothing runs. */
  readonly since?: number;
};

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** `42s`, `4m 5s`, `2h 10m`: two units at most, so the column keeps one width. */
export const formatTime = (ms: number): string => {
  const time = Math.max(0, ms);
  if (time < MINUTE) {
    return `${Math.floor(time / SECOND)}s`;
  }
  return time < HOUR
    ? `${Math.floor(time / MINUTE)}m ${Math.floor((time % MINUTE) / SECOND)}s`
    : `${Math.floor(time / HOUR)}h ${Math.floor((time % HOUR) / MINUTE)}m`;
};
