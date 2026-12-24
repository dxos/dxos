---
'@dxos/compute': patch
---

`Process.runUntilSettled` takes `waitForFutureAlarms`. A process facet's `drain` now waits only for alarms that are due, so a process idling on a timer no longer holds it; a plugin process that fails as it starts is reported FAILED instead of erroring every later call.
