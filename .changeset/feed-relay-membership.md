---
'@dxos/echo': minor
---

`MemoryEdgeFeeds`, the in-memory stand-in for EDGE feed sync, gives a space's feeds only to its members, and refuses what a `READER` writes to them. Breaking: `connect()` now requires a `SpaceMembership`, the client's identity and the member roles in the spaces it holds.
