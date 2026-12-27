---
'@dxos/echo': patch
---

`Ref.load` and `Ref.tryLoad` answer from memory when the target is already loaded, as documented. Before, a reference held by a feed item read that whole feed and then queried every feed of the space, each time it was loaded.
