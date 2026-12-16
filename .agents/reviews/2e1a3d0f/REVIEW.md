---
branch: dm/trusting-cori-q0mduv
commit: 2e1a3d0f2285da0627be3cebb81ead61ae5db64b
base: f6c6a70b2d67df216597783384461e35d373ad27
mode: fast
createdAt: 2026-12-08T15:06:24.883Z
isFinalized: true
groups: 280
rules: [code-not-in-strings, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, flat-layer-composition, import-as-namespace-is-all-or-nothing, namespace-export-with-internal-hiding, no-lint-suppression-to-pass, no-trivial-wrappers-over-official-apis, operations-resolve-database-from-service, per-test-mutable-fixtures, ref-collections-via-query, story-for-new-ui-component, structured-logging-not-console]
reviewId: 2e1a3d0f
---

_0 error(s), 27 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 2e1a3d0f-1 - ignored:false-positive - structured-logging-not-console - packages/core/compute/compute/src/Trace.ts:53
- 2e1a3d0f-2 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline-support/src/Draft.ts:40
- 2e1a3d0f-3 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline-support/src/Entities.ts:41
- 2e1a3d0f-4 - ignored:false-positive - namespace-export-with-internal-hiding - packages/core/compute/pipeline-support/src/index.ts:1
- 2e1a3d0f-5 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline-support/src/SupportStage.ts:147
- 2e1a3d0f-6 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/pipeline-support/src/SupportStage.ts:196
- 2e1a3d0f-7 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/pipeline-support/src/Terms.ts:1
- 2e1a3d0f-8 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline/src/Source.ts:69
- 2e1a3d0f-9 - ignored:other - story-for-new-ui-component - packages/plugins/plugin-routine/src/components/PipelineItems/PipelineItems.tsx:36
- 2e1a3d0f-10 - ignored:false-positive - empty-container-uses-empty - packages/plugins/plugin-routine/src/components/PipelinePanel/PipelinePanel.tsx:166
- 2e1a3d0f-11 - ignored:false-positive - ref-collections-via-query - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:49
- 2e1a3d0f-12 - resolved - empty-container-uses-empty - packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:246
- 2e1a3d0f-13 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:100
- 2e1a3d0f-14 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:124
- 2e1a3d0f-15 - ignored:intentional - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:163
- 2e1a3d0f-16 - ignored:intentional - no-lint-suppression-to-pass - packages/plugins/plugin-script/src/skills/examples/support-inbox.script.ts:1
- 2e1a3d0f-17 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/support-inbox.script.ts:17
- 2e1a3d0f-18 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-script/src/skills/index.ts:1
- 2e1a3d0f-19 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-script/src/skills/PipelineSkill.ts:1
- 2e1a3d0f-20 - ignored:false-positive - operations-resolve-database-from-service - packages/stories/stories-support/src/pipeline/SupportPipeline.test.ts:246
- 2e1a3d0f-21 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/stories/stories-support/src/pipeline/SupportPipeline.ts:1
- 2e1a3d0f-22 - ignored:false-positive - operations-resolve-database-from-service - packages/stories/stories-support/src/pipeline/SupportPipeline.ts:39
- 2e1a3d0f-23 - ignored:false-positive - no-trivial-wrappers-over-official-apis - packages/stories/stories-support/src/processors/confidence.test.ts:28
- 2e1a3d0f-24 - ignored:false-positive - operations-resolve-database-from-service - packages/stories/stories-support/src/processors/documents.ts:19
- 2e1a3d0f-25 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/stories/stories-support/src/processors/documents.ts:19
- 2e1a3d0f-26 - ignored:false-positive - operations-resolve-database-from-service - packages/stories/stories-support/src/processors/research.ts:53
- 2e1a3d0f-27 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/stories/stories-support/src/processors/research.ts:53

## Issues

