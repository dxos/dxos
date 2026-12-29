//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { OpaqueToolkit } from '@dxos/ai';

import { type Extension, type Mode, modeNote } from './Extension.ts';
import * as Lanes from './Lanes.ts';
import * as Steps from './Steps.ts';

export const START_WORK = 'start_work';

/** The mode of the turn a person's prompt reaches first: it plans the prompt into steps and does no work. */
export const SUPERVISOR: Mode = {
  name: 'supervisor',
  instruction:
    'Plan, do not work. Record what the message asks for as steps: add them, change their status, cancel what no ' +
    'longer applies. Put the steps of a task under that task, and never record a task again as a step. ' +
    `Then call ${START_WORK}, and write no reply before it.`,
  allowed: [...Steps.TOOLS, START_WORK],
};

/** {@link SUPERVISOR} in a chat with parallel threads, where it also decides which thread does the work. */
export const THREADS_SUPERVISOR: Mode = {
  name: 'supervisor',
  instruction:
    `${SUPERVISOR.instruction} Other threads may be running (${Lanes.THREAD_LIST}). When one already does what the ` +
    `message asks, or would change the same things, call ${Lanes.THREAD_SEND} with \`finish\` instead of ` +
    `${START_WORK}. Stop a thread whose work the message makes unwanted, and delegate parts that can run on their own.`,
  allowed: [...Steps.TOOLS, ...Lanes.TOOLS, START_WORK],
};

/** The mode of every other turn: it does the steps and marks them. */
export const WORKER: Mode = {
  name: 'worker',
  instruction: 'Do the open steps, and mark each one as you go.',
};

const StartWork = Tool.make(START_WORK, {
  description:
    'Ends planning and switches to worker mode, where every tool is available. Call it once the steps say what ' +
    'the message asks for.',
  parameters: Tool.EmptyParams,
  success: Schema.String,
});

/** The tools the supervisor extension gives every turn. */
export const SupervisorToolkit = Toolkit.make(StartWork);

export type Options = {
  /**
   * Whether the chat runs parallel threads, which the supervisor then manages.
   * @default false
   */
  readonly threads?: boolean;
};

/**
 * The supervisor extension, which needs the steps extension: a prompt from outside reaches a supervisor turn before
 * any work starts, and that turn can change steps, manage threads and nothing else until it calls {@link START_WORK}.
 * Everything the agent queues for itself, an alarm and a tool result go to a worker.
 */
export const extension = ({ threads = false }: Options = {}): Extension => ({
  name: 'supervisor',
  tools: OpaqueToolkit.make(
    SupervisorToolkit,
    SupervisorToolkit.toLayer({ [START_WORK]: () => Effect.succeed(modeNote(WORKER)) }),
  ),
  switches: { [START_WORK]: WORKER },
  route: (entry) => (entry.kind === 'prompt' && entry.external ? (threads ? THREADS_SUPERVISOR : SUPERVISOR) : WORKER),
});
