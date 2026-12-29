---
'@dxos/client-services': patch
---

Feed sync pulls a space again when the server announces new blocks, the connection comes back, or a poll is requested while that space is still being pulled. Before, such a request was dropped and the blocks waited for the next poll, up to 30 seconds later.
