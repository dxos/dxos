---
'@dxos/echo-host': patch
---

A feed item written locally now gets its position in the query index once the position authority assigns it. Before, the index kept such an item unpositioned, so `Filter.feedCursor` never returned it, `Feed.getCursor` stayed empty and feed triggers never fired for it.
