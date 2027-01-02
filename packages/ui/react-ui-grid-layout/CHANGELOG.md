# @dxos/react-ui-grid-layout

## 0.18.0

### Minor Changes

- ad06e1e: Add slide templates to presentations: a page of nested grid cells that a slide fills, picked in the layout picker and edited with guides and rulers. A markdown document's tables are now edited in place by a table editor, and a tooltip no longer opens over the menu its trigger has opened. A new markdown table is three columns by three rows of empty cells, with the caret in its first cell. The table's toolbar shows only while the focus is in the table, Backspace or Delete beside a table goes into it without deleting it, and a table that holds a suggested change is shown as its markdown so the change stays in view. On a locked canvas the radial menu shows only Copy, where it used to show every command disabled and submenus that did not open. A slide whose frontmatter says `autosize: true` shrinks its body until each region fits its cell.

### Patch Changes

- 0d57954: A selection change in a fitted `GridEditor` draws again only the cells it selects or deselects, and a `TableEditor` cell is drawn again only when its own text, alignment or block changes, so a large table stays responsive as it is edited.
- fa9d751: A fitted `GridEditor` takes the width of what its cells hold rather than its container's, so a grid wider than its host is scrolled by the host instead of squeezing its columns to nothing. `TableEditorFrame` draws its table in its own scroller, at most 32rem tall, with a band above and beside the table for the tracks' handles. A cell's typed text that was not yet written is dropped when `TableEditor.Root` becomes `readOnly`, so the cell shows the table's own text. `TableEditor.Root` takes `maxRows` and `maxColumns`: a table at either limit offers no insert for that track, and Tab past its last cell leaves it rather than adding a row.
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [695e9c0]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [37c0c6c]
- Updated dependencies [bd603b7]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
- Updated dependencies [d3c40db]
- Updated dependencies [b11bcdc]
- Updated dependencies [5a43453]
- Updated dependencies [0d5f1c0]
  - @dxos/react-ui-menu@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/ui-theme@0.18.0
