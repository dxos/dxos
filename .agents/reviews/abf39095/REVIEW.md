---
branch: HEAD
commit: abf39095e4cd3c46f63dfe9419cae555013e1a62
base: 1d3337317cb75180f6e2ec2783825d87a0cfa676
mode: fast
createdAt: 2026-12-28T02:11:19.429Z
isFinalized: true
groups: 96
rules: [consistent-private-field-convention, error-messages-carry-context, namespace-brand-key-prefixing, no-casts, no-module-level-object-caches, no-try-catch-in-effect-code, structured-logging-not-console]
reviewId: abf39095
---

_3 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- abf39095-1 - ignored:pre-existing - no-module-level-object-caches - packages/core/echo/echo-host/src/query/query-executor.ts:191
- abf39095-2 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/query/query-executor.ts:828
- abf39095-3 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-host/src/query/query-executor.ts:852
- abf39095-4 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-host/src/query/query-executor.ts:1920
- abf39095-5 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-host/src/query/query-executor.ts:2339
- abf39095-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/query/query-executor.ts:2354
- abf39095-7 - ignored:pre-existing - no-casts - packages/core/echo/echo/src/Filter.ts:188
- abf39095-8 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo/src/Filter.ts:675
- abf39095-9 - ignored:pre-existing - no-casts - packages/core/echo/feed/src/feed-store.ts:1803
- abf39095-10 - ignored:pre-existing - namespace-brand-key-prefixing - packages/sdk/schema/src/annotations/feed.ts:16

## Issues

# WARN abf39095-1 no-module-level-object-caches `packages/core/echo/echo-host/src/query/query-executor.ts:191`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.88. The likeliest place is lines 191-211 (`paths?: readonly (readonly QueryService.PathEdge[])[];`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# ERROR abf39095-2 no-casts `packages/core/echo/echo-host/src/query/query-executor.ts:828`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 828-851 (`const serializeItemGroupKey = (item: QueryItem): string => GroupBy.serializeG...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN abf39095-3 consistent-private-field-convention `packages/core/echo/echo-host/src/query/query-executor.ts:852`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.84. The likeliest place is lines 852-875 (`private _plan: QueryPlan.Plan;`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN abf39095-4 error-messages-carry-context `packages/core/echo/echo-host/src/query/query-executor.ts:1920`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 1920-1943 (`throw new Error('A changes plan runs through executeChangesPlan.');`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN abf39095-5 structured-logging-not-console `packages/core/echo/echo-host/src/query/query-executor.ts:2339`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 2339-2362 (`...ExecutionTrace.makeEmpty(),`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN abf39095-6 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/query/query-executor.ts:2354`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 2354-2377 (`const refs = workingSet.flatMap((item) => {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# ERROR abf39095-7 no-casts `packages/core/echo/echo/src/Filter.ts:188`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.90. The likeliest place is lines 188-211 (`): Filter<Schema.Schema.Type<S>>;`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN abf39095-8 error-messages-carry-context `packages/core/echo/echo/src/Filter.ts:675`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.88. The likeliest place is lines 675-696 (`return {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# ERROR abf39095-9 no-casts `packages/core/echo/feed/src/feed-store.ts:1803`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 1803-1826 (`currentSeqs.set(key, head);`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN abf39095-10 namespace-brand-key-prefixing `packages/sdk/schema/src/annotations/feed.ts:16`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.81. The likeliest place is lines 16-24 (`export const FeedAnnotation = Annotation.make({`, location confidence 0.87). Judged with added `package` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1d3337317cb75180f6e2ec2783825d87a0cfa676`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 216 uncertain, 102 clean, 0 unanswered
- left for an agentic reviewer: 79 batch(es)

```text
requests: 335 (128 verdicts re-asked with context the model requested)
estimated input tokens: 5929949
billed input tokens: 5990324 (cost $0.2516)
measured chars per token: 2.97
```
