---
branch: HEAD
commit: 3ce874f5c510cf7063b482748ab27af1ff618658
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: fast
createdAt: 2026-12-28T00:26:23.277Z
isFinalized: true
groups: 87
rules: [consistent-private-field-convention, error-messages-carry-context, no-casts, no-module-level-object-caches, no-try-catch-in-effect-code, structured-logging-not-console]
reviewId: 3ce874f5c5
---

_2 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 3ce874f5c5-1 - ignored:pre-existing - no-module-level-object-caches - packages/core/echo/echo-host/src/query/query-executor.ts:191
- 3ce874f5c5-2 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-host/src/query/query-executor.ts:260
- 3ce874f5c5-3 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-host/src/query/query-executor.ts:852
- 3ce874f5c5-4 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-host/src/query/query-executor.ts:1188
- 3ce874f5c5-5 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/query/query-executor.ts:1678
- 3ce874f5c5-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/query/query-executor.ts:2350
- 3ce874f5c5-7 - ignored:pre-existing - no-casts - packages/core/echo/feed/src/feed-store.ts:1825

## Issues

# WARN 3ce874f5c5-1 no-module-level-object-caches `packages/core/echo/echo-host/src/query/query-executor.ts:191`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.89. The likeliest place is lines 191-211 (`paths?: readonly (readonly QueryService.PathEdge[])[];`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ce874f5c5-2 error-messages-carry-context `packages/core/echo/echo-host/src/query/query-executor.ts:260`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 260-283 (`isDeleted: (item: QueryItem) => {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ce874f5c5-3 consistent-private-field-convention `packages/core/echo/echo-host/src/query/query-executor.ts:852`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.84. The likeliest place is lines 852-875 (`private _plan: QueryPlan.Plan;`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ce874f5c5-4 structured-logging-not-console `packages/core/echo/echo-host/src/query/query-executor.ts:1188`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 1188-1211 (`}`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 3ce874f5c5-5 no-casts `packages/core/echo/echo-host/src/query/query-executor.ts:1678`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 1678-1701 (`break;`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3ce874f5c5-6 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/query/query-executor.ts:2350`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 2350-2373 (`case 'outgoing': {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 3ce874f5c5-7 no-casts `packages/core/echo/feed/src/feed-store.ts:1825`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 1825-1848 (`blocksBySpaceNamespace.get(spaceNamespaceKey)!.blocks.push(block);`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0d17353188268d19e963b0241fa22fd57904a985`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 167 uncertain, 83 clean, 0 unanswered
- left for an agentic reviewer: 72 batch(es)

```text
requests: 309 (100 verdicts re-asked with context the model requested)
estimated input tokens: 5746783
billed input tokens: 5820780 (cost $0.2445)
measured chars per token: 2.96
```
