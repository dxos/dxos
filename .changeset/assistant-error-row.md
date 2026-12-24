---
'@dxos/ai': patch
'@dxos/react-ui-assistant': minor
'@dxos/plugin-assistant': minor
---

A failed agent request shows as an error at the end of the chat thread, with a Retry button that continues the agent, instead of a toast that disappears. Gemini models served over the AI protocol keep their tool-call signatures, so a turn no longer fails after its first tool call.
