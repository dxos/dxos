---
branch: dm/clever-clarke-qygdf1
commit: 80cf5e4f6c4b9ddc26ba0b33cdca0322a2e596e9
base: 2718cd4d54cc330b77282a0f4d14ec86eeff2d15
mode: fast
createdAt: 2026-12-07T15:49:24.716Z
isFinalized: true
groups: 232
rules: [atom-lifetime-bound-to-owner, bounded-live-state, business-logic-out-of-ui, code-not-in-strings, consistent-private-field-convention, containers-share-core-hooks, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, flat-layer-composition, import-as-namespace-is-all-or-nothing, namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-casts, no-sleep-in-test, no-try-catch-in-effect-code, per-test-mutable-fixtures, ref-collections-via-query, stable-component-for-optional-content, store-events-not-projections, structured-logging-not-console, use-context-scoped-cancellation]
reviewId: 80cf5e4f
---

_3 error(s), 27 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 80cf5e4f-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:217
- 80cf5e4f-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:265
- 80cf5e4f-3 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1679
- 80cf5e4f-4 - ignored:false-positive - use-context-scoped-cancellation - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1895
- 80cf5e4f-5 - ignored:intentional - no-sleep-in-test - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1895
- 80cf5e4f-6 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:439
- 80cf5e4f-7 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:823
- 80cf5e4f-8 - ignored:pre-existing - store-events-not-projections - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1145
- 80cf5e4f-9 - ignored:intentional - consistent-private-field-convention - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1241
- 80cf5e4f-10 - ignored:pre-existing - structured-logging-not-console - packages/core/compute/compute/src/Trace.ts:53
- 80cf5e4f-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Trace.ts:53
- 80cf5e4f-12 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute/src/Trace.ts:438
- 80cf5e4f-13 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-debug/src/samples/index.ts:1
- 80cf5e4f-14 - ignored:intentional - empty-container-uses-empty - packages/plugins/plugin-routine/src/components/PipelinePanel/PipelinePanel.tsx:152
- 80cf5e4f-15 - ignored:intentional - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:56
- 80cf5e4f-16 - ignored:false-positive - business-logic-out-of-ui - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:206
- 80cf5e4f-17 - ignored:intentional - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:97
- 80cf5e4f-18 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:119
- 80cf5e4f-19 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:169
- 80cf5e4f-20 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30
- 80cf5e4f-21 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:78
- 80cf5e4f-22 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16
- 80cf5e4f-23 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40
- 80cf5e4f-24 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52
- 80cf5e4f-25 - ignored:pre-existing - bounded-live-state - packages/plugins/plugin-script/src/skills/functions/automate.ts:25
- 80cf5e4f-26 - ignored:false-positive - bounded-live-state - packages/plugins/plugin-script/src/skills/functions/create-pipeline.ts:25
- 80cf5e4f-27 - unresolved - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:254
- 80cf5e4f-28 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-script/src/skills/PipelineSkill.ts:1
- 80cf5e4f-29 - ignored:out-of-scope - stable-component-for-optional-content - packages/stories/stories-support/src/modules/ArticleModule.tsx:42
- 80cf5e4f-30 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-explorer/src/components/Hypercube/Hypercube.tsx:638

## Issues

# WARN 80cf5e4f-1 flat-layer-composition `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:217`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 217-240 (`const TestLayer = (`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:265`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 265-278 (`);`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-3 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1679`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 1679-1702 (`const traced: Trace.Message[] = [];`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-4 use-context-scoped-cancellation `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1895`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 1895-1918 (`),`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-5 no-sleep-in-test `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1895`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.90. The likeliest place is lines 1895-1918 (`),`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-6 atom-lifetime-bound-to-owner `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:439`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 439-462 (`private _state: Atom.Writable<TriggerDispatcherState> = Atom.make<TriggerDisp...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 80cf5e4f-7 no-casts `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:823`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 823-842 (`invocations.push(`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-8 store-events-not-projections `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1145`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.86. The likeliest place is lines 1145-1168 (`if (Result.isSuccess(cronEither)) {`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-9 consistent-private-field-convention `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1241`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.84. The likeliest place is lines 1241-1264 (`this.#triggerQuery = queryResult;`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-10 structured-logging-not-console `packages/core/compute/compute/src/Trace.ts:53`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 53-70 (`export function write<T>(eventType: EventType<T>, payload: NoInfer<T>): Effec...`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Trace.ts:53`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 53-70 (`export function write<T>(eventType: EventType<T>, payload: NoInfer<T>): Effec...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-12 no-try-catch-in-effect-code `packages/core/compute/compute/src/Trace.ts:438`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 438-461 (`export const mergeSinks = (sinks: readonly Sink[]): Sink => {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-13 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-debug/src/samples/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`export * as ArchitectureSpace from './architecture/ArchitectureSpace.ts';`, location confidence 0.50). Judged with added `importers` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-14 empty-container-uses-empty `packages/plugins/plugin-routine/src/components/PipelinePanel/PipelinePanel.tsx:152`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.88. The likeliest place is lines 152-163 (`</p>`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-15 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:56`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.83. The likeliest place is lines 56-67 (`const runningAtom = useMemo(() => Atom.make(false), []);`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-16 business-logic-out-of-ui `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:206`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.82. The likeliest place is lines 206-217 (`const usePendingItems = (db: Database.Database, routine: Routine.Routine): Pe...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-17 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:97`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 97-118 (`const runnerLayer = Layer.effect(`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-18 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:119`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 119-137 (`const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerS...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-19 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:169`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.94. The likeliest place is lines 169-186 (`const COUNT = ``, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-20 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 30-41 (`const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-21 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:78`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 78-83 (`console.log('counted', messages.length, 'messages from', Object.keys(totals)....`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-22 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 16-27 (`const FileFollowUps = Operation.make({`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-23 namespace-brand-key-prefixing `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.87. The likeliest place is lines 40-51 (`const listed = new Set(TaskSet.resolveTasks(followUps).map((task) => task.tit...`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-24 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 52-66 (`sink: (title) =>`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 80cf5e4f-25 bounded-live-state `packages/plugins/plugin-script/src/skills/functions/automate.ts:25`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.86. The likeliest place is lines 25-38 (`spec: Trigger.specSubscription(Query.select(Filter.everything()).from(feed)),`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 80cf5e4f-26 bounded-live-state `packages/plugins/plugin-script/src/skills/functions/create-pipeline.ts:25`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.82. The likeliest place is lines 25-36 (`spec: Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE }),`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-27 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:254`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.93. The likeliest place is lines 254-257 (`const PipelineRef = Ref.Ref(Routine.Routine).annotate({`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-28 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-script/src/skills/PipelineSkill.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-12 (`import * as Skill from '@dxos/compute/Skill';`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-29 stable-component-for-optional-content `packages/stories/stories-support/src/modules/ArticleModule.tsx:42`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 42-50 (`<Status.Empty>{empty}</Status.Empty>`, location confidence 0.42). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 80cf5e4f-30 containers-share-core-hooks `packages/ui/react-ui-explorer/src/components/Hypercube/Hypercube.tsx:638`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.82. The likeliest place is lines 638-649 (`const useRevealNewColumns = (`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `2718cd4d54cc330b77282a0f4d14ec86eeff2d15`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 30 violations written to fragments, 366 uncertain, 1511 clean, 0 unanswered
- left for an agentic reviewer: 104 batch(es)

```text
requests: 832 (211 verdicts re-asked with context the model requested)
estimated input tokens: 7141911
billed input tokens: 6704400 (cost $0.2816)
measured chars per token: 3.20
```
