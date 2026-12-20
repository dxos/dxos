---
'@dxos/react-ui-board': minor
---

`Board.Root` takes a `tracks` prop: column and row sizes stored sparsely (a default size plus per-index overrides), so a board's tracks can differ in size while the gutter stays uniform. `BoardLayout` gains an optional `tracks` field, and `tracks.ts` exports the track math (`trackOffset`, `trackIndexAt`, `spanSize`, `nearestSpan`, `setTrackSize`). Boards without `tracks` render exactly as before.

Breaking: `BoardContextValue.cellSize` is replaced by `tracks`, and `cellRect`/`gridBounds` take `Tracks` instead of a cell size.
