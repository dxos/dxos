---
'@dxos/plugin-sheet': patch
---

Setting values past a sheet's last row or column now grows the sheet to fit them, rather than storing cells that point at no row and break the grid when the sheet opens. A sheet that already holds such cells opens and shows the rest. The Pipeline skill now has a description, so the assistant can find it when asked for a routine over a mailbox or another feed.
