---
'@dxos/echo': minor
---

Long agent chats reuse the provider's prompt cache across turns: old turns are compacted five at a time instead of one at every prompt, so a request repeats the one before it. `AiPreprocessor.preprocessPrompt` takes `turnWindow: { full, batch }` in place of `fullTurns`.

Cached prompt tokens are reported for Gemini and other OpenAI-format providers, and a count the provider left out is no longer recorded as zero: `cacheReadTokens` and `cacheWriteTokens` are optional on `AiUsage.Call` and `Trace.ModelCall`. The Brain's stored run states keep both fields, and a run state it cannot read is no longer deleted when the next run is recorded.

Gemini tool calls stored between 12 and 16 December 2026 are sent with their signature again.
