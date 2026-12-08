---
'@dxos/compute-runtime': minor
---

Resetting a remote feed trigger writes `Feed.START` to its cursor in ECHO, as for a local one, and EDGE runs from that cursor. Breaking: `RemoteTriggerManager.Manager.resetTrigger`, `EdgeHttpClient.resetTrigger` and the EDGE reset endpoint they called are removed; call `Trigger.Manager.resetTrigger`, which needs the trigger's space database.
