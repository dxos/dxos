---
'@dxos/react-ui-grid-layout': patch
'@dxos/react-ui-editor': patch
---

A fitted `GridEditor` takes the width of what its cells hold rather than its container's, so a grid wider than its host is scrolled by the host instead of squeezing its columns to nothing. `TableEditorFrame` draws its table in its own scroller, at most 32rem tall, with a band above and beside the table for the tracks' handles.
