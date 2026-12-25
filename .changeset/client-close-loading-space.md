---
'@dxos/client': patch
---

A client closes at once while a space it joined is still loading; before, it waited for the space's properties, which may never arrive.
