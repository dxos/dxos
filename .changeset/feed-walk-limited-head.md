---
'@dxos/echo-host': patch
'@dxos/feed': patch
---

`Feed.walk` with a `limit` reads from the start of the walk in its direction and stops after `limit` items, so asking for the newest item of a long feed no longer reads every block of it. The feed store adds an index of each block's payload `id` (migration 0007), built once on upgrade.

A live query that reads a feed from the store, such as a walk of every branch, now re-runs when that feed gets blocks on any branch or has positions assigned. Before, it re-ran only on main-branch writes the index saw, so a walk could stay stale while an agent wrote on its own branch.
