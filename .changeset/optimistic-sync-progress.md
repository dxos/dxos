---
'@dxos/compute-runtime': patch
---

A connector sync shows as running from the moment it is fired, on every path that fires it, and stays visible across continuation batches until the backfill completes. A meter no run takes over fails with a timeout error 70 s after the request ends. `withPendingSyncMonitor` and its `PENDING_SYNC_*` constants moved from `@dxos/plugin-inbox/MailSync` to `@dxos/plugin-connector/Binding` as `withPendingSyncMonitors`. The swarm remote trace monitor resubscribes with backoff after a transport failure instead of ending.
