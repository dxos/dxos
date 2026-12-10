---
'@dxos/ai': minor
---

`@dxos/ai` no longer depends on a provider SDK: models served by EDGE are reached through the provider-neutral AI protocol (`@dxos/ai/protocol`, `EdgeResolver`), and the Anthropic and OpenAI resolvers move to `@dxos/ai-anthropic` and `@dxos/ai-openai`. Breaking: `@dxos/ai/anthropic` is removed and `AnthropicResolver`/`OpenAiResolver` are no longer exported from `@dxos/ai/resolvers`.
