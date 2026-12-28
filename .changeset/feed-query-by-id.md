---
'@dxos/echo': minor
---

Add `FeedStore.queryItems`, which reads the blocks of named items by index. A query by id that covers feeds with indexing disabled, such as chats, now reads only the blocks of the objects it names, so a damaged block elsewhere in such a feed no longer fails it. Before, it read and decoded every block of every such feed in the space, and resolving a reference sends such a query.
