---
branch: dm/fervent-ride-xlkw5f
commit: 7cc046b09137aedb4858c96bafcb5ed5136fed0a
base: a457f120abf7f4140c25bfd646199980a576669f
mode: fast
createdAt: 2026-12-24T11:42:02.224Z
isFinalized: true
groups: 166
rules: [bounded-live-state, import-as-namespace-is-all-or-nothing, inline-obj-parent, keep-parallel-apis-structurally-aligned, minimal-precise-tests, one-test-suite-per-module, operations-resolve-database-from-service, schema-points-by-ref-not-id, scope-multi-tenant-queries-by-space, scope-of-every-op-is-explicit, workerd-variant-imports-conditioned-barrel]
reviewId: 7cc046b0
---

_1 error(s), 10 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 7cc046b0-1 - ignored:false-positive - minimal-precise-tests - packages/core/compute/pipeline-transcription/src/meeting/outline-links.test.ts:49
- 7cc046b0-2 - ignored:intentional - bounded-live-state - packages/core/compute/pipeline-transcription/src/meeting/summary-rewrite.ts:102
- 7cc046b0-3 - ignored:pre-existing - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-meeting/dx.config.ts:122
- 7cc046b0-4 - ignored:pre-existing - scope-of-every-op-is-explicit - packages/plugins/plugin-meeting/PLUGIN.mdl:115
- 7cc046b0-5 - ignored:false-positive - scope-multi-tenant-queries-by-space - packages/plugins/plugin-meeting/src/extraction/meeting-routine.ts:15
- 7cc046b0-6 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-meeting/src/extraction/SummaryRoutine.ts:13
- 7cc046b0-7 - resolved - inline-obj-parent - packages/plugins/plugin-meeting/src/extraction/SummaryRoutine.ts:44
- 7cc046b0-8 - resolved - one-test-suite-per-module - packages/plugins/plugin-meeting/src/operations/ensure-summary.test.ts:154
- 7cc046b0-9 - ignored:pre-existing - schema-points-by-ref-not-id - packages/plugins/plugin-meeting/src/types/MeetingActivity.ts:16
- 7cc046b0-10 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-meeting/src/types/MeetingOperation.ts:30
- 7cc046b0-11 - ignored:false-positive - keep-parallel-apis-structurally-aligned - packages/plugins/plugin-meeting/src/types/Settings.ts:28

## Issues

# WARN 7cc046b0-1 minimal-precise-tests `packages/core/compute/pipeline-transcription/src/meeting/outline-links.test.ts:49`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.81. The likeliest place is lines 49-60 (`const links = makeOutlineLinks({ candidates, text: '', outlines: [outline] });`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 7cc046b0-2 bounded-live-state `packages/core/compute/pipeline-transcription/src/meeting/summary-rewrite.ts:102`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 102-113 (`}`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-3 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-meeting/dx.config.ts:122`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.83. The likeliest place is lines 122-133 (`environments: ['workerd'],`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-4 scope-of-every-op-is-explicit `packages/plugins/plugin-meeting/PLUGIN.mdl:115`

System One judges this a likely violation of `scope-of-every-op-is-explicit` (Say where each op's scope comes from), p=0.80. The likeliest place is lines 115-138 (````mdl`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-5 scope-multi-tenant-queries-by-space `packages/plugins/plugin-meeting/src/extraction/meeting-routine.ts:15`

System One judges this a likely violation of `scope-multi-tenant-queries-by-space` (Every space-scoped query and key leads with spaceId), p=0.84. The likeliest place is lines 15-20 (`const findAll = Effect.fnUntraced(function* (key: RoutineKey) {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-6 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-meeting/src/extraction/SummaryRoutine.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 13-25 (`import { Outline } from '@dxos/types';`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-7 inline-obj-parent `packages/plugins/plugin-meeting/src/extraction/SummaryRoutine.ts:44`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.94. The likeliest place is lines 44-60 (`Obj.make(Outline.Outline, { name: `${meeting.name ?? 'Meeting'} summary`, con...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-8 one-test-suite-per-module `packages/plugins/plugin-meeting/src/operations/ensure-summary.test.ts:154`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.81. The likeliest place is lines 154-166 (`describe('Settings.withDefaults', () => {`, location confidence 0.92). Judged with added `siblings, test` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-9 schema-points-by-ref-not-id `packages/plugins/plugin-meeting/src/types/MeetingActivity.ts:16`

System One judges this a likely violation of `schema-points-by-ref-not-id` (A schema field that points at another object is a Ref, not its id), p=0.83. The likeliest place is lines 16-19 (`export const MeetingPayload = Schema.Struct({`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-10 operations-resolve-database-from-service `packages/plugins/plugin-meeting/src/types/MeetingOperation.ts:30`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.98. The likeliest place is lines 30-37 (`db: Schema.optional(Database.Database),`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7cc046b0-11 keep-parallel-apis-structurally-aligned `packages/plugins/plugin-meeting/src/types/Settings.ts:28`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.85. The likeliest place is lines 28-36 (`export const withDefaults = (`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a457f120abf7f4140c25bfd646199980a576669f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 11 violations written to fragments, 184 uncertain, 820 clean, 0 unanswered
- left for an agentic reviewer: 86 batch(es)

```text
requests: 418 (128 verdicts re-asked with context the model requested)
estimated input tokens: 2895006
billed input tokens: 2686304 (cost $0.1128)
measured chars per token: 3.23
```
