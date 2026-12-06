---
'@dxos/react-ui-editor': minor
---

`TableEditor.Root` takes `readOnly` to show a table that cannot be edited: its cells are read only and no row or column action is offered. The `@dxos/react-ui-editor/testing` entry is now part of the library build, and a row or column inserted after the focused cell was removed puts the focus in a cell that still exists.
