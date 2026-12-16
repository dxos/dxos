---
'@dxos/link': minor
'@dxos/plugin-connector': minor
---

A connector sync now shows as running from the moment it is fired until its backfill completes, across every continuation run, and a meter no run takes over fails with a timeout error. A mail backfill's progress total is counted once, kept on the cursor (`Cursor.readBacklog` / `writeBacklog`) and counted down by later runs; it never falls short of the mail left, so the bar cannot finish early. A run-scope cancel in the progress trace sink hides the cancelled run by its `runId`, and the swarm remote trace monitor resubscribes with backoff after a transport failure. Breaking: `withPendingSyncMonitor` and its `PENDING_SYNC_*` constants moved from `@dxos/plugin-inbox/MailSync` to `@dxos/plugin-connector/Binding` as `withPendingSyncMonitors`.
