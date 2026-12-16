---
'@dxos/plugin-assistant': minor
'@dxos/compute-runtime': minor
'@dxos/edge-compute': patch
---

Composer, functions and agents on EDGE reach every EDGE model — Claude, DeepSeek, Gemini and the open-weight models on Workers AI — through EDGE's provider-neutral AI protocol (`/ai/v1/generate`) instead of a provider SDK per model family. A key you add for Anthropic or DeepSeek is still sent with requests for that developer's models. Neither `@dxos/compute-runtime` nor the script runtime EDGE serves carries a provider SDK any more; functions need an EDGE whose ai-service binding serves the protocol (`generate`).