# WARN 2e1a3d0f-1 structured-logging-not-console `packages/core/compute/compute/src/Trace.ts:53`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 53-70 (`export function write<T>(eventType: EventType<T>, payload: NoInfer<T>): Effec...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline-support/src/Draft.ts:40`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 40-51 (`export const write = ({`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-3 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline-support/src/Entities.ts:41`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 41-52 (`export const extract = ({ sender }: { sender: Support.Sender }): Effect.Effec...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-4 namespace-export-with-internal-hiding `packages/core/compute/pipeline-support/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.80. The likeliest place is lines 1-15 (`export * as Confidence from './Confidence.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline-support/src/SupportStage.ts:147`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 147-158 (`export const ingest = (): Stage.Stage<Input | Message.Message, Envelope> =>`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-6 declare-optional-services-with-noop-layers `packages/core/compute/pipeline-support/src/SupportStage.ts:196`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.89. The likeliest place is lines 196-201 (`const putMemory: PutFacts = (found) =>`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-7 import-as-namespace-is-all-or-nothing `packages/core/compute/pipeline-support/src/Terms.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-6 (`//`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-8 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline/src/Source.ts:69`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 69-80 (`export const feed = <F extends Filter.Any, E, R>(`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-9 story-for-new-ui-component `packages/plugins/plugin-routine/src/components/PipelineItems/PipelineItems.tsx:36`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.95. The likeliest place is lines 36-47 (`export const PipelineItems = ({ items }: PipelineItemsProps) => {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-10 empty-container-uses-empty `packages/plugins/plugin-routine/src/components/PipelinePanel/PipelinePanel.tsx:166`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.87. The likeliest place is lines 166-177 (`>`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-11 ref-collections-via-query `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:49`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.82. The likeliest place is lines 49-60 (`export const RoutineArticle = ({ role, attendableId, subject }: RoutineArticl...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-12 empty-container-uses-empty `packages/plugins/plugin-routine/src/containers/RoutineArticle/RoutineArticle.tsx:246`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.93. The likeliest place is lines 246-258 (`<p className='p-trim-md text-sm text-fg-muted'>{t('pipeline.items.empty.label...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-13 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:100`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 100-123 (`const runnerLayer = (modules: Readonly<Record<string, ModuleRunner.ModuleLoad...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-14 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:124`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 124-143 (`const takeItems = (): string[][] =>`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-15 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:163`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.96. The likeliest place is lines 163-180 (`const ECHO = ``, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-16 no-lint-suppression-to-pass `packages/plugins/plugin-script/src/skills/examples/support-inbox.script.ts:1`

System One judges this a likely violation of `no-lint-suppression-to-pass` (Don't add a lint-disable comment to get past a rule; fix what it points at), p=0.82. The likeliest place is lines 1-12 (`import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-17 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/support-inbox.script.ts:17`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 17-28 (`const SupportInbox = Operation.make({`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-18 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-script/src/skills/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-8 (`export * as PipelineSkill from './PipelineSkill.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-19 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-script/src/skills/PipelineSkill.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-12 (`import * as Skill from '@dxos/compute/Skill';`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-20 operations-resolve-database-from-service `packages/stories/stories-support/src/pipeline/SupportPipeline.test.ts:246`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.82. The likeliest place is lines 246-257 (`const host = { db };`, location confidence 0.39). Judged with added `test` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-21 import-as-namespace-is-all-or-nothing `packages/stories/stories-support/src/pipeline/SupportPipeline.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import type * as Duration from 'effect/Duration';`, location confidence 0.38). Judged with added `public-api` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-22 operations-resolve-database-from-service `packages/stories/stories-support/src/pipeline/SupportPipeline.ts:39`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.87. The likeliest place is lines 39-50 (`export type Options = {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-23 no-trivial-wrappers-over-official-apis `packages/stories/stories-support/src/processors/confidence.test.ts:28`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.83. The likeliest place is lines 28-34 (`const evidence = (value: number, text = 'x'): Support.Evidence => ({`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-24 operations-resolve-database-from-service `packages/stories/stories-support/src/processors/documents.ts:19`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.90. The likeliest place is lines 19-30 (`export const makeRecorder =`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-25 effect-fn-not-hand-wrapped-gen `packages/stories/stories-support/src/processors/documents.ts:19`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 19-30 (`export const makeRecorder =`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-26 operations-resolve-database-from-service `packages/stories/stories-support/src/processors/research.ts:53`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.86. The likeliest place is lines 53-65 (`export const makeResearcher = (`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2e1a3d0f-27 effect-fn-not-hand-wrapped-gen `packages/stories/stories-support/src/processors/research.ts:53`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.90. The likeliest place is lines 53-65 (`export const makeResearcher = (`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `f6c6a70b2d67df216597783384461e35d373ad27`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 27 violations written to fragments, 400 uncertain, 2000 clean, 0 unanswered
- left for an agentic reviewer: 106 batch(es)

```text
requests: 1019 (254 verdicts re-asked with context the model requested)
estimated input tokens: 6461193
billed input tokens: 5965946 (cost $0.2506)
measured chars per token: 3.25
```

## Appendix: triage notes

- 2e1a3d0f-9 (other): `PipelineItems` is rendered by the RoutineArticle pipeline stories and both recorded demos; a standalone story is left for a follow-up.
- effect-fn-not-hand-wrapped-gen (2, 3, 5, 8, 17, 25, 27): these return a Stage, a handler or a curried recorder whose explicit return type documents the error and service channels; converting them is a style pass outside this PR.
- 2e1a3d0f-6: `putMemory` treats `MemoryService` as optional on purpose, so a pipeline with no memory still runs; the script declares the service.
- 2e1a3d0f-10: line 166 is the error state, not an empty state.
- operations-resolve-database-from-service (20, 22, 24, 26): these are host factories that receive the database from the host capability, not operation inputs.

