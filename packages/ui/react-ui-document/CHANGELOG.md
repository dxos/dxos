# @dxos/react-ui-document

## 0.18.0

### Minor Changes

- 908e4a3: Markdown and rich text documents now share one search bar (Cmd/Ctrl-F, with match options and replace), one toolbar, one image picker that takes an address or an uploaded file, and a toolbar beside the selected text; rich text documents can also hold tables, and a page-wide image no longer flickers under the pointer. A plugin added to an app's defaults (`useApp`) now turns on once in a profile that already saved its plugins, and stays off if the user turns it off. A drawing, game or other object whose plugin is off now shows one standard notice (`MissingPlugin` in `@dxos/app-toolkit`) with a button that enables it. The canvas toolbar is docked along the top instead of floating at the bottom, a new Snap to grid command puts the selected shapes on the grid in place and in size, and an STL export of a moved solid now exports it where it is drawn. Breaking: `onImageUpload` on `Editor.Toolbar` (`@dxos/react-ui-editor`) is now `onImage`, which opens the host's picker, and the toolbar shows undo, redo and image unless `showHistory` and `showImage` are off.
- e446686: Rich text documents take comments. Select text and add a comment from the object's actions or with Mod-'; the range is highlighted in every open editor and stays on the same words as people edit, and the comments companion reveals it. `@dxos/react-ui-document` exports a `comments()` editor extension and, from `@dxos/react-ui-document/model`, the conversions between editor positions and Automerge cursors. `CommentOperation.Create` with `range` on a rich text document reads the range as offsets into its markdown view, which is what an agent sees. `fromCursor` in `@dxos/echo-client` now reads end-of-text cursors, which a later release will write so that text typed after a comment at the end of a document stays outside it.

### Patch Changes

- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [1ae3f18]
- Updated dependencies [a5df320]
- Updated dependencies [77f7838]
- Updated dependencies [695e9c0]
- Updated dependencies [174b0e2]
- Updated dependencies [a7af8ed]
- Updated dependencies [73b5fbd]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [37c0c6c]
- Updated dependencies [b382ee0]
- Updated dependencies [bd603b7]
- Updated dependencies [b930857]
- Updated dependencies [02584ce]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
- Updated dependencies [52312c9]
- Updated dependencies [cc0397f]
- Updated dependencies [d3c40db]
- Updated dependencies [4e894d8]
- Updated dependencies [b11bcdc]
- Updated dependencies [c9e6cdc]
- Updated dependencies [ad06e1e]
- Updated dependencies [ac46f00]
- Updated dependencies [0d57954]
- Updated dependencies [04121a9]
- Updated dependencies [fa9d751]
- Updated dependencies [5a43453]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [65b8f0d]
- Updated dependencies [1b4efd0]
  - @dxos/protocols@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/react-ui-menu@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-form@0.18.0
  - @dxos/react-ui-editor@0.18.0
  - @dxos/async@0.18.0
  - @dxos/echo-doc@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0
