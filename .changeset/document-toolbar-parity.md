---
'@dxos/react-ui-document': minor
'@dxos/plugin-document': minor
---

Markdown and rich text documents now share one search bar (Cmd/Ctrl-F, with match options and replace), one toolbar, one image picker that takes an address or an uploaded file, and a toolbar beside the selected text; rich text documents can also hold tables, and a page-wide image no longer flickers under the pointer. Breaking: `onImageUpload` on `Editor.Toolbar` (`@dxos/react-ui-editor`) is now `onImage`, which opens the host's picker, and the toolbar shows undo, redo and image unless `showHistory` and `showImage` are off.
