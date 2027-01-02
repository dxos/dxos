---
'@dxos/echo': patch
---

`Ref.load` and `Ref.tryLoad` on a reference held by a feed item look in the database first, and in feeds only when the database does not hold the id. Before, each load read that whole feed and then queried every feed of the space. When a feed and the database hold objects with the same id, the database object always wins, as it does for `Ref.target`, and a deleted one hides the feed item. A relation stored in a feed now finds an endpoint in the database after a reload.
