---
'@dxos/echo': minor
---

Add `FeedStore.queryItems`, which reads the blocks of named items by index. A query by id that covers feeds with indexing disabled, such as chats, now reads only the blocks of the objects it names, so a damaged plaintext block elsewhere in such a feed no longer fails it. An encrypted block hides its item, so each one is still opened, and one that cannot be opened still fails the query. Before, it read and decoded every block of every such feed in the space, and resolving a reference sends such a query.
