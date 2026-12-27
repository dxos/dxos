---
branch: dm/sweet-edison-aznjgq
commit: 6eb59e04812a14c2b5be81c39969567c4480382e
base: 66f2573ac3d7775670f46e611f93857eb33e5c46
mode: fast
createdAt: 2026-12-10T12:04:31.890Z
isFinalized: true
groups: 330
rules: [assistant-stories-offer-prompt-suggestions, atom-lifetime-bound-to-owner, call-effect-api-not-promise-bridge, code-not-in-strings, consistent-file-naming-within-folder, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, ref-collections-via-query, reuse-shared-test-layer, store-events-not-projections, structured-logging-not-console, typename-via-schema-not-string]
reviewId: 6eb59e04
---

_3 error(s), 51 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 6eb59e04-1 - ignored:pre-existing - code-not-in-strings - packages/apps/composer-app/src/demo/service-discovery/model.ts:38
- 6eb59e04-2 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/attachments.test.ts:55
- 6eb59e04-3 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/code-mode.test.ts:102
- 6eb59e04-4 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-code-mode/src/code-mode.test.ts:169
- 6eb59e04-5 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/code-mode.test.ts:189
- 6eb59e04-6 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/core/compute/agent-code-mode/src/code-mode.test.ts:711
- 6eb59e04-7 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/describe.test.ts:70
- 6eb59e04-8 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/describe.test.ts:112
- 6eb59e04-9 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/describe.test.ts:290
- 6eb59e04-10 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/agent-code-mode/src/dialect-plain.ts:31
- 6eb59e04-11 - ignored:pre-existing - no-casts - packages/core/compute/agent-code-mode/src/dialect-plain.ts:144
- 6eb59e04-12 - ignored:false-positive - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/eval-tool.ts:429
- 6eb59e04-13 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/metering.test.ts:75
- 6eb59e04-14 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/metering.test.ts:99
- 6eb59e04-15 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/producer.test.ts:40
- 6eb59e04-16 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:102
- 6eb59e04-17 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:125
- 6eb59e04-18 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:82
- 6eb59e04-19 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:82
- 6eb59e04-20 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:104
- 6eb59e04-21 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:217
- 6eb59e04-22 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:217
- 6eb59e04-23 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:266
- 6eb59e04-24 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:307
- 6eb59e04-25 - ignored:pre-existing - inline-obj-parent - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:595
- 6eb59e04-26 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:109
- 6eb59e04-27 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:145
- 6eb59e04-28 - ignored:pre-existing - log-fire-and-forget-rejections - packages/core/compute/compute-runtime/src/TriggerManager.ts:85
- 6eb59e04-29 - ignored:pre-existing - store-events-not-projections - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:131
- 6eb59e04-30 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:331
- 6eb59e04-31 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:458
- 6eb59e04-32 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:842
- 6eb59e04-33 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/thread.test.ts:377
- 6eb59e04-34 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:251
- 6eb59e04-35 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122
- 6eb59e04-36 - ignored:intentional - reuse-shared-test-layer - packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:40
- 6eb59e04-37 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13
- 6eb59e04-38 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27
- 6eb59e04-39 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/util/wire.ts:33
- 6eb59e04-40 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142
- 6eb59e04-41 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198
- 6eb59e04-42 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:987
- 6eb59e04-43 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30
- 6eb59e04-44 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66
- 6eb59e04-45 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16
- 6eb59e04-46 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40
- 6eb59e04-47 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52
- 6eb59e04-48 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:19
- 6eb59e04-49 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-agent/src/stories/CommentAgent.stories.tsx:307
- 6eb59e04-50 - ignored:pre-existing - named-durations-and-budgets - packages/stories/stories-agent/src/stories/DiscordAgent.stories.tsx:96
- 6eb59e04-51 - ignored:pre-existing - typename-via-schema-not-string - packages/stories/stories-agent/src/testing/actors/harness.tsx:233
- 6eb59e04-52 - ignored:pre-existing - code-not-in-strings - packages/stories/stories-assistant/src/discovery/victoria.ts:37
- 6eb59e04-53 - resolved - assistant-stories-offer-prompt-suggestions - packages/stories/stories-assistant/src/stories/agents/AgentPlayground.stories.tsx:333
- 6eb59e04-54 - ignored:pre-existing - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:520

