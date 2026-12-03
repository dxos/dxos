---
'@dxos/echo-host': patch
'@dxos/feed': patch
---

The query index now picks up a feed position that the position authority reassigns lower than one it gave before, as after a server reset. The store logs each position it sets on an existing block under a local change id, and the index follows that id instead of the position.
