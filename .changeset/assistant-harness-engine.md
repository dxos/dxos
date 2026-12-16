---
'@dxos/assistant': minor
'@dxos/agent-runtime': minor
---

The agent loop is now `Harness` in `@dxos/assistant`: the queue, turns, tool calls, request hooks, delegation and
wakes of one conversation, stepped by its host through `submit`, `run`, `childExited`, `stop` and `close`.
`SessionProcess` binds it to the process API.

Breaking: `Delegation` and `DelegationStrategy` moved from `@dxos/agent-runtime` to `@dxos/assistant`.
