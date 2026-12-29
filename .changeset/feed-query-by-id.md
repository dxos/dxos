---
'@dxos/echo': minor
---

Add `FeedStore.queryItems`, which reads the blocks of named items by index, and those whose item the index does not know: encrypted ones, and JSON nested more than 1,000 levels deep. A query by id that covers feeds with indexing disabled, such as chats, now decodes only those blocks, so a damaged plaintext block elsewhere in such a feed no longer fails it: the query leaves the block out and logs a warning. Each encrypted block is still opened, and one that cannot be opened, or that does not open to JSON, still fails the query. Before, it read and decoded every block of every such feed in the space, and resolving a reference sends such a query.
