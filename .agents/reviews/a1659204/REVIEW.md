---
branch: HEAD
commit: a16592049a33dc9de695832b5853c7439e23b8f7
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T03:32:38.231Z
isFinalized: true
groups: 181
rules: [attribute-every-decision, bounded-live-state, declare-optional-services-with-noop-layers, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, inject-dependencies-via-constructor, minimal-precise-tests, named-durations-and-budgets, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, per-test-mutable-fixtures, test-real-scenario-not-narrower-proxy]
reviewId: a1659204
---

_2 error(s), 26 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a1659204-1 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:36
- a1659204-2 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:95
- a1659204-3 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:123
- a1659204-4 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:43
- a1659204-5 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:67
- a1659204-6 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:95
- a1659204-7 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:171
- a1659204-8 - ignored:intentional - minimal-precise-tests - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:327
- a1659204-9 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:339
- a1659204-10 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:196
- a1659204-11 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/harness/Harness.ts:237
- a1659204-12 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66
- a1659204-13 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66
- a1659204-14 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.ts:113
- a1659204-15 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- a1659204-16 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:176
- a1659204-17 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:200
- a1659204-18 - ignored:intentional - no-module-level-object-caches - packages/core/compute/assistant/src/session/Origins.ts:13
- a1659204-19 - ignored:false-positive - inject-dependencies-via-constructor - packages/core/compute/assistant/src/session/Origins.ts:13
- a1659204-20 - resolved - bounded-live-state - packages/core/compute/assistant/src/session/Origins.ts:53
- a1659204-21 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/assistant/src/session/Origins.ts:113
- a1659204-22 - ignored:false-positive - flat-layer-composition - packages/core/compute/assistant/src/session/Origins.ts:113
- a1659204-23 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/ThreadToolkit.ts:79
- a1659204-24 - ignored:pre-existing - named-durations-and-budgets - packages/core/compute/assistant/src/session/TrajectoryStore.ts:486
- a1659204-25 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:604
- a1659204-26 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:687
- a1659204-27 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/SqlService.ts:48
- a1659204-28 - ignored:intentional - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/ThreadCard/ThreadCard.stories.tsx:72

## Issues

# WARN a1659204-1 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:36`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 36-56 (`type Step =`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-2 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:95`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 95-106 (`const script = (request: ScriptedLanguageModel.ScriptedRequest) => {`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-3 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:123`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.90. The likeliest place is lines 123-133 (`const layer = () =>`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-4 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:43`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 43-54 (`const makeHarnessWith = Effect.fnUntraced(function* (options: Pick<Harness.Ha...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-5 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:67`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 67-76 (`const script = (request: ScriptedLanguageModel.ScriptedRequest) => {`, location confidence 0.60). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-6 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:95`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 95-112 (`const openTabWith = (options: AgentService.Options) =>`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-7 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:171`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 171-182 (`const taken = (feed: Feed.Feed) =>`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-8 minimal-precise-tests `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:327`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.80. The likeliest place is lines 327-338 (`for (const [title, locks] of [`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-9 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:339`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.82. The likeliest place is lines 339-350 (`started = yield* Deferred.make<void>();`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-10 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:196`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 196-221 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-11 flat-layer-composition `packages/core/compute/assistant/src/harness/Harness.ts:237`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 237-260 (`const build = (options: HarnessOptions, scope: Scope.Closeable): Effect.Effec...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-12 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.93. The likeliest place is lines 66-77 (`const ran: [string, string | undefined, number][] = [];`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-13 no-sleep-in-test `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 66-77 (`const ran: [string, string | undefined, number][] = [];`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-14 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.ts:113`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 113-124 (`export const runLanes = <R>(`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a1659204-15 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.91. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-16 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:176`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 176-187 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-17 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:200`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 200-211 (`return ToolExecutionServices.pipe(`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-18 no-module-level-object-caches `packages/core/compute/assistant/src/session/Origins.ts:13`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 13-31 (`import * as SqlService from '@dxos/compute/SqlService';`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-19 inject-dependencies-via-constructor `packages/core/compute/assistant/src/session/Origins.ts:13`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.86. The likeliest place is lines 13-31 (`import * as SqlService from '@dxos/compute/SqlService';`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a1659204-20 bounded-live-state `packages/core/compute/assistant/src/session/Origins.ts:53`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.86. The likeliest place is lines 53-58 (`yield* sql`INSERT OR IGNORE INTO own_event ${sql.insert(Array.map(ids, (id) =...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-21 declare-optional-services-with-noop-layers `packages/core/compute/assistant/src/session/Origins.ts:113`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.85. The likeliest place is lines 113-124 (`const withStore = <A>(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-22 flat-layer-composition `packages/core/compute/assistant/src/session/Origins.ts:113`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 113-124 (`const withStore = <A>(`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-23 flat-layer-composition `packages/core/compute/assistant/src/session/ThreadToolkit.ts:79`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 79-93 (`DelegateToolkit.toLayer({`, location confidence 0.57). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-24 named-durations-and-budgets `packages/core/compute/assistant/src/session/TrajectoryStore.ts:486`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.83. The likeliest place is lines 486-509 (`export const waitForThread = Effect.fnUntraced(function* (`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-25 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:604`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 604-621 (`const entryMessages = new WeakMap<Reducer.PromptEntry, Message.Message>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-26 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:687`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 687-710 (`- A second feed per thread; loses the shared history and doubles the cache.`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-27 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/SqlService.ts:48`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 48-53 (`export const key = SqlService.key;`, location confidence 0.39). Judged with added `importers` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN a1659204-28 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/ThreadCard/ThreadCard.stories.tsx:72`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.84. The likeliest place is lines 72-83 (`export const WaitingNarrow: Story = {`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 28 violations written to fragments, 293 uncertain, 887 clean, 0 unanswered
- left for an agentic reviewer: 112 batch(es)

```text
requests: 572 (185 verdicts re-asked with context the model requested)
estimated input tokens: 6448616
billed input tokens: 6108796 (cost $0.2566)
measured chars per token: 3.17
```
