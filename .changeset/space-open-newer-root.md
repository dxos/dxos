---
'@dxos/client': patch
---

A space that opens on an older epoch's root now becomes ready when the newer root arrives, instead of waiting forever for its properties, and a client can be destroyed while a space is still opening.
