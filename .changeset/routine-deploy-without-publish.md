---
'@dxos/compute-runtime': patch
'@dxos/plugin-routine': patch
---

Enabling a routine or pipeline no longer publishes its script as a function: its trigger keeps running the Script, so an edit takes effect from the next run, locally and on EDGE (`PublishRoutine` is deprecated). Reset now rewinds a pipeline whose trigger runs on EDGE, through the new `ResetRoutine` operation, and the follow-ups example script no longer files the same task twice.
