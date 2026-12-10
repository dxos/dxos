---
branch: dm/sweet-edison-aznjgq
commit: 229914132e1b6a4545f38feb1a6a7f68dfbd5dc5
base: 0e21165619288370c4209c55418aa6ea5e742831
mode: fast
createdAt: 2026-12-09T21:01:12.724Z
isFinalized: true
groups: 171
rules: [atom-lifetime-bound-to-owner, code-not-in-strings, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-casts, no-sleep-in-test, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, ref-collections-via-query, reuse-shared-test-layer, store-events-not-projections, structured-logging-not-console]
reviewId: 22991413
---

_1 error(s), 27 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 22991413-1 - resolved - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:80
- 22991413-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:106
- 22991413-3 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:142
- 22991413-4 - ignored:pre-existing - log-fire-and-forget-rejections - packages/core/compute/compute-runtime/src/TriggerManager.ts:85
- 22991413-5 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:217
- 22991413-6 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:265
- 22991413-7 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1728
- 22991413-8 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1944
- 22991413-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:331
- 22991413-10 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:458
- 22991413-11 - ignored:pre-existing - store-events-not-projections - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:530
- 22991413-12 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:842
- 22991413-13 - ignored:pre-existing - consistent-private-field-convention - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1253
- 22991413-14 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122
- 22991413-15 - ignored:intentional - reuse-shared-test-layer - packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:40
- 22991413-16 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13
- 22991413-17 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27
- 22991413-18 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/util/wire.ts:33
- 22991413-19 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:125
- 22991413-20 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142
- 22991413-21 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198
- 22991413-22 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30
- 22991413-23 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66
- 22991413-24 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16
- 22991413-25 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40
- 22991413-26 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52
- 22991413-27 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:19
- 22991413-28 - ignored:pre-existing - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:520

## Issues

# WARN 22991413-1 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:80`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.84. The likeliest place is lines 80-87 (`const RunTwice = Operation.make({`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-2 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:106`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 106-117 (`const recordingRemoteManager = () => {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-3 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:142`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 142-152 (`const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effe...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-4 log-fire-and-forget-rejections `packages/core/compute/compute-runtime/src/TriggerManager.ts:85`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 85-96 (`};`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-5 flat-layer-composition `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:217`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 217-240 (`const TestLayer = (`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:265`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 265-278 (`);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-7 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1728`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 1728-1751 (`const traced: Trace.Message[] = [];`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-8 no-sleep-in-test `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1944`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.89. The likeliest place is lines 1944-1967 (`Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration...`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-9 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:331`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 331-350 (`const CRON_PERIOD_SAMPLES = 8;`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-10 atom-lifetime-bound-to-owner `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:458`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.90. The likeliest place is lines 458-481 (`private _state: Atom.Writable<TriggerDispatcherState> = Atom.make<TriggerDisp...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-11 store-events-not-projections `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:530`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.89. The likeliest place is lines 530-553 (`private _markStaleReference = (trigger: Trigger.Trigger, error: Error): void ...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 22991413-12 no-casts `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:842`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 842-854 (`(trigger) =>`, location confidence 0.13). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-13 consistent-private-field-convention `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1253`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.83. The likeliest place is lines 1253-1276 (`#subscribeToTriggers = (): Effect.Effect<void> =>`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-14 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.83. The likeliest place is lines 122-133 (`for (const ref of routine.triggers) {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-15 reuse-shared-test-layer `packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:40`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.80. The likeliest place is lines 40-51 (`const recordingManager = () => {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-16 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 13-26 (`import * as Plugin from '@dxos/app-framework/Plugin';`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-17 operations-resolve-database-from-service `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.98. The likeliest place is lines 27-38 (`export const CreateTriggerFromTemplate = Operation.make({`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-18 ref-collections-via-query `packages/plugins/plugin-routine/src/util/wire.ts:33`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.87. The likeliest place is lines 33-44 (`export const wireTriggers = (routine: Routine.Routine): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-19 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:125`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 125-141 (`const takeStages = (): (string | number)[][] =>`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-20 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 142-166 (`const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerS...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-21 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.96. The likeliest place is lines 198-215 (`const COUNT = ``, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-22 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 30-41 (`const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-23 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 66-79 (`Record.fromEntries,`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-24 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 16-27 (`const FileFollowUps = Operation.make({`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-25 namespace-brand-key-prefixing `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.88. The likeliest place is lines 40-51 (`const listed = new Set((yield* TaskSet.loadTasks(followUps)).map((task) => ta...`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-26 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 52-63 (`name: followUps.name,`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-27 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:19`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.94. The likeliest place is lines 19-22 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 22991413-28 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:520`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.89. The likeliest place is lines 520-531 (`Obj.setParent(agent, project);`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0e21165619288370c4209c55418aa6ea5e742831`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 28 violations written to fragments, 288 uncertain, 955 clean, 0 unanswered
- left for an agentic reviewer: 98 batch(es)

```text
requests: 586 (181 verdicts re-asked with context the model requested)
estimated input tokens: 6048967
billed input tokens: 5653837 (cost $0.2375)
measured chars per token: 3.21
```
