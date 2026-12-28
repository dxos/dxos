---
branch: HEAD
commit: 5c79f1105e86970169aef23fe8c02fd44bd7286c
base: 1d3337317cb75180f6e2ec2783825d87a0cfa676
mode: fast
createdAt: 2026-12-28T02:43:03.451Z
isFinalized: true
groups: 96
rules: [consistent-private-field-convention, error-messages-carry-context, namespace-brand-key-prefixing, no-casts, no-module-level-object-caches, no-try-catch-in-effect-code, structured-logging-not-console]
reviewId: 5c79f110
---

_3 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 5c79f110-1 - ignored:pre-existing - no-module-level-object-caches - packages/core/echo/echo-host/src/query/query-executor.ts:191
- 5c79f110-2 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-host/src/query/query-executor.ts:852
- 5c79f110-3 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-host/src/query/query-executor.ts:1200
- 5c79f110-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/query/query-executor.ts:2354
- 5c79f110-5 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/query/query-executor.ts:3111
- 5c79f110-6 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-host/src/query/query-executor.ts:3514
- 5c79f110-7 - ignored:pre-existing - no-casts - packages/core/echo/echo/src/Filter.ts:188
- 5c79f110-8 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo/src/Filter.ts:675
- 5c79f110-9 - ignored:pre-existing - no-casts - packages/core/echo/feed/src/feed-store.ts:1803
- 5c79f110-10 - ignored:pre-existing - namespace-brand-key-prefixing - packages/sdk/schema/src/annotations/feed.ts:16

## Issues

# WARN 5c79f110-1 no-module-level-object-caches `packages/core/echo/echo-host/src/query/query-executor.ts:191`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.89. The likeliest place is lines 191-211 (`paths?: readonly (readonly QueryService.PathEdge[])[];`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5c79f110-2 consistent-private-field-convention `packages/core/echo/echo-host/src/query/query-executor.ts:852`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.84. The likeliest place is lines 852-875 (`private _plan: QueryPlan.Plan;`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5c79f110-3 structured-logging-not-console `packages/core/echo/echo-host/src/query/query-executor.ts:1200`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 1200-1223 (`if (TRACE_QUERY_EXECUTION) {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5c79f110-4 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/query/query-executor.ts:2354`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 2354-2377 (`const escapedProperty = step.traversal.property;`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5c79f110-5 no-casts `packages/core/echo/echo-host/src/query/query-executor.ts:3111`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 3111-3158 (`documentId: meta.documentId as DocumentId,`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5c79f110-6 error-messages-carry-context `packages/core/echo/echo-host/src/query/query-executor.ts:3514`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.88. The likeliest place is lines 3514-3537 (`const extractQueueWindow = (step: QueryPlan.SelectStep): QueueWindow | undefi...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5c79f110-7 no-casts `packages/core/echo/echo/src/Filter.ts:188`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.91. The likeliest place is lines 188-211 (`): Filter<Schema.Schema.Type<S>>;`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5c79f110-8 error-messages-carry-context `packages/core/echo/echo/src/Filter.ts:675`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.87. The likeliest place is lines 675-696 (`return {`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5c79f110-9 no-casts `packages/core/echo/feed/src/feed-store.ts:1803`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 1803-1826 (`currentSeqs.set(key, head);`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5c79f110-10 namespace-brand-key-prefixing `packages/sdk/schema/src/annotations/feed.ts:16`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.84. The likeliest place is lines 16-24 (`export const FeedAnnotation = Annotation.make({`, location confidence 0.83). Judged with added `package` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1d3337317cb75180f6e2ec2783825d87a0cfa676`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 219 uncertain, 102 clean, 0 unanswered
- left for an agentic reviewer: 79 batch(es)

```text
requests: 340 (130 verdicts re-asked with context the model requested)
estimated input tokens: 6120103
billed input tokens: 6158461 (cost $0.2587)
measured chars per token: 2.98
```
