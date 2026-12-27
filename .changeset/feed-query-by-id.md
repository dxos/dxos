---
'@dxos/echo': patch
---

A query by id that covers feeds with indexing disabled, such as chats, reads only the blocks of the objects it names. Before, it read and decoded every block of every such feed in the space, and resolving a reference sends such a query.
