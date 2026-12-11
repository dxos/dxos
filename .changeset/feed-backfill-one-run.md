---
'@dxos/compute-runtime': patch
---

A feed trigger's catch-up now traces as one run: every batch after the first carries the first batch's pid as `runId`, until a page comes back short, a batch fails, or the cursor is reset. `TriggerExecutionResult` now reports the invocation's `pid` and `runId`.
