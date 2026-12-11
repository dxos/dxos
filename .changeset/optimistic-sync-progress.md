---
'@dxos/app-toolkit': patch
'@dxos/compute-runtime': patch
'@dxos/plugin-connector': patch
---

A connector sync shows as running from the moment it is fired, on every path that fires it, and stays visible across continuation batches until the backfill completes. A meter no run takes over fails with a timeout error 70 s after the request ends. A mail backfill's progress total is now counted rather than guessed from the first batch, and never falls short of the mail left, so the bar cannot finish early: Gmail's backfill window is counted rather than estimated, committed mail is left out of the count, the count is kept on the cursor (`Cursor.readBacklog` / `writeBacklog`), and later batches count it down. `withPendingSyncMonitor` and its `PENDING_SYNC_*` constants moved from `@dxos/plugin-inbox/MailSync` to `@dxos/plugin-connector/Binding` as `withPendingSyncMonitors`. The swarm remote trace monitor resubscribes with backoff after a transport failure instead of ending. A run-scope cancel in the progress trace sink hides the cancelled run by its `runId` and lets every other run through.
