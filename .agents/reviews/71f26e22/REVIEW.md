---
branch: HEAD
commit: 71f26e22cae1f8f2eb0d715b3fb00b5c5bee4d9f
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: fast
createdAt: 2026-12-28T01:12:22.025Z
isFinalized: true
groups: 87
rules: [consistent-private-field-convention, error-messages-carry-context, no-casts, no-module-level-object-caches, no-try-catch-in-effect-code, store-events-not-projections, structured-logging-not-console]
reviewId: 71f26e22
---

_2 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 71f26e22-1 - ignored:pre-existing - no-module-level-object-caches - packages/core/echo/echo-host/src/query/query-executor.ts:191
- 71f26e22-2 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-host/src/query/query-executor.ts:260
- 71f26e22-3 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/query/query-executor.ts:828
- 71f26e22-4 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-host/src/query/query-executor.ts:852
- 71f26e22-5 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-host/src/query/query-executor.ts:1188
- 71f26e22-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/query/query-executor.ts:2350
- 71f26e22-7 - ignored:pre-existing - store-events-not-projections - packages/core/echo/feed/src/feed-store.ts:799
- 71f26e22-8 - ignored:pre-existing - no-casts - packages/core/echo/feed/src/feed-store.ts:1825

## Issues

# WARN 71f26e22-1 no-module-level-object-caches `packages/core/echo/echo-host/src/query/query-executor.ts:191`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.86. The likeliest place is lines 191-211 (`paths?: readonly (readonly QueryService.PathEdge[])[];`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 71f26e22-2 error-messages-carry-context `packages/core/echo/echo-host/src/query/query-executor.ts:260`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.86. The likeliest place is lines 260-283 (`isDeleted: (item: QueryItem) => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 71f26e22-3 no-casts `packages/core/echo/echo-host/src/query/query-executor.ts:828`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 828-851 (`const serializeItemGroupKey = (item: QueryItem): string => GroupBy.serializeG...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 71f26e22-4 consistent-private-field-convention `packages/core/echo/echo-host/src/query/query-executor.ts:852`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.85. The likeliest place is lines 852-875 (`private _plan: QueryPlan.Plan;`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 71f26e22-5 structured-logging-not-console `packages/core/echo/echo-host/src/query/query-executor.ts:1188`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 1188-1211 (`}`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 71f26e22-6 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/query/query-executor.ts:2350`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 2350-2373 (`case 'outgoing': {`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 71f26e22-7 store-events-not-projections `packages/core/echo/feed/src/feed-store.ts:799`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.80. The likeliest place is lines 799-822 (`);`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 71f26e22-8 no-casts `packages/core/echo/feed/src/feed-store.ts:1825`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 1825-1848 (`blocksBySpaceNamespace.get(spaceNamespaceKey)!.blocks.push(block);`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0d17353188268d19e963b0241fa22fd57904a985`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 166 uncertain, 84 clean, 0 unanswered
- left for an agentic reviewer: 74 batch(es)

```text
requests: 304 (104 verdicts re-asked with context the model requested)
estimated input tokens: 5712454
billed input tokens: 5787424 (cost $0.2431)
measured chars per token: 2.96
```
