---
'@dxos/ui-editor': minor
'@dxos/react-ui-editor': minor
'@dxos/react-ui-document': minor
'@dxos/plugin-document': minor
---

Search works the same way in markdown and rich text documents: the toolbar's magnifying glass or Cmd/Ctrl-F opens one search bar, with a match count, match case, whole word, regular expressions and replace.

`Editor.Root` (`@dxos/react-ui-editor`) shows the bar in place of CodeMirror's own search panel, and `DocumentEditor` (`@dxos/react-ui-document`) has search for the first time. Another host can render `SearchBar` for any editor that provides a `SearchController` (`@dxos/ui-editor`).
