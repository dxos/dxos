---
'@dxos/compute-runtime': patch
---

A feed trigger's catch-up now traces as one run: every batch after the first carries the first batch's pid as `runId`, until the feed is caught up, a batch fails, or the cursor is reset. An invocation's `operation.end` now says `continues` when another invocation carries on its run, for a run-again request and for a catch-up batch with more of the feed behind it, so the run reads as still going between batches. The dispatcher passes the new `Process.SpawnOptions.continues` for a catch-up batch.
