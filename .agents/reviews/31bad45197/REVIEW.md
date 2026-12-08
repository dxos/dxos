---
branch: claude/script-runtime-pipeline
commit: 31bad4519705e5d682464c790351e360c78b51ed
base: f6c6a70b2d67df216597783384461e35d373ad27
mode: fast
createdAt: 2026-12-08T14:39:54.477Z
isFinalized: true
groups: 98
rules: [effect-fn-not-hand-wrapped-gen, import-as-namespace-is-all-or-nothing, operations-resolve-database-from-service, ref-collections-via-query]
reviewId: 31bad45197
---

_0 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 31bad45197-1 - ignored:intentional - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:47
- 31bad45197-2 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13
- 31bad45197-3 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27
- 31bad45197-4 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/util/wire.ts:48
- 31bad45197-5 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/util/publish.ts:27

## Issues

# WARN 31bad45197-1 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:47`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.84. The likeliest place is lines 47-58 (`export const RoutineArticle = ({ role, attendableId, subject }: RoutineArticl...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 31bad45197-2 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 13-26 (`import * as Plugin from '@dxos/app-framework/Plugin';`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 31bad45197-3 operations-resolve-database-from-service `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.97. The likeliest place is lines 27-38 (`export const CreateTriggerFromTemplate = Operation.make({`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 31bad45197-4 ref-collections-via-query `packages/plugins/plugin-routine/src/util/wire.ts:48`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.88. The likeliest place is lines 48-59 (`export const wireTriggers = (routine: Routine.Routine): void => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 31bad45197-5 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/util/publish.ts:27`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 27-38 (`export const publishRoutine = (`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `f6c6a70b2d67df216597783384461e35d373ad27`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 186 uncertain, 253 clean, 0 unanswered
- left for an agentic reviewer: 72 batch(es)

```text
requests: 259 (112 verdicts re-asked with context the model requested)
estimated input tokens: 1314789
billed input tokens: 1224460 (cost $0.0514)
measured chars per token: 3.22
```
