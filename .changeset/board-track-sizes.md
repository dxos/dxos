---
'@dxos/react-ui-board': minor
'@dxos/react-ui': minor
'@dxos/react-ui-card': patch
'@dxos/react-ui-masonry': patch
'@dxos/react-focus': minor
'@dxos/react-ui-canvas': patch
'@dxos/react-ui-canvas-editor': patch
'@dxos/react-ui-editor': patch
'@dxos/plugin-finance': patch
'@dxos/plugin-code': patch
---

`Board.Root` takes a `tracks` prop: column and row sizes stored sparsely (a default size plus per-index overrides), so a board's tracks can differ in size while the gutter stays uniform. `BoardLayout` gains an optional `tracks` field, and `tracks.ts` exports the track math (`trackOffset`, `trackIndexAt`, `spanSize`, `nearestSpan`, `setTrackSize`, `snapTrackSize`). Boards without `tracks` render exactly as before.

New `Board.Guides` draws a draggable guide in each gutter when `Board.Root` has `onTracksChange`: dragging a guide (or focusing it and pressing the arrow keys) resizes the track before it, and Escape cancels a drag.

`Board.Root` takes `scroll` (`'x'`, `'y'` or `'both'`), a hard `bounds.maxRows`, and `growth: 'both'`, which lets an unbounded board grow left and up by storing negative coordinates; the view stays in place when it does. `Board.Backdrop` takes `borders={false}` to hide the cell outlines, and a readonly board no longer shows drag handles on its tiles. Dragging in `Board.Map` scrolls the board, and a press outside its viewport outline centers the view there.

`Board.Root` takes `keyboard`, which makes the board one Tab stop: arrow keys move between tiles (to the next column or row that has one) and scroll on where there is none, a click focuses a tile and scrolls it into view, Space, Shift+Arrow and Cmd/Ctrl+A select, Enter or a double-click goes into a tile's content and Escape comes back out, Alt+Arrow moves a tile, Alt+Shift+Arrow resizes it, and Delete calls `onDelete`.

With `keyboard`, a tile's content is inert until it is entered, so the wheel over a document or a diagram scrolls the board; once entered, the wheel, pointer and keys are the content's. A tile's body now takes the height its header leaves, so content that fills its parent fills the tile. Its side padding is now the same as its top and bottom padding. `useBoardTile` tells a surface whether its tile is entered, so it can draw without its controls until then. `@dxos/react-focus` gains `findFocusableAt`.

The canvas's tool rail scrolls under the `ScrollArea` overlay bar instead of a native one that covered its buttons, and its breadcrumbs no longer scroll the page around the canvas. Escape on a canvas that has something to back out of (a drag, a selection, an opened object) no longer also reaches the host. `useTextEditor`'s `autoFocus` works in an item of a selectable list or board.

New `Hooks.useSelectionModel({ mode, value, defaultValue, onSelect })` in `@dxos/react-ui` is one selection model for every collection. A container takes it as an optional `selection` prop, `Board.Root` first: without it an item only takes focus; with it a click selects the item alone, Cmd/Ctrl-click toggles it and Shift-click adds it. `onSelect` always gets the full set of ids.

Every `Focus.Item` (masonry tiles, kanban cards, stack rows, board tiles) now shows one edge at a time: neutral when it has focus, by key or by click, and the focus colour when selected. Before, items without `data-focus-click` used the two colours the other way round; the attribute is gone.

Fixes an endless loop when a tile was moved up into a full column with the default `pushToFit` resolver.

Breaking: `Board.Root`'s `selectionMode`, `selected`, `defaultSelected` and `onSelectedChange` are replaced by `selection`, and a click on the only selected tile keeps it selected (Cmd/Ctrl-click clears it). `BoardContextValue.cellSize` is replaced by `tracks`, its `columns`/`rows` are `{ start, end }` ranges, and `overscrollPad` is gone. `cellRect`/`gridBounds` take `Tracks` instead of a cell size, `resolveCollisions` takes `Limits` instead of a column count, and `getColumnCount`/`getRowCount` are replaced by `columnRange`/`rowRange`.
