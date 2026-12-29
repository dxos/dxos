//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { type Message, Task } from '@dxos/types';

import { deskMessageOf, isWaiting, messageOf } from '../desk/index.ts';

/** How far a message has come, read from the objects it led to and never from an agent's own state. */
export type MessageStage = 'delivered' | 'facts' | 'working' | 'waiting' | 'recorded' | 'drafted';

export const STAGES: Record<MessageStage, { readonly label: string; readonly icon: string }> = {
  delivered: { label: 'Delivered', icon: 'ph--tray-arrow-down--regular' },
  facts: { label: 'Facts recorded', icon: 'ph--quotes--regular' },
  working: { label: 'Agent working', icon: 'ph--robot--regular' },
  waiting: { label: 'Waiting for the operator', icon: 'ph--hand-palm--regular' },
  recorded: { label: 'Recorded, nothing asked', icon: 'ph--check--regular' },
  drafted: { label: 'Reply drafted', icon: 'ph--pencil-simple-line--regular' },
};

/** The root tasks made for a message of a client's mailbox. */
export const tasksOfMessage = (message: Message.Message, tasks: readonly Task.Task[]): Task.Task[] =>
  tasks.filter((task) => messageOf(task) === message.id);

export const stageOf = (
  message: Message.Message,
  facts: readonly Fact.Fact[],
  tasks: readonly Task.Task[],
): MessageStage => {
  const made = tasksOfMessage(message, tasks);
  if (made.some(isWaiting)) {
    return 'waiting';
  }
  if (made.length > 0) {
    return made.every(({ status }) => status === 'done') ? 'drafted' : 'working';
  }
  const source: string = Obj.getURI(message);
  const read = facts.filter((fact) => fact.attribution.source === source);
  if (read.length === 0) {
    return 'delivered';
  }
  return read.every((fact) => fact.illocution?.force !== 'directive') ? 'recorded' : 'facts';
};

/** A client's copy of a Desk message, found by the foreign key the router left on it. */
export const copyOf = (message: Message.Message, delivered: readonly Message.Message[]): Message.Message | undefined =>
  delivered.find((copy) => deskMessageOf(copy) === message.id);

const createdAt = (task: Task.Task): string => task.history?.at(0)?.date ?? '';

/** Tasks each followed by its steps, the newest task first. */
export const taskTree = (tasks: readonly Task.Task[]): Task.Task[] => {
  const children = Task.childIndex(tasks);
  return Task.rootTasks(tasks)
    .sort((first, second) => createdAt(second).localeCompare(createdAt(first)))
    .flatMap((task) => [task, ...children(task)]);
};