## Issues

# WARN 6eb59e04-1 code-not-in-strings `packages/apps/composer-app/src/demo/service-discovery/model.ts:38`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 38-51 (`const match = (text: string | undefined, pattern: RegExp): string | undefined...`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-2 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/attachments.test.ts:55`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.84. The likeliest place is lines 55-69 (`const operations: Operation.OperationService = {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-3 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/code-mode.test.ts:102`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 102-115 (`const TestLayer = AssistantTestLayer({`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-4 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-code-mode/src/code-mode.test.ts:169`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 169-188 (`input: JSON.stringify({ title: 'Run the program', code }),`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-5 code-not-in-strings `packages/core/compute/agent-code-mode/src/code-mode.test.ts:189`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.87. The likeliest place is lines 189-212 (`describe('code mode', { tags: ['model-fixture'] }, () => {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-6 call-effect-api-not-promise-bridge `packages/core/compute/agent-code-mode/src/code-mode.test.ts:711`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.85. The likeliest place is lines 711-729 (`'promise',`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-7 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/describe.test.ts:70`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.88. The likeliest place is lines 70-87 (`const lastToolResult = ({ prompt }: ScriptedLanguageModel.ScriptedRequest): s...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-8 flat-layer-composition `packages/core/compute/agent-code-mode/src/describe.test.ts:112`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 112-121 (`const run = Effect.fnUntraced(function* (`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-9 code-not-in-strings `packages/core/compute/agent-code-mode/src/describe.test.ts:290`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.84. The likeliest place is lines 290-301 (`const code = `yield* print((yield* Database.query(Filter.id('${feature.id}'))...`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6eb59e04-10 errors-extend-base-error `packages/core/compute/agent-code-mode/src/dialect-plain.ts:31`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 31-42 (`export class UnknownObjectTypeError extends Schema.TaggedError<UnknownObjectT...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6eb59e04-11 no-casts `packages/core/compute/agent-code-mode/src/dialect-plain.ts:144`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 144-155 (`ref: (obj: Obj.Unknown) => Ref.make(obj),`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-12 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/eval-tool.ts:429`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 429-440 (`const evalInput = (input: string): { code: string; title?: string } => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-13 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/metering.test.ts:75`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.83. The likeliest place is lines 75-86 (`const runtime = Context.make(Database.Service, { db }).pipe(`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-14 code-not-in-strings `packages/core/compute/agent-code-mode/src/metering.test.ts:99`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.87. The likeliest place is lines 99-110 (`code: ``, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-15 code-not-in-strings `packages/core/compute/agent-code-mode/src/producer.test.ts:40`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.82. The likeliest place is lines 40-48 (`const DIALECTS = [`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-16 flat-layer-composition `packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:102`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 102-113 (`const run = Effect.fnUntraced(function* (code: string) {`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-17 code-not-in-strings `packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:125`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.93. The likeliest place is lines 125-138 (`const SETUP = ``, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-18 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:82`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.82. The likeliest place is lines 82-93 (`const hostOperations: Operation.OperationService = {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-19 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:82`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.83. The likeliest place is lines 82-93 (`const hostOperations: Operation.OperationService = {`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-20 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:104`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.91. The likeliest place is lines 104-115 (`describe('worker sandbox in a Web Worker', () => {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-21 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:217`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.82. The likeliest place is lines 217-240 (`return Effect.promise(() => db.flush()).pipe(`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-22 no-sleep-in-test `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:217`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.89. The likeliest place is lines 217-240 (`return Effect.promise(() => db.flush()).pipe(`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-23 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:266`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 266-289 (`const weatherRegistry: ServiceRegistry.ServiceRegistry = (() => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-24 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:307`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.90. The likeliest place is lines 307-330 (`update(task, (task) => { task.priority = task.title.length; });`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-25 inline-obj-parent `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:595`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.85. The likeliest place is lines 595-618 (`const output = await runWith(`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-26 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:109`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 109-120 (`const recordingRemoteManager = () => {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-27 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:145`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 145-155 (`const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effe...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-28 log-fire-and-forget-rejections `packages/core/compute/compute-runtime/src/TriggerManager.ts:85`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 85-96 (`};`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-29 store-events-not-projections `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:131`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.88. The likeliest place is lines 131-154 (`interface RuntimeTriggerState {`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-30 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:331`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 331-350 (`const CRON_PERIOD_SAMPLES = 8;`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-31 atom-lifetime-bound-to-owner `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:458`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.87. The likeliest place is lines 458-481 (`private _state: Atom.Writable<TriggerDispatcherState> = Atom.make<TriggerDisp...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6eb59e04-32 no-casts `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:842`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 842-854 (`(trigger) =>`, location confidence 0.12). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-33 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/thread.test.ts:377`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.83. The likeliest place is lines 377-393 (`describe('resolveRewind', () => {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-34 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:251`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 251-259 (`const deliveryRows = new WeakMap<`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-35 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:122`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.82. The likeliest place is lines 122-133 (`for (const ref of routine.triggers) {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-36 reuse-shared-test-layer `packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:40`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.80. The likeliest place is lines 40-51 (`const recordingManager = () => {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-37 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.86. The likeliest place is lines 13-26 (`import * as Plugin from '@dxos/app-framework/Plugin';`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-38 operations-resolve-database-from-service `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.97. The likeliest place is lines 27-38 (`export const CreateTriggerFromTemplate = Operation.make({`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-39 ref-collections-via-query `packages/plugins/plugin-routine/src/util/wire.ts:33`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.87. The likeliest place is lines 33-44 (`export const wireTriggers = (routine: Routine.Routine): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-40 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 142-166 (`const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerS...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-41 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.94. The likeliest place is lines 198-215 (`const COUNT = ``, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-42 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:987`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 987-1010 (`const convertedCells: Record<string, string | number> = {};`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-43 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 30-41 (`const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-44 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 66-79 (`Record.fromEntries,`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-45 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 16-27 (`const FileFollowUps = Operation.make({`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-46 namespace-brand-key-prefixing `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.85. The likeliest place is lines 40-51 (`const listed = new Set((yield* TaskSet.loadTasks(followUps)).map((task) => ta...`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-47 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 52-63 (`name: followUps.name,`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-48 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:19`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.92. The likeliest place is lines 19-22 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-49 consistent-file-naming-within-folder `packages/stories/stories-agent/src/stories/CommentAgent.stories.tsx:307`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 307-317 (`export const Markdown: Story = {`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-50 named-durations-and-budgets `packages/stories/stories-agent/src/stories/DiscordAgent.stories.tsx:96`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.82. The likeliest place is lines 96-107 (`const findEntry = (monitor: HTMLElement, text: string) =>`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-51 typename-via-schema-not-string `packages/stories/stories-agent/src/testing/actors/harness.tsx:233`

