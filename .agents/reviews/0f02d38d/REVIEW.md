---
branch: HEAD
commit: 0f02d38d8143de39d047317b14f567db748658e4
base: 38365ee83076de61ce6b6ad8328752d1f1db1399
mode: fast
createdAt: 2026-12-30T16:35:20.343Z
isFinalized: true
groups: 112
rules: [attribute-every-decision, bounded-live-state, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, flat-layer-composition, inject-dependencies-via-constructor, named-durations-and-budgets, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, options-object-with-defaults, per-test-mutable-fixtures, reuse-shared-test-layer, test-real-scenario-not-narrower-proxy]
reviewId: 0f02d38d
---

_1 error(s), 17 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 0f02d38d-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:135
- 0f02d38d-2 - ignored:pre-existing - reuse-shared-test-layer - packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:206
- 0f02d38d-3 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:64
- 0f02d38d-4 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:137
- 0f02d38d-5 - resolved - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:661
- 0f02d38d-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:198
- 0f02d38d-7 - ignored:pre-existing - options-object-with-defaults - packages/core/compute/assistant/src/harness/Harness.ts:1143
- 0f02d38d-8 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/Origins.ts:23
- 0f02d38d-9 - resolved - bounded-live-state - packages/core/compute/assistant/src/session/Origins.ts:50
- 0f02d38d-10 - ignored:pre-existing - inject-dependencies-via-constructor - packages/core/compute/assistant/src/session/Origins.ts:50
- 0f02d38d-11 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/assistant/src/session/Origins.ts:138
- 0f02d38d-12 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/Origins.ts:138
- 0f02d38d-13 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/session/Origins.ts:138
- 0f02d38d-14 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:34
- 0f02d38d-15 - ignored:false-positive - flat-layer-composition - packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:110
- 0f02d38d-16 - ignored:pre-existing - named-durations-and-budgets - packages/core/compute/assistant/src/session/TrajectoryStore.ts:565
- 0f02d38d-17 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:691
- 0f02d38d-18 - ignored:pre-existing - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:797

## Issues

# WARN 0f02d38d-1 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:135`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 135-156 (`const layer = () =>`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-2 reuse-shared-test-layer `packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:206`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.82. The likeliest place is lines 206-230 (`const service: SqlService.Service = {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-3 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:64`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 64-78 (`turn(request, feed, append).pipe(Effect.as([])),`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-4 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:137`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 137-156 (`const open = (options: Pick<Harness.HarnessOptions, 'makeTurnProducer' | 'thr...`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-5 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:661`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.89. The likeliest place is lines 661-684 (`);`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-6 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:198`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 198-220 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-7 options-object-with-defaults `packages/core/compute/assistant/src/harness/Harness.ts:1143`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.81. The likeliest place is lines 1143-1166 (`const withdraw = Effect.fnUntraced(function* ({ sole }: ChatLock.Hold, until:...`, location confidence 0.87). Judged with added `importers, public-api` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-8 no-module-level-object-caches `packages/core/compute/assistant/src/session/Origins.ts:23`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 23-34 (`const DATABASE = 'origins';`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 0f02d38d-9 bounded-live-state `packages/core/compute/assistant/src/session/Origins.ts:50`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 50-61 (`export const record = Effect.fnUntraced(function* (`, location confidence 0.50). Judged with added `diff, importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-10 inject-dependencies-via-constructor `packages/core/compute/assistant/src/session/Origins.ts:50`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.80. The likeliest place is lines 50-61 (`export const record = Effect.fnUntraced(function* (`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-11 declare-optional-services-with-noop-layers `packages/core/compute/assistant/src/session/Origins.ts:138`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.87. The likeliest place is lines 138-149 (`const withStore = <A>(effect: Effect.Effect<A, SqlError.SqlError, SqlClient.S...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-12 flat-layer-composition `packages/core/compute/assistant/src/session/Origins.ts:138`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 138-149 (`const withStore = <A>(effect: Effect.Effect<A, SqlError.SqlError, SqlClient.S...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-13 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/session/Origins.ts:138`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 138-149 (`const withStore = <A>(effect: Effect.Effect<A, SqlError.SqlError, SqlClient.S...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-14 per-test-mutable-fixtures `packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:34`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.80. The likeliest place is lines 34-37 (`const TestLayer = TestDatabaseLayer({`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-15 flat-layer-composition `packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:110`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 110-121 (`const cutOff = yield* begin(feed).pipe(Effect.provideService(Database.Service...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-16 named-durations-and-budgets `packages/core/compute/assistant/src/session/TrajectoryStore.ts:565`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.84. The likeliest place is lines 565-588 (`export const waitForThread = Effect.fnUntraced(function* (`, location confidence 0.36). Judged with added `siblings` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-17 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:691`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 691-708 (`const entryMessages = new WeakMap<Reducer.PromptEntry, Message.Message>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0f02d38d-18 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:797`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.88. The likeliest place is lines 797-808 (`- Grouping rows by lane; needs the virtual list to accept moved rows (`ListMo...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `38365ee83076de61ce6b6ad8328752d1f1db1399`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 18 violations written to fragments, 318 uncertain, 161 clean, 0 unanswered
- left for an agentic reviewer: 98 batch(es)

```text
requests: 330 (203 verdicts re-asked with context the model requested)
estimated input tokens: 5195541
billed input tokens: 4981130 (cost $0.2092)
measured chars per token: 3.13
```
