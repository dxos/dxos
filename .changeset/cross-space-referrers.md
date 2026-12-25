---
'@dxos/echo': patch
'@dxos/plugin-document': patch
---

Queries that follow references or relations no longer fail when a hit lives in another space, and `referencedBy` ignores a referrer in another space unless its reference names the queried space. A space deleted on EDGE is no longer polled for credentials, and old drawings with box-shaped sizes migrate without one bad drawing stopping the rest of the space.
