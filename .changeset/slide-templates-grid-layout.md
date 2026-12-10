---
'@dxos/react-ui-editor': minor
'@dxos/react-ui-grid-layout': minor
'@dxos/plugin-presenter': minor
'@dxos/react-ui-canvas-editor': patch
'@dxos/react-ui-slides': minor
---

Add slide templates to presentations: a page of nested grid cells that a slide fills, picked in the layout picker and edited with guides and rulers. A markdown document's tables are now edited in place by a table editor, and a tooltip no longer opens over the menu its trigger has opened. A new markdown table is three columns by three rows of empty cells, with the caret in its first cell. The table's toolbar shows only while the focus is in the table, Backspace or Delete beside a table goes into it without deleting it, and a table that holds a suggested change is shown as its markdown so the change stays in view. On a locked canvas the radial menu shows only Copy, where it used to show every command disabled and submenus that did not open. A slide whose frontmatter says `autosize: true` shrinks its body until each region fits its cell.
