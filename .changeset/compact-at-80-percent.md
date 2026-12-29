---
'@dxos/ai': minor
---

Long agent chats are sent whole until a request reaches 80% of the model's context window; then everything before the last five turns is replaced by a summary, in standard and code mode alike, before a turn and between its steps. Until that point each request begins with the one before it, so the provider's prompt cache holds across turns.

Breaking: `AiPreprocessor.preprocessPrompt` no longer takes `fullTurns`, `AiRequest.Options` no longer has `summarizationThreshold`, and a request with `onOutput` must also be given `compaction` (see `TrajectoryStore.compactionStore`). `AiRequest.BeginProps` no longer takes `system`, `systemPrompt`, `skills`, `objects` or `instructions`.

Cached prompt tokens are reported for Gemini and other OpenAI-format providers, and a count the provider left out is no longer recorded as zero: `cacheReadTokens` and `cacheWriteTokens` are optional on `AiUsage.Call` and `Trace.ModelCall`. The Brain's stored run states keep both fields, and a run state it cannot read is no longer deleted when the next run is recorded.

Gemini tool calls stored between 12 and 16 December 2026 are sent with their signature again.
