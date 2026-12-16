---
'@dxos/plugin-assistant': minor
---

Composer reaches every EDGE model — Claude, DeepSeek, Gemini and the open-weight models on Workers AI — through EDGE's provider-neutral AI protocol (`/ai/v1/generate`) instead of a provider SDK per model family. A key you add for Anthropic or DeepSeek is still sent with requests for that developer's models.
