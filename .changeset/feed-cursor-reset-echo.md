---
'@dxos/compute-runtime': minor
---

Resetting a remote feed trigger writes `Feed.START` to its cursor in ECHO, as for a local one, and EDGE runs from that cursor. Breaking: `RemoteTriggerManager.Manager.resetTrigger`, `EdgeHttpClient.resetTrigger` and the EDGE reset endpoint they called are removed; call `Trigger.Manager.resetTrigger`, which needs the trigger's space database.

Deploy dxos/edge#1624 to an environment before a client built from this change reaches it: an older EDGE keeps its own cursor and silently ignores this reset. After that EDGE deploy, each remote feed trigger runs its feed once from the start, so a pipeline with external effects (posts, emails) repeats them once.
