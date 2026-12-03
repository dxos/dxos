---
'@dxos/plugin-discord': minor
'@dxos/agent-runtime': patch
---

plugin-discord's `sendMessage`, `sendDirectMessage` and `addReaction` operations take `agent` as optional: left out, they act as the agent that is running, read from `Agent.Service`, and fail asking for `agent` when no agent is running. They now declare `Agent.Service`, so EDGE runs them in the caller's conversation.

`Agent.currentAgent` from agent-runtime's `AgentService` falls back to the agent the current session runs as when the process carries no `AgentAnnotation`, as EDGE's bundle host already answers. EDGE's operation-service stamps a conversation's process with its session alone, so before this the running agent read as none there.

Breaking: a host that resolves declared services before the handler runs (the app's `OperationInvoker`, the process manager) now refuses these operations when it has no `Agent.Service`, even when the call names `agent`. Such a host must provide `Agent.Service`, for example by loading plugin-assistant; plugin-discord does not depend on it, so Composer with the Assistant plugin turned off cannot run these operations.