System One judges this a likely violation of `typename-via-schema-not-string` (Refer to a type's typename through its schema, never a string literal), p=0.87. The likeliest place is lines 233-240 (`const ARTICLE_TYPES = [`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-52 code-not-in-strings `packages/stories/stories-assistant/src/discovery/victoria.ts:37`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.96. The likeliest place is lines 37-81 (`const match = (text: string | undefined, pattern: RegExp): string | undefined...`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-53 assistant-stories-offer-prompt-suggestions `packages/stories/stories-assistant/src/stories/agents/AgentPlayground.stories.tsx:333`

System One judges this a likely violation of `assistant-stories-offer-prompt-suggestions` (A story with a live assistant chat offers the prompts it is meant to be driven with), p=0.88. The likeliest place is lines 333-336 (`* 1. As Rich: "Let me know when Dima's indexer PR is up." — a goal and its wa...`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6eb59e04-54 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:520`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.89. The likeliest place is lines 520-531 (`Obj.setParent(agent, project);`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `66f2573ac3d7775670f46e611f93857eb33e5c46`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 54 violations written to fragments, 518 uncertain, 2142 clean, 0 unanswered
- left for an agentic reviewer: 115 batch(es)

```text
requests: 1146 (321 verdicts re-asked with context the model requested)
estimated input tokens: 10424219
billed input tokens: 9723132 (cost $0.4084)
measured chars per token: 3.22
```
