//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { OpaqueToolkit } from '@dxos/ai';

import { type Extension, type Mode, modeNote } from './Extension.ts';
import * as Goals from './Goals.ts';

export const START_WORK = 'start_work';

/** The mode of the turn a person's prompt reaches first: it plans the prompt into goals and does no work. */
export const SUPERVISOR: Mode = {
  name: 'supervisor',
  instruction:
    'Plan, do not work. Record what the message asks for as goals: add them, change their state, cancel what no ' +
    `longer applies. Then call ${START_WORK}, and write no reply before it.`,
  allowed: [...Goals.TOOLS, START_WORK],
};

/** The mode of every other turn: it does the goals and marks them. */
export const WORKER: Mode = {
  name: 'worker',
  instruction: 'Do the open goals, and mark each one as you go.',
};

const StartWork = Tool.make(START_WORK, {
  description:
    'Ends planning and switches to worker mode, where every tool is available. Call it once the goals say what ' +
    'the message asks for.',
  parameters: Tool.EmptyParams,
  success: Schema.String,
});

const SupervisorToolkit = Toolkit.make(StartWork);

/**
 * The supervisor extension, which needs the goals extension: a prompt from outside reaches a supervisor turn before
 * any work starts, and that turn can change goals and nothing else until it calls {@link START_WORK}. Everything
 * the agent queues for itself, an alarm and a tool result go to a worker.
 */
export const extension = (): Extension => ({
  name: 'supervisor',
  tools: OpaqueToolkit.make(
    SupervisorToolkit,
    SupervisorToolkit.toLayer({ [START_WORK]: () => Effect.succeed(modeNote(WORKER)) }),
  ),
  switches: { [START_WORK]: WORKER },
  route: (entry) => (entry.kind === 'prompt' && entry.external ? SUPERVISOR : WORKER),
});
