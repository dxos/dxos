---
'@dxos/ai': minor
---

Add the provider-neutral AI protocol (`@dxos/ai/protocol`): wire schemas for EDGE's `/ai/v1/generate` and `/ai/v1/models`, `AiProtocolClient` (a `LanguageModel` over the protocol) and `EdgeResolver`, which serves every EDGE catalog model. It attaches no credentials itself: a caller that wraps its `HttpClient` can send its own key for Anthropic and DeepSeek models, which `EdgeResolver.byokSource` names.
