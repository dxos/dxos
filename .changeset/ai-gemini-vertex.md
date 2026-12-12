---
'@dxos/ai': minor
'@dxos/plugin-assistant': patch
---

Gemini 3.5 Flash and Gemini 3.1 Pro (Preview) are selectable as EDGE models, served through Vertex AI by the new `GeminiResolver`; the chat-completions adapter keeps a tool call's provider `extra_content` (Gemini's thought signature) and sends it back on the next turn, and `ContentBlock.ToolCall` stores it as `providerMetadata`.
