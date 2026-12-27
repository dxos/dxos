---
branch: dm/fervent-ride-xlkw5f
commit: 51189b5fb22b814ff1ba3c60914f2016cc717bc1
base: 12ba949e980810f4f407bea639473af2630e9709
mode: fast
createdAt: 2026-12-24T10:39:41.175Z
isFinalized: true
groups: 272
rules: [bounded-live-state, effect-fn-not-hand-wrapped-gen, flat-layer-composition, import-as-namespace-is-all-or-nothing, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-brand-key-prefixing, no-bare-ref-schema-alias, no-try-catch-in-effect-code, one-changeset-per-pr, one-test-suite-per-module, scope-multi-tenant-queries-by-space, setter-must-not-own-transaction, stable-component-for-optional-content, test-asserts-real-behavior, test-real-scenario-not-narrower-proxy, use-context-scoped-cancellation, workerd-variant-imports-conditioned-barrel]
reviewId: 51189b5f
---

_1 error(s), 23 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 51189b5f-1 - ignored:intentional - one-changeset-per-pr - .changeset/budget-meter-arguments.md:1
- 51189b5f-2 - ignored:false-positive - setter-must-not-own-transaction - packages/core/compute/compute/src/Budget.ts:45
- 51189b5f-3 - ignored:false-positive - flat-layer-composition - packages/core/compute/pipeline-transcription/src/meeting/EntityStage.ts:161
- 51189b5f-4 - ignored:false-positive - namespace-brand-key-prefixing - packages/core/compute/pipeline-transcription/src/meeting/errors.ts:1
- 51189b5f-5 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline-transcription/src/meeting/optional-service.ts:16
- 51189b5f-6 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline-transcription/src/meeting/summary-edit.test.ts:74
- 51189b5f-7 - ignored:intentional - bounded-live-state - packages/core/compute/pipeline-transcription/src/meeting/summary-rewrite.ts:114
- 51189b5f-8 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/pipeline-transcription/src/meeting/SummaryStage.ts:1
- 51189b5f-9 - ignored:false-positive - scope-multi-tenant-queries-by-space - packages/core/compute/pipeline-transcription/src/meeting/Workspace.ts:59
- 51189b5f-10 - ignored:false-positive - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-meeting/dx.config.ts:97
- 51189b5f-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/extraction/annotate-nouns.script.ts:39
- 51189b5f-12 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/extraction/meeting-notes.script.ts:52
- 51189b5f-13 - ignored:intentional - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-meeting/src/extraction/summary-scripts.test.ts:22
- 51189b5f-14 - ignored:intentional - one-test-suite-per-module - packages/plugins/plugin-meeting/src/extraction/summary-scripts.test.ts:69
- 51189b5f-15 - resolved - no-bare-ref-schema-alias - packages/plugins/plugin-meeting/src/extraction/templates.ts:13
- 51189b5f-16 - ignored:pre-existing - no-try-catch-in-effect-code - packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:94
- 51189b5f-17 - ignored:pre-existing - use-context-scoped-cancellation - packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:202
- 51189b5f-18 - ignored:pre-existing - use-context-scoped-cancellation - packages/stories/stories-meeting/src/stories/product-demo/cast.ts:84
- 51189b5f-19 - ignored:false-positive - stable-component-for-optional-content - packages/stories/stories-meeting/src/stories/product-demo/DemoPanels.tsx:309
- 51189b5f-20 - ignored:false-positive - log-fire-and-forget-rejections - packages/stories/stories-meeting/src/stories/product-demo/real-call.ts:64
- 51189b5f-21 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/stories/stories-meeting/src/stories/product-demo/summary/seed.ts:32
- 51189b5f-22 - resolved - named-durations-and-budgets - packages/stories/stories-meeting/src/stories/product-demo/summary/summary.live.test.ts:103
- 51189b5f-23 - ignored:intentional - test-asserts-real-behavior - packages/stories/stories-meeting/src/stories/product-demo/summary/summary.live.test.ts:115
- 51189b5f-24 - ignored:pre-existing - no-try-catch-in-effect-code - packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:182

## Issues

# WARN 51189b5f-1 one-changeset-per-pr `.changeset/budget-meter-arguments.md:1`

