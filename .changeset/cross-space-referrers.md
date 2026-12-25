---
'@dxos/echo': patch
---

A reactive query that follows references or relations no longer fails with `Result spaceId mismatch` when a hit lives in another space, and `referencedBy` ignores a referrer in another space unless its reference names the queried space. A space deleted on EDGE no longer logs an error or keeps being polled for credentials.
