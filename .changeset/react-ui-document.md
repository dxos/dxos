---
'@dxos/react-ui-form': minor
---

`Form.Actions` takes `iconOnly` for compact forms such as popovers, and `@dxos/react-ui-editor` exports `TableEditorFrame` so other editors can draw a document table with the grid table editor. Both support the new `@dxos/react-ui-document` package. In the table editor, a row or column inserted from the toolbar puts the focus in its new cell, a focused cell shows one square frame, and `TableEditor.Root` takes `readOnly` to show a table that cannot be edited. `@dxos/react-ui-editor/testing` exports the stand-in preview card, provider and embedded card its stories use, for other editors' stories.
