---
'@dxos/assistant': minor
'@dxos/agent-runtime': minor
'@dxos/plugin-assistant': minor
---

The agent loop is now `Harness` in `@dxos/assistant`: the queue, turns, tool calls, request hooks, delegation and
wakes of one conversation, stepped by its host through `submit`, `run`, `childExited`, `stop` and `close`.
`SessionProcess` binds it to the process API, and a session's turns come from a `TurnProducer`.

Two opt-in extensions build on it: steps the agent keeps for a conversation, and a supervisor turn that plans each
prompt into steps and hands over with `start_work`, so the same turn then does them. Experimental assistant settings turn them on, and a chat lists its steps
above the prompt.

Breaking: `Delegation`, `DelegationStrategy`, `TurnProducer`, `TurnRequest`, `MakeTurnProducer`,
`MakeTurnProducerOptions`, `makeAiSessionTurnProducer`, `ThreadingOptions`, `Tenant`, `tenantOf`, `LaneRunner`,
`runLanes` and `DEFAULT_THREAD_LIMIT` moved from `@dxos/agent-runtime` to `@dxos/assistant`. Import them from
`@dxos/assistant`.
