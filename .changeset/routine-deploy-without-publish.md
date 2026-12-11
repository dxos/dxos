---
'@dxos/compute-runtime': patch
'@dxos/plugin-routine': patch
---

Enabling a routine or pipeline no longer publishes its script as a function: its trigger keeps running the Script, so an edit takes effect from the next run, locally and on EDGE (`PublishRoutine` is deprecated). Reset now rewinds a pipeline whose trigger runs on EDGE, through the new `ResetRoutine` operation, and a switched-off feed trigger can run its pending batches locally. In the assistant chat, each code-mode `eval` call carries a title the model gives it, and a tool call that is still streaming joins its run instead of rendering below it.
