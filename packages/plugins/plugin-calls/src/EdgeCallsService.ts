//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

export {
  AGENT_WS_PROTOCOL,
  AGENT_WS_URL,
  AgentConnectError,
  type AgentGrant,
  type AgentSocket,
  type AgentSocketConnect,
  type AgentSocketHandlers,
  CLOSE_LEAVE,
  type EdgeCallsBackend,
  type EdgeCallsServiceOptions,
  PING_INTERVAL,
  PING_TIMEOUT,
  RESUME_GRACE,
  SESSION_START_TIMEOUT,
  makeEdgeCallsService as make,
  workerdAgentSocket,
} from './calls/edge-calls-service.ts';
