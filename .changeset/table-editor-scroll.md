---
'@dxos/react-ui-grid-layout': patch
'@dxos/react-ui-editor': patch
---

A fitted `GridEditor` takes the width of what its cells hold rather than its container's, so a grid wider than its host is scrolled by the host instead of squeezing its columns to nothing. `TableEditorFrame` draws its table in its own scroller, at most 32rem tall, with a band above and beside the table for the tracks' handles. A cell's typed text that was not yet written is dropped when `TableEditor.Root` becomes `readOnly`, so the cell shows the table's own text. `TableEditor.Root` takes `maxRows` and `maxColumns`: a table at either limit offers no insert for that track, and Tab past its last cell leaves it rather than adding a row.
