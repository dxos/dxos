---
'@dxos/plugin-discord': patch
---

plugin-discord's `sendMessage`, `sendDirectMessage` and `addReaction` operations take `agent` as optional: left out, they act as the agent that is running, read from `Agent.Service`, and fail asking for `agent` when no agent is running. They now declare `Agent.Service`, which EDGE serves to a bundle operation only when it is declared, so a host that resolves declared services must provide it (plugin-assistant does).
