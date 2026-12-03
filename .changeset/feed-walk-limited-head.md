---
'@dxos/echo-host': patch
'@dxos/feed': patch
---

`Feed.walk` with a `limit` stops after `limit` items instead of reading the whole path, using a new index of block payload ids (migration 0007, built once on upgrade). A live query that reads a feed from the store, such as a walk of every branch, now re-runs on writes the index does not see, such as an agent writing on its own branch.
