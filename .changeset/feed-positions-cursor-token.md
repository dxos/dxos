---
'@dxos/echo': patch
---

The query index now picks up feed positions that a new position authority assigns after a sync reset, even when they are lower than positions it had already read. Before, `Filter.feedCursor`, `Feed.getCursor` and feed triggers kept the old positions for those items. The index's positions cursor now records which authority assigned the position, and reads all positions again when that changes.
