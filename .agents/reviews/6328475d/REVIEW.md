---
branch: HEAD
commit: 6328475dc7af8eeb86f4655c7046f593ece31124
base: 69f2b659d73cda9893d823477d98cbfc88e178f5
mode: fast
createdAt: 2026-12-28T04:23:47.855Z
isFinalized: true
groups: 87
rules: [consistent-private-field-convention, error-messages-carry-context, no-casts, no-module-level-object-caches, no-try-catch-in-effect-code, structured-logging-not-console]
reviewId: 6328475d
---

_2 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 6328475d-1 - ignored:pre-existing - no-module-level-object-caches - packages/core/echo/echo-host/src/query/query-executor.ts:191
- 6328475d-2 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-host/src/query/query-executor.ts:260
- 6328475d-3 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/query/query-executor.ts:828
- 6328475d-4 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-host/src/query/query-executor.ts:852
- 6328475d-5 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-host/src/query/query-executor.ts:1188
- 6328475d-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/query/query-executor.ts:2350
- 6328475d-7 - ignored:pre-existing - no-casts - packages/core/echo/feed/src/feed-store.ts:501
- 6328475d-8 - resolved - no-try-catch-in-effect-code - packages/core/echo/feed/src/feed-store.ts:2417

## Issues

# WARN 6328475d-1 no-module-level-object-caches `packages/core/echo/echo-host/src/query/query-executor.ts:191`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.89. The likeliest place is lines 191-211 (`paths?: readonly (readonly QueryService.PathEdge[])[];`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6328475d-2 error-messages-carry-context `packages/core/echo/echo-host/src/query/query-executor.ts:260`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 260-283 (`isDeleted: (item: QueryItem) => {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6328475d-3 no-casts `packages/core/echo/echo-host/src/query/query-executor.ts:828`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 828-851 (`const serializeItemGroupKey = (item: QueryItem): string => GroupBy.serializeG...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6328475d-4 consistent-private-field-convention `packages/core/echo/echo-host/src/query/query-executor.ts:852`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.85. The likeliest place is lines 852-875 (`private _plan: QueryPlan.Plan;`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6328475d-5 structured-logging-not-console `packages/core/echo/echo-host/src/query/query-executor.ts:1188`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 1188-1211 (`}`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6328475d-6 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/query/query-executor.ts:2350`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 2350-2373 (`case 'outgoing': {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6328475d-7 no-casts `packages/core/echo/feed/src/feed-store.ts:501`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 501-524 (`const blockId = blockNaturalKey(block.feedId!, block.actorId, block.sequence);`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6328475d-8 no-try-catch-in-effect-code `packages/core/echo/feed/src/feed-store.ts:2417`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 2417-2441 (`const isJsonPayload = (data: Uint8Array): boolean => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `69f2b659d73cda9893d823477d98cbfc88e178f5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 172 uncertain, 79 clean, 0 unanswered
- left for an agentic reviewer: 73 batch(es)

```text
requests: 296 (97 verdicts re-asked with context the model requested)
estimated input tokens: 5663876
billed input tokens: 5738280 (cost $0.2410)
measured chars per token: 2.96
```
