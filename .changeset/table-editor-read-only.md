---
'@dxos/react-ui-editor': minor
---

`TableEditor.Root` takes `readOnly` to show a table that cannot be edited: its cells are read only, no row or column action is offered, and Tab at the table's edge leaves the table instead of adding a row. The `@dxos/react-ui-editor/testing` entry is now part of the library build (with `@dxos/random`, which it uses, as a dependency), and a row or column inserted after the focused cell was removed puts the focus in a cell that still exists.
