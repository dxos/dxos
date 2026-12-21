---
'@dxos/react-ui-board': minor
---

`Board.Root` takes a `tracks` prop: column and row sizes stored sparsely (a default size plus per-index overrides), so a board's tracks can differ in size while the gutter stays uniform. `BoardLayout` gains an optional `tracks` field, and `tracks.ts` exports the track math (`trackOffset`, `trackIndexAt`, `spanSize`, `nearestSpan`, `setTrackSize`, `snapTrackSize`). Boards without `tracks` render exactly as before.

New `Board.Guides` draws a draggable guide in each gutter when `Board.Root` has `onTracksChange`: dragging a guide (or focusing it and pressing the arrow keys) resizes the track before it, and Escape cancels a drag.

Breaking: `BoardContextValue.cellSize` is replaced by `tracks`, and `cellRect`/`gridBounds` take `Tracks` instead of a cell size.
