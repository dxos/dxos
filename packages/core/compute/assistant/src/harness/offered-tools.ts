//
// Copyright 2026 DXOS.org
//

import type * as Tool from 'effect/ai/Tool';

import { ThreadToolkit } from '../session/index.ts';
import * as Lanes from './Lanes.ts';
import * as Steps from './Steps.ts';
import * as Supervisor from './Supervisor.ts';

/** The opt-in parts of a harness that give its turns tools. */
export type OfferedToolsOptions = {
  readonly steps?: boolean;
  /** Turns the steps on as well, which it plans in. */
  readonly supervisor?: boolean;
  /** Parallel threads. */
  readonly threads?: boolean;
};

/** The tools the harness itself offers the model in every request of a chat, beside those of the turn's producer. */
export const offeredTools = ({
  steps = false,
  supervisor = false,
  threads = false,
}: OfferedToolsOptions): readonly Tool.Any[] => [
  ...(steps || supervisor ? Object.values(Steps.StepToolkit.tools) : []),
  ...(supervisor ? Object.values(Supervisor.SupervisorToolkit.tools) : []),
  ...(threads
    ? [...Object.values(Lanes.LaneToolkit.tools), ...Object.values(ThreadToolkit.DelegateToolkit.tools)]
    : []),
];
