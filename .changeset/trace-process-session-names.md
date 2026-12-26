---
'@dxos/react-ui-trace': minor
'@dxos/plugin-assistant': minor
---

The trace panel's process list files processes under the objects they work for, named and drawn as in the sidebar: agent, session, process for a chat's agent, and mailbox, routine, script for a triggered run. Agents show their session's name again instead of "Agent". `ProcessTree` and `TracePanel` take a `describe` prop in place of `resolveLabel`, and a process fired by a trigger names it in `Process.TriggerAnnotation`.
