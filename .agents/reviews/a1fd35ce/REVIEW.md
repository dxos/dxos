---
branch: dm/peaceful-cerf-vnj317
commit: a1fd35ce7dbdba2e16ce804d1fac8d0257a29875
base: 24286ebec650fb5c7d0e273acdb021345002e439
mode: fast
createdAt: 2026-12-01T14:03:00.540Z
isFinalized: true
groups: 186
rules: [bounded-live-state, effect-fn-not-hand-wrapped-gen, import-as-namespace-is-all-or-nothing, operations-resolve-database-from-service]
reviewId: a1fd35ce
---

_1 error(s), 11 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- a1fd35ce-1 - resolved - effect-fn-not-hand-wrapped-gen - packages/stories/stories-assistant/src/testing/support.ts:77
- a1fd35ce-2 - ignored - import-as-namespace-is-all-or-nothing - packages/stories/stories-support/src/generators/Generator.ts:1
- a1fd35ce-3 - ignored - operations-resolve-database-from-service - packages/stories/stories-support/src/generators/seed.ts:26
- a1fd35ce-4 - ignored - import-as-namespace-is-all-or-nothing - packages/stories/stories-support/src/pipeline/index.ts:1
- a1fd35ce-5 - ignored - operations-resolve-database-from-service - packages/stories/stories-support/src/pipeline/SupportPipeline.test.ts:199
- a1fd35ce-6 - ignored - operations-resolve-database-from-service - packages/stories/stories-support/src/pipeline/SupportPipeline.ts:40
- a1fd35ce-7 - ignored - effect-fn-not-hand-wrapped-gen - packages/stories/stories-support/src/pipeline/SupportPipeline.ts:99
- a1fd35ce-8 - ignored - import-as-namespace-is-all-or-nothing - packages/stories/stories-support/src/plugins/index.ts:1
- a1fd35ce-9 - resolved - effect-fn-not-hand-wrapped-gen - packages/stories/stories-support/src/processors/entities.ts:20
- a1fd35ce-10 - resolved - effect-fn-not-hand-wrapped-gen - packages/stories/stories-support/src/processors/research.ts:29
- a1fd35ce-11 - ignored - operations-resolve-database-from-service - packages/stories/stories-support/src/processors/research.ts:55
- a1fd35ce-12 - ignored - bounded-live-state - packages/stories/stories-support/src/processors/responder.ts:56

## Issues

# WARN a1fd35ce-1 effect-fn-not-hand-wrapped-gen `packages/stories/stories-assistant/src/testing/support.ts:77`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 77-88 (`const messageOf = (task: Task.Task) =>`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-2 import-as-namespace-is-all-or-nothing `packages/stories/stories-support/src/generators/Generator.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-11 (`import { Message } from '@dxos/types';`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-3 operations-resolve-database-from-service `packages/stories/stories-support/src/generators/seed.ts:26`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.91. The likeliest place is lines 26-37 (`export const seed = async (db: Database.Database): Promise<Seeded> => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-4 import-as-namespace-is-all-or-nothing `packages/stories/stories-support/src/pipeline/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-6 (`export * as SupportPipeline from './SupportPipeline.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-5 operations-resolve-database-from-service `packages/stories/stories-support/src/pipeline/SupportPipeline.test.ts:199`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.85. The likeliest place is lines 199-210 (`const run = async (db: EchoDatabase, seeded: Seeded, entries: readonly Corpus...`, location confidence 0.42). Judged with added `test` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-6 operations-resolve-database-from-service `packages/stories/stories-support/src/pipeline/SupportPipeline.ts:40`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.93. The likeliest place is lines 40-51 (`export type Options = {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-7 effect-fn-not-hand-wrapped-gen `packages/stories/stories-support/src/pipeline/SupportPipeline.ts:99`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 99-110 (`export const stages =`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-8 import-as-namespace-is-all-or-nothing `packages/stories/stories-support/src/plugins/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 1-7 (`export * as SupportCapabilities from './SupportCapabilities.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-9 effect-fn-not-hand-wrapped-gen `packages/stories/stories-support/src/processors/entities.ts:20`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 20-31 (`export const makeEntityExtractor = ({ db }: SupportCapabilities.Host): Entity...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-10 effect-fn-not-hand-wrapped-gen `packages/stories/stories-support/src/processors/research.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 29-40 (`export const loadPassages = (`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fd35ce-11 operations-resolve-database-from-service `packages/stories/stories-support/src/processors/research.ts:55`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.82. The likeliest place is lines 55-67 (`export const makeResearcher = (`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a1fd35ce-12 bounded-live-state `packages/stories/stories-support/src/processors/responder.ts:56`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.84. The likeliest place is lines 56-67 (`DraftMessage.make({`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `24286ebec650fb5c7d0e273acdb021345002e439`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 12 violations written to fragments, 212 uncertain, 1467 clean, 0 unanswered
- left for an agentic reviewer: 62 batch(es)

```text
requests: 728 (144 verdicts re-asked with context the model requested)
estimated input tokens: 3569937
billed input tokens: 3239806 (cost $0.1361)
measured chars per token: 3.31
```

### Triage

- 1, 9, 10: rewritten with `Effect.fnUntraced`.
- 2, 4, 8: false positives — `Generator.ts`, `SupportPipeline.ts` and `SupportCapabilities.ts` carry `@import-as-namespace`, are re-exported with `export * as`, and are imported by that name.
- 3, 5, 6, 11: false positives — `seed`, the test's `run`, the pipeline's `Options` and `makeResearcher` are story helpers and processor factories, not operations.
- 7: the `Effect.gen` is the body of a `Stage.map` callback, not a defined function.
- 12: one draft per inbound message from a fixed twelve-message corpus; the set is bounded by the corpus.
