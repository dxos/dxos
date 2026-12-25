---
'@dxos/react-ui-trace': minor
---

The trace panel's process list groups processes under the objects they work for, named and drawn as in the sidebar: agent, session, process for a chat's agent, and mailbox, routine, script for a triggered run. `ProcessTree` and `TracePanel` take a `describe` prop in place of `resolveLabel`, and `getProcessSession` tells which session a process belongs to.
