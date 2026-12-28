---
'@dxos/ai': minor
---

Summarize a conversation when a request reaches 80% of the model's context window, in standard and code mode alike, before a turn and between its steps.

Breaking: `AiRequest.Options` no longer has `summarizationThreshold`, and a request with `onOutput` must also be given `compaction` (see `TrajectoryStore.compactionStore`). `AiRequest.BeginProps` no longer takes `system`, `systemPrompt`, `skills`, `objects` or `instructions`.
