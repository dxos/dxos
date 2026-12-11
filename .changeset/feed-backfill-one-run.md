---
'@dxos/compute-runtime': patch
---

A feed trigger's catch-up now traces as one run: every batch after the first carries the first batch's pid as `runId`, until the feed is caught up, a batch fails, or the cursor is reset. Each batch with more of the feed behind it sets the new `Trace.Meta.moreBatches`, so the run reads as still going between batches. `TriggerExecutionResult` now reports the invocation's `pid` and `runId`.
