//
// Copyright 2026 DXOS.org
//

import * as AgentDemo from '@dxos/plugin-compute-samples/AgentDemo';

import { type ProcessContextValue, makeProcessContext } from './process-context.tsx';

export type AgentContextValue = ProcessContextValue<AgentDemo.Input, AgentDemo.Input, AgentDemo.TranscriptEntry>;

const { Provider, useProcesses } = makeProcessContext<AgentDemo.Input, AgentDemo.Input, AgentDemo.TranscriptEntry>({
  name: 'Agent',
  definition: AgentDemo.Process,
});

/** Shares the agent processes between the story's modules. */
export const AgentProvider = Provider;

export const useAgents = useProcesses;
