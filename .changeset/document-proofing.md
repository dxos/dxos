---
'@dxos/plugin-document': minor
'@dxos/app-toolkit': minor
---

Markdown and rich text documents now flag misspellings, suggest links to people and organizations in the space, and can check grammar with a small model. A right-click (or Mod+.) menu offers the fixes, Ignore and Stop ignoring, Cut, Copy and Paste, and actions that other plugins contribute through `ContextMenuExtension`; an action receives the document's URI as `document`.

plugin-brain adds a Facts companion beside every object that takes comments, showing the facts of its space. plugin-deck exports its companion pane as `@dxos/plugin-deck/Companion`.

Comments can carry a suggested change that is applied in place. `CommentOperation.Suggest` posts a comment from the comment agent (its `AgentIdentity`) holding a `change` block and an explanation; the suggestion is shown above the explanation, with Apply and Dismiss. `CollaborationOperation.AcceptChange` takes an optional `branch`: without one it replaces the anchored text with `change.after`, only while the text still reads `change.before`, and can be undone.

The rich text toolbar's block style menu shows its translated names, and choosing a style keeps the caret where it was and returns the focus to the document.
