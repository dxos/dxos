//
// Copyright 2026 DXOS.org
//

import { type Extension, type Mode } from './Extension.ts';
import * as Goals from './Goals.ts';

/** The mode of the turn a person's prompt reaches first: it plans the prompt into goals and does no work. */
export const SUPERVISOR: Mode = {
  name: 'supervisor',
  instruction:
    'Plan, do not work. Record what the message asks for as goals: add them, change their state, cancel what no ' +
    'longer applies. Then stop without answering the message; a worker turn follows and does the goals.',
  allowed: Goals.TOOLS,
};

/** The mode of every other turn: it does the goals and marks them. */
export const WORKER: Mode = {
  name: 'worker',
  instruction: 'Do the open goals, and mark each one as you go.',
};

/**
 * The supervisor extension, which needs the goals extension: a prompt from outside reaches a supervisor turn before
 * any work starts, and that turn can change goals and nothing else. Everything the agent queues for itself, an
 * alarm and a tool result go to a worker.
 */
export const extension = (): Extension => ({
  name: 'supervisor',
  route: (entry) => (entry.kind === 'prompt' && entry.external ? SUPERVISOR : WORKER),
});
