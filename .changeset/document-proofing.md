---
# multiple-changesets: rich-text-comments.md belongs to the stacked comments PR (#14884); proofing is a separate feature a reader looks up on its own
'@dxos/plugin-document': minor
'@dxos/plugin-brain': minor
'@dxos/plugin-deck': minor
---

Markdown and rich text documents now flag misspellings, suggest links to people and organizations in the space, and can check grammar with a small model. A right-click (or Mod+.) menu offers the fixes, Ignore and Stop ignoring, Cut, Copy and Paste, and actions that other plugins contribute through `ContextMenuExtension`; an action receives the document's URI as `document`.

plugin-brain adds a Facts companion beside every object that takes comments, showing the facts of its space. plugin-deck exports its companion pane as `@dxos/plugin-deck/Companion`.
