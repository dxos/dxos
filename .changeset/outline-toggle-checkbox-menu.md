---
'@dxos/react-ui': patch
'@dxos/react-ui-editor': minor
'@dxos/ui-editor': minor
'@dxos/app-toolkit': minor
'@dxos/types': patch
'@dxos/plugin-tasks': minor
'@dxos/plugin-assistant': minor
'@dxos/plugin-space': minor
'@dxos/plugin-preview': patch
'@dxos/react-ui-form': patch
---

Outlines show objects, views and an agent's answers in their rows. A link to a task is a pill with the task's current status, and a link to a view lists the view's live results below it. A view's card and properties are now its editor, where the card showed raw JSON. An item assigned to the assistant with "Assign to Kai" in the row menu is answered in place through the outline's companion chat, with further items nested under it when the answer has several parts. The row menu gains "Toggle checkbox" and "Convert to view", and editor menus show keyboard shortcuts through `EditorMenuItem.keyBinding`. Updating an outline's checkbox by title no longer drops its indentation. Tab nests a row that has no text yet. An inline tag in an indented editor line is no longer clipped.

For plugin authors: `@dxos/ui-editor` adds `liveItems`, `itemRequests`, `requestItem` and `createObjectLinkWatcher`, `AppCapabilities.CompanionAgentRunner` asks an object's companion chat on the user's behalf, and `AssistantOperation.RunPromptInChat` takes a `context` that the chat shows folded above the prompt.
