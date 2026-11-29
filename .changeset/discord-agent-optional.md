---
'@dxos/plugin-discord': minor
---

plugin-discord's `sendMessage`, `sendDirectMessage` and `addReaction` operations take `agent` as optional: left out, they act as the agent that is running, read from `Agent.Service`, and fail asking for `agent` when no agent is running. They now declare `Agent.Service`, because EDGE serves it to a bundle operation only when the operation declares it.

Breaking: a host that resolves declared services before the handler runs (the app's `OperationInvoker`, the process manager) now refuses these operations when it has no `Agent.Service`, even when the call names `agent`. Such a host must provide `Agent.Service`, for example by loading plugin-assistant; plugin-discord does not depend on it, so Composer with the Assistant plugin turned off cannot run these operations.
