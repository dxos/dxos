---
'@dxos/react-ui-canvas': patch
---

The views tree no longer hangs on a drawing whose views place one another on many paths, such as views on the last level that place the first ones again. It is built breadth-first and stops expanding after `MAX_VIEW_TREE_ROWS` rows, so the levels nearest the root are always complete.