System One judges this a likely violation of `one-changeset-per-pr` (A PR carries at most one changeset, and none for a chore), p=0.97. This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-2 setter-must-not-own-transaction `packages/core/compute/compute/src/Budget.ts:45`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.85. The likeliest place is lines 45-55 (`export const set = (subject: Obj.Unknown, budget: Budget | undefined): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-3 flat-layer-composition `packages/core/compute/pipeline-transcription/src/meeting/EntityStage.ts:161`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 161-172 (`).pipe(`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-4 namespace-brand-key-prefixing `packages/core/compute/pipeline-transcription/src/meeting/errors.ts:1`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.84. The likeliest place is lines 1-9 (`import { BaseError } from '@dxos/errors';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline-transcription/src/meeting/optional-service.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.92. The likeliest place is lines 16-29 (`export const optionalService = <Id, Shape>(`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline-transcription/src/meeting/summary-edit.test.ts:74`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 74-85 (`user: request.text,`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 51189b5f-7 bounded-live-state `packages/core/compute/pipeline-transcription/src/meeting/summary-rewrite.ts:114`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 114-124 (`threadId: outline.id,`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-8 import-as-namespace-is-all-or-nothing `packages/core/compute/pipeline-transcription/src/meeting/SummaryStage.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-17 (`import { Text } from '@dxos/schema';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-9 scope-multi-tenant-queries-by-space `packages/core/compute/pipeline-transcription/src/meeting/Workspace.ts:59`

System One judges this a likely violation of `scope-multi-tenant-queries-by-space` (Every space-scoped query and key leads with spaceId), p=0.80. The likeliest place is lines 59-70 (`export const load = Effect.fnUntraced(function* () {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-10 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-meeting/dx.config.ts:97`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.80. The likeliest place is lines 97-108 (`AppCapability.durableOperation(`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-11 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/extraction/annotate-nouns.script.ts:39`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 39-50 (`const workspace = yield* Workspace.load();`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-12 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/extraction/meeting-notes.script.ts:52`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 52-63 (`return yield* TranscriptFeed.lines(transcript).pipe(`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-13 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-meeting/src/extraction/summary-scripts.test.ts:22`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 22-27 (`const model = ScriptedLanguageModel.scriptedAiService((request) => ({`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-14 one-test-suite-per-module `packages/plugins/plugin-meeting/src/extraction/summary-scripts.test.ts:69`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.83. The likeliest place is lines 69-80 (`describe('meeting scripts', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-15 no-bare-ref-schema-alias `packages/plugins/plugin-meeting/src/extraction/templates.ts:13`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.96. The likeliest place is lines 13-24 (`import { Outline } from '@dxos/types';`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-16 no-try-catch-in-effect-code `packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:94`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 94-105 (`if (closed) {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-17 use-context-scoped-cancellation `packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:202`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.90. The likeliest place is lines 202-213 (`clearInterval(watching);`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-18 use-context-scoped-cancellation `packages/stories/stories-meeting/src/stories/product-demo/cast.ts:84`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.82. The likeliest place is lines 84-95 (`};`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-19 stable-component-for-optional-content `packages/stories/stories-meeting/src/stories/product-demo/DemoPanels.tsx:309`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.81. The likeliest place is lines 309-320 (`const DemoGrid = ({ scene, artifact, chat, useCells, room }: DemoGridProps) => {`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-20 log-fire-and-forget-rejections `packages/stories/stories-meeting/src/stories/product-demo/real-call.ts:64`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.85. The likeliest place is lines 64-75 (`let inRoom = false;`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-21 effect-fn-not-hand-wrapped-gen `packages/stories/stories-meeting/src/stories/product-demo/summary/seed.ts:32`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 32-43 (`const makeCall = ({ strategy, names }: SummaryOptions) =>`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-22 named-durations-and-budgets `packages/stories/stories-meeting/src/stories/product-demo/summary/summary.live.test.ts:103`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.87. The likeliest place is lines 103-114 (`Pipeline.run(),`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-23 test-asserts-real-behavior `packages/stories/stories-meeting/src/stories/product-demo/summary/summary.live.test.ts:115`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.82. The likeliest place is lines 115-125 (`const total = times.reduce((sum, time) => sum + time, 0);`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51189b5f-24 no-try-catch-in-effect-code `packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:182`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 182-193 (`setStatus('ready');`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `12ba949e980810f4f407bea639473af2630e9709`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 24 violations written to fragments, 360 uncertain, 1751 clean, 0 unanswered
- left for an agentic reviewer: 110 batch(es)

```text
requests: 876 (206 verdicts re-asked with context the model requested)
estimated input tokens: 6100258
billed input tokens: 5619421 (cost $0.2360)
measured chars per token: 3.26
```
