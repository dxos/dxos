---
'@dxos/schema': patch
---

A feed's unread marker reads one item per new message instead of the whole feed while the feed's items wait for an EDGE position. A walk of every branch accepts an `edge` cursor in `Filter.feedCursor`, and then gives only positioned items in position order.
