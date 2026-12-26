//
// Copyright 2026 DXOS.org
//

export * as AgentService from './AgentService.ts';
export * as EventRouter from './EventRouter.ts';
// `SessionProcess` itself, not just its key: a remote host (EDGE) puts the definition in its own
// process registry, so it has to be able to name it.
export {
  AgentInput,
  type ExtensionOptions,
  SESSION_PROCESS_KEY,
  SessionProcess,
  type SessionProcessDefinition,
  type SessionProcessOptions,
  makeInputMessage,
} from './session-process.ts';
export {
  type AgentDelegationPlan,
  type DelegationPlan,
  prepareAgentDelegation,
  prepareSessionDelegation,
} from './delegation.ts';
export { type McpEndpointOf, loadMcpServers } from './mcp-servers.ts';
export { mcpServerTypes } from '../mcp-server-types.ts';
export { agentProgressKey, withTurnStatus } from './turn-status.ts';
