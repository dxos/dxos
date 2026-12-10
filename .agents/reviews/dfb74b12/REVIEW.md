---
branch: dm/sweet-edison-aznjgq
commit: dfb74b122af50e57397d365ca0f85af85fe9c7a5
base: 66f2573ac3d7775670f46e611f93857eb33e5c46
mode: fast
createdAt: 2026-12-10T11:40:43.923Z
isFinalized: true
groups: 220
rules: [atom-lifetime-bound-to-owner, code-not-in-strings, consistent-file-naming-within-folder, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-casts, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, ref-collections-via-query, reuse-shared-test-layer, store-events-not-projections, structured-logging-not-console, typename-via-schema-not-string]
reviewId: dfb74b12
---

_1 error(s), 28 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- dfb74b12-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:109
- dfb74b12-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:145
- dfb74b12-3 - ignored:pre-existing - log-fire-and-forget-rejections - packages/core/compute/compute-runtime/src/TriggerManager.ts:85
- dfb74b12-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:331
- dfb74b12-5 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:458
- dfb74b12-6 - ignored:pre-existing - store-events-not-projections - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:530
- dfb74b12-7 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:842
- dfb74b12-8 - ignored:pre-existing - consistent-private-field-convention - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1253
- dfb74b12-9 - ignored:intentional - reuse-shared-test-layer - packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:40
- dfb74b12-10 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13
- dfb74b12-11 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27
- dfb74b12-12 - ignored:pre-existing - ref-collections-via-query - packages/plugins/plugin-routine/src/util/wire.ts:33
- dfb74b12-13 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142
- dfb74b12-14 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198
- dfb74b12-15 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:987
- dfb74b12-16 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30
- dfb74b12-17 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66
- dfb74b12-18 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16
- dfb74b12-19 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40
- dfb74b12-20 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52
- dfb74b12-21 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:19
- dfb74b12-22 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-agent/src/stories/CommentAgent.stories.tsx:307
- dfb74b12-23 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-agent/src/stories/DiscordAgent.stories.tsx:33
- dfb74b12-24 - ignored:pre-existing - named-durations-and-budgets - packages/stories/stories-agent/src/stories/DiscordAgent.stories.tsx:96
- dfb74b12-25 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-agent/src/stories/DiscordPipeline.stories.tsx:32
- dfb74b12-26 - ignored:pre-existing - typename-via-schema-not-string - packages/stories/stories-agent/src/testing/actors/harness.tsx:233
- dfb74b12-27 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-assistant/src/stories/agents/AgentPlayground.stories.tsx:102
- dfb74b12-28 - ignored:pre-existing - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:520
- dfb74b12-29 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/stories/storybook-testing/src/StoryEdge.ts:1

## Issues

# WARN dfb74b12-1 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:109`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 109-120 (`const recordingRemoteManager = () => {`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:145`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 145-155 (`const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effe...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-3 log-fire-and-forget-rejections `packages/core/compute/compute-runtime/src/TriggerManager.ts:85`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 85-96 (`};`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-4 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:331`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 331-350 (`const CRON_PERIOD_SAMPLES = 8;`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-5 atom-lifetime-bound-to-owner `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:458`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 458-481 (`private _state: Atom.Writable<TriggerDispatcherState> = Atom.make<TriggerDisp...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-6 store-events-not-projections `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:530`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.88. The likeliest place is lines 530-553 (`private _markStaleReference = (trigger: Trigger.Trigger, error: Error): void ...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# ERROR dfb74b12-7 no-casts `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:842`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 842-854 (`(trigger) =>`, location confidence 0.14). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-8 consistent-private-field-convention `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1253`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.83. The likeliest place is lines 1253-1276 (`#subscribeToTriggers = (): Effect.Effect<void> =>`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-9 reuse-shared-test-layer `packages/plugins/plugin-routine/src/operations/reset-routine.test.ts:40`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.81. The likeliest place is lines 40-51 (`const recordingManager = () => {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-10 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 13-26 (`import * as Plugin from '@dxos/app-framework/Plugin';`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-11 operations-resolve-database-from-service `packages/plugins/plugin-routine/src/types/RoutineOperation.ts:27`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.97. The likeliest place is lines 27-38 (`export const CreateTriggerFromTemplate = Operation.make({`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-12 ref-collections-via-query `packages/plugins/plugin-routine/src/util/wire.ts:33`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.89. The likeliest place is lines 33-44 (`export const wireTriggers = (routine: Routine.Routine): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-13 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:142`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 142-166 (`const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerS...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-14 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:198`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.95. The likeliest place is lines 198-215 (`const COUNT = ``, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-15 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:987`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 987-1010 (`const convertedCells: Record<string, string | number> = {};`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:30`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 30-41 (`const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-17 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-companies.script.ts:66`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 66-79 (`Record.fromEntries,`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-18 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 16-27 (`const FileFollowUps = Operation.make({`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-19 namespace-brand-key-prefixing `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 40-51 (`const listed = new Set((yield* TaskSet.loadTasks(followUps)).map((task) => ta...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-20 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 52-63 (`name: followUps.name,`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-21 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:19`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.92. The likeliest place is lines 19-22 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-22 consistent-file-naming-within-folder `packages/stories/stories-agent/src/stories/CommentAgent.stories.tsx:307`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 307-317 (`export const Markdown: Story = {`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-23 consistent-file-naming-within-folder `packages/stories/stories-agent/src/stories/DiscordAgent.stories.tsx:33`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 33-41 (`const meta: Meta<StoryArgs> = {`, location confidence 0.57). Judged with added `package, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-24 named-durations-and-budgets `packages/stories/stories-agent/src/stories/DiscordAgent.stories.tsx:96`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.80. The likeliest place is lines 96-107 (`const findEntry = (monitor: HTMLElement, text: string) =>`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-25 consistent-file-naming-within-folder `packages/stories/stories-agent/src/stories/DiscordPipeline.stories.tsx:32`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 32-40 (`const meta: Meta<StoryArgs> = {`, location confidence 0.45). Judged with added `package, siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-26 typename-via-schema-not-string `packages/stories/stories-agent/src/testing/actors/harness.tsx:233`

System One judges this a likely violation of `typename-via-schema-not-string` (Refer to a type's typename through its schema, never a string literal), p=0.89. The likeliest place is lines 233-240 (`const ARTICLE_TYPES = [`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-27 consistent-file-naming-within-folder `packages/stories/stories-assistant/src/stories/agents/AgentPlayground.stories.tsx:102`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 102-113 (`export const Default: Story = {`, location confidence 0.70). Judged with added `package, siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-28 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:520`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.85. The likeliest place is lines 520-531 (`Obj.setParent(agent, project);`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN dfb74b12-29 import-as-namespace-is-all-or-nothing `packages/stories/storybook-testing/src/StoryEdge.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-12 (`export {`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `66f2573ac3d7775670f46e611f93857eb33e5c46`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 29 violations written to fragments, 335 uncertain, 1426 clean, 0 unanswered
- left for an agentic reviewer: 104 batch(es)

```text
requests: 801 (199 verdicts re-asked with context the model requested)
estimated input tokens: 6319734
billed input tokens: 5906580 (cost $0.2481)
measured chars per token: 3.21
```
