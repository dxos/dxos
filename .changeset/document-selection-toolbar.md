---
'@dxos/react-ui-document': minor
'@dxos/plugin-document': minor
'@dxos/react-ui': patch
---

Selecting text in a markdown or rich text document shows a toolbar beside the selection, with Bold, Italic and Link, and Add comment where the document takes comments. Other editors get it with `Editor.SelectionToolbar` (`@dxos/react-ui-editor`) or `DocumentEditor.SelectionToolbar` (`@dxos/react-ui-document`).

The rich text link and image forms take the focus when they open, so typing goes into the form rather than the document.

A toolbar's separator line now spans the toolbar from edge to edge, and a toolbar with `orientation='vertical'` stacks its items.
