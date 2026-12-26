---
'@dxos/graph': patch
---

`SelectionModel` keeps its selection when nothing subscribes to it. The value used to be dropped moments after it was set.
