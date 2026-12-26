---
'@dxos/ui-editor': minor
'@dxos/react-ui-editor': minor
'@dxos/react-ui-document': minor
'@dxos/plugin-document': minor
'@dxos/react-ui-form': patch
---

The toolbars of markdown and rich text documents offer the same controls under the same names: code block in the block style menu and as a button, insert table wherever the caret is, undo and redo, and one image picker that takes an address or an uploaded file. Both draw the same bullets, and rich text documents can now hold tables. An image as wide as a rich text document no longer flickers under the pointer.

`Editor.Toolbar` (`@dxos/react-ui-editor`) shows undo, redo and image by default; turn them off with `showHistory` and `showImage`. Its `onImageUpload` is now `onImage`, which opens the host's picker, such as `MarkdownImagePicker` from `@dxos/react-ui-document/image-picker`. `DocumentEditor.View` takes `onImageUpload` to offer uploads. The Cancel and Save icons of a compact form sit closer together.
