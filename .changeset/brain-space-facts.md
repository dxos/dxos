---
'@dxos/plugin-brain': minor
---

Brain now provides each space's facts (`MemoryService` and `RdfStore`) in place of the Client plugin, so operations that declare them need Brain enabled. The Agent and Discord plugins enable it for you.
