---
'@dxos/plugin-assistant': minor
'@dxos/react-ui-assistant': patch
---

Devtools has an Agent › Sessions page: a tree of the space's agents, sessions and threads, and beside it the selected thread's conversation in the verbose view with its details, state, token usage, context window and raw events. It only reads. Another plugin can show the same panel through the `AssistantSurface.SessionInspector` role. A `ChatThread` without `onEvent` no longer offers to send or remove a queued prompt, and shows the buttons of requests, choices, suggestions and errors disabled. A devtools page of the active space asks for a space to be opened, instead of staying blank, while the plugin registry or settings are on screen.
