---
'@dxos/ai': minor
'@dxos/plugin-assistant': patch
---

Gemini models are selectable as EDGE models, served through Vertex AI by the new `GeminiResolver`; the chat-completions adapter keeps a tool call's provider `extra_content` (Gemini's thought signature) and sends it back on the next turn, and `ContentBlock.ToolCall` stores it as `providerMetadata`.
