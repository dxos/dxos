---
branch: dm/sweet-edison-aznjgq
commit: 5bdea8f9cf3eeed7aabeeeb5c2def3da35d29910
base: 7971b35675feec14741ed7bc4a9a92615b84a036
mode: fast
createdAt: 2026-12-09T20:19:40.900Z
isFinalized: true
groups: 168
rules: [atom-lifetime-bound-to-owner, code-not-in-strings, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-casts, operations-resolve-database-from-service, per-test-mutable-fixtures, ref-collections-via-query, reuse-shared-test-layer, store-events-not-projections, structured-logging-not-console]
reviewId: 5bdea8f9cf3
---

_1 error(s), 24 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 5bdea8f9cf3-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:83
- 5bdea8f9cf3-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:119
- 5bdea8f9cf3-3 - ignored:pre-existing - log-fire-and-forget-rejections - packages/core/compute/compute-runtime/src/TriggerManager.ts:80
- 5bdea8f9cf3-4 - ignored:false-positive - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.ts:128
- 5bdea8f9cf3-5 - ignored:pre-existing - consistent-private-field-convention - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:386
- 5bdea8f9cf3-6 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:434
- 5bdea8f9cf3-7 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:818
- 5bdea8f9cf3-8 - ignored:pre-existing - store-events-not-projections - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1154
- 5bdea8f9cf3-9 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122
- 5bdea8f9cf3-10 - resolved - per-test-mutable-fixtures - packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:25
- 5bdea8f9cf3-11 - ignored:intentional - reuse-shared-test-layer - packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:41
- 5bdea8f9cf3-12 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13
- 5bdea8f9cf3-13 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27
- 5bdea8f9cf3-14 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/util/wire.ts:33
- 5bdea8f9cf3-15 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:125
- 5bdea8f9cf3-16 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142
- 5bdea8f9cf3-17 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198
- 5bdea8f9cf3-18 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30
- 5bdea8f9cf3-19 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66
- 5bdea8f9cf3-20 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16
- 5bdea8f9cf3-21 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40
- 5bdea8f9cf3-22 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52
- 5bdea8f9cf3-23 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:19
- 5bdea8f9cf3-24 - ignored:pre-existing - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:520
- 5bdea8f9cf3-25 - resolved - error-messages-carry-context - packages/stories/stories-assistant/src/testing/edge.ts:13

## Issues

# WARN 5bdea8f9cf3-1 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:83`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 83-94 (`const recordingRemoteManager = () => {`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:119`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 119-129 (`const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effe...`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-3 log-fire-and-forget-rejections `packages/core/compute/compute-runtime/src/TriggerManager.ts:80`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 80-91 (`};`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-4 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.ts:128`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 128-139 (`Effect.provideService(Database.Service, database),`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-5 consistent-private-field-convention `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:386`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.83. The likeliest place is lines 386-409 (`class TriggerDispatcherImpl implements Context.Service.Shape<typeof TriggerDi...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-6 atom-lifetime-bound-to-owner `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:434`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 434-457 (`#reactiveSourceLock = Semaphore.makeUnsafe(1);`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5bdea8f9cf3-7 no-casts `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:818`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 818-841 (`}`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-8 store-events-not-projections `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1154`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.83. The likeliest place is lines 1154-1177 (`if (trigger.spec?.kind === 'timer' && trigger.enabled) {`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-9 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.81. The likeliest place is lines 122-133 (`for (const ref of routine.triggers) {`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-10 per-test-mutable-fixtures `packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:25`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.88. The likeliest place is lines 25-40 (`import { makeRoutine } from '../util/index.ts';`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-11 reuse-shared-test-layer `packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:41`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.80. The likeliest place is lines 41-52 (`const TestManager = Layer.succeed(Trigger.ManagerService, {`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-12 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 13-26 (`import * as Plugin from '@dxos/app-framework/Plugin';`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-13 operations-resolve-database-from-service `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.98. The likeliest place is lines 27-38 (`export const CreateTriggerFromTemplate = Operation.make({`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-14 ref-collections-via-query `packages/plugins/plugin-routine/src/util/wire.ts:33`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.87. The likeliest place is lines 33-44 (`export const wireTriggers = (routine: Routine.Routine): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-15 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:125`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.88. The likeliest place is lines 125-141 (`const takeStages = (): (string | number)[][] =>`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-16 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 142-166 (`const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerS...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-17 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.95. The likeliest place is lines 198-215 (`const COUNT = ``, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-18 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 30-41 (`const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-19 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 66-79 (`Record.fromEntries,`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-20 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 16-27 (`const FileFollowUps = Operation.make({`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-21 namespace-brand-key-prefixing `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.85. The likeliest place is lines 40-51 (`const listed = new Set((yield* TaskSet.loadTasks(followUps)).map((task) => ta...`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-22 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 52-63 (`name: followUps.name,`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-23 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:19`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.94. The likeliest place is lines 19-22 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-24 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:520`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.90. The likeliest place is lines 520-531 (`Obj.setParent(agent, project);`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5bdea8f9cf3-25 error-messages-carry-context `packages/stories/stories-assistant/src/testing/edge.ts:13`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 13-24 (`export const provisionEdgeAgent = async (client: Client): Promise<void> => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7971b35675feec14741ed7bc4a9a92615b84a036`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 25 violations written to fragments, 250 uncertain, 929 clean, 0 unanswered
- left for an agentic reviewer: 97 batch(es)

```text
requests: 530 (143 verdicts re-asked with context the model requested)
estimated input tokens: 4659453
billed input tokens: 4342134 (cost $0.1824)
measured chars per token: 3.22
```

Triage notes: rows marked pre-existing flag lines this PR did not add (checked against `git diff -U0` from the merge-base). 5bdea8f9cf3-4 flags an `Effect.provideService` inside a service method, not a layer composition. 5bdea8f9cf3-11 keeps a stand-in `Trigger.ManagerService`, because the real manager rewinds a remote trigger on EDGE over HTTP. 5bdea8f9cf3-21 flags stage names, which are not brand or annotation keys.
