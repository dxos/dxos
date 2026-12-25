//
// Copyright 2026 DXOS.org
//

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AgentIdentity from '@dxos/plugin-review/AgentIdentity';

/** The name a chat mentions the assistant by, or undefined where none is installed to reply. */
export const useAgentName = (): string | undefined => {
  const [runner] = Hooks.useCapabilities(AppCapabilities.ChatAgentRunner);
  const [identity = AgentIdentity.DEFAULT_AGENT_IDENTITY] = Hooks.useCapabilities(AgentIdentity.AgentIdentity);
  return runner && identity.name;
};
