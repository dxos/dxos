---
'@dxos/compute-runtime': patch
---

A process that several callers revive at once after a reload runs as one process, so the operations it calls keep its space.
