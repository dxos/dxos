---
'@dxos/react-ui-board': minor
'@dxos/react-ui-list': minor
---

`Board.Root` takes a `tracks` prop: column and row sizes stored sparsely (a default size plus per-index overrides), so a board's tracks can differ in size while the gutter stays uniform. `BoardLayout` gains an optional `tracks` field, and `tracks.ts` exports the track math (`trackOffset`, `trackIndexAt`, `spanSize`, `nearestSpan`, `setTrackSize`, `snapTrackSize`). Boards without `tracks` render exactly as before.

New `Board.Guides` draws a draggable guide in each gutter when `Board.Root` has `onTracksChange`: dragging a guide (or focusing it and pressing the arrow keys) resizes the track before it, and Escape cancels a drag.

`Board.Root` takes `scroll` (`'x'`, `'y'` or `'both'`), a hard `bounds.maxRows`, and `growth: 'both'`, which lets an unbounded board grow left and up by storing negative coordinates; the view stays in place when it does. `Board.Backdrop` takes `borders={false}` to hide the cell outlines, and a readonly board no longer shows drag handles on its tiles. Dragging in `Board.Map` scrolls the board, and a press outside its viewport outline centers the view there.

`Board.Root` takes `keyboard`, which makes the board one Tab stop: arrow keys move between tiles (past empty cells, or to the next column or row that has a tile) and scroll on where there is none, a click focuses a tile and scrolls it into view without selecting it, Space, Shift-click, Shift+Arrow and Cmd/Ctrl+A select, Enter goes into a tile's content and Escape comes back out, Alt+Arrow moves a tile, Alt+Shift+Arrow resizes it, and Delete calls `onDelete`. Selected tiles now show the shared selection edge instead of an accent ring.

`useListSelection` returns `extend(ids)`, which adds to a multi selection, and `selectAll(ids)`, which replaces it. Neither emits when the selection would not change.

Fixes an endless loop when a tile was moved up into a full column with the default `pushToFit` resolver.

Breaking: `BoardContextValue.cellSize` is replaced by `tracks`, its `columns`/`rows` are `{ start, end }` ranges, and `overscrollPad` is gone. `cellRect`/`gridBounds` take `Tracks` instead of a cell size, `resolveCollisions` takes `Limits` instead of a column count, and `getColumnCount`/`getRowCount` are replaced by `columnRange`/`rowRange`.
