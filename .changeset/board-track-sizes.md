---
'@dxos/react-ui-board': minor
'@dxos/plugin-code': patch
---

`Board` tracks can differ in size and be dragged by `Board.Guides`, a board can scroll or grow in either direction (`scroll`, `growth`, `bounds.maxRows`), and with `keyboard` its tiles are navigated, selected, moved, resized, deleted and entered from the keyboard; selection in any collection now comes from `useSelectionModel` in `@dxos/react-ui`. Breaking: `Board.Root` takes `selection` in place of `selectionMode`, `selected`, `defaultSelected` and `onSelectedChange`, and the board geometry helpers take `Tracks` and track ranges in place of a cell size and counts.
