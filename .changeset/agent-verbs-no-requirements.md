---
'@dxos/compute': minor
---

Every `Agent.Service` verb now requires only `Agent.Service`: session verbs (`Agent.open`, `waitForCompletion`, ...) take the database from the session. `Process.current` now reads the new `Process.CurrentProcess` reference, which each process handle sets on the context its handlers run with, so it no longer requires `Process.ManagerService`; `Manager.current` returns the same process.
