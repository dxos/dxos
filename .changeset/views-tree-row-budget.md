---
'@dxos/react-ui-canvas': patch
---

A drawing whose views place one another on many paths, such as views on the last level that place the first ones again, no longer hangs. The views tree is built breadth-first and stops expanding after `MAX_VIEW_TREE_ROWS` rows, so the levels nearest the root are always complete, and `layoutTree` in `@dxos/scene` walks each layout once while still reporting every cycle.
