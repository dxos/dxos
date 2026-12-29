---
'@dxos/echo': patch
---

A limited walk over every branch of a feed reads the content of only the blocks on its page. Before, it read and sorted the whole feed, so finding the last item of a long chat cost as much as reading the chat.
