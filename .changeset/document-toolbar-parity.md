---
'@dxos/react-ui-document': minor
'@dxos/plugin-document': minor
---

Markdown and rich text documents now share one search bar (Cmd/Ctrl-F, with match options and replace), one toolbar, one image picker that takes an address or an uploaded file, and a toolbar beside the selected text; rich text documents can also hold tables, and a page-wide image no longer flickers under the pointer. A plugin added to an app's defaults (`useApp`) now turns on once in a profile that already saved its plugins, and stays off if the user turns it off. A drawing, game or other object whose plugin is off now shows one standard notice (`MissingPlugin` in `@dxos/app-toolkit`) with a button that enables it. The canvas toolbar is docked along the top instead of floating at the bottom, a new Snap to grid command puts the selected shapes on the grid in place and in size, and an STL export of a moved solid now exports it where it is drawn. Breaking: `onImageUpload` on `Editor.Toolbar` (`@dxos/react-ui-editor`) is now `onImage`, which opens the host's picker, and the toolbar shows undo, redo and image unless `showHistory` and `showImage` are off.
