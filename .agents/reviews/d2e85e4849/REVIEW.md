---
branch: HEAD
commit: d2e85e484971f6cead27819a56e1264881e9b017
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T00:16:37.400Z
isFinalized: true
groups: 161
rules: [attribute-every-decision, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, flat-layer-composition, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, per-test-mutable-fixtures, test-real-scenario-not-narrower-proxy]
reviewId: d2e85e4849
---

_0 error(s), 17 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d2e85e4849-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:258
- d2e85e4849-2 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:36
- d2e85e4849-3 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:80
- d2e85e4849-4 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:105
- d2e85e4849-5 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:34
- d2e85e4849-6 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:63
- d2e85e4849-7 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:89
- d2e85e4849-8 - ignored:intentional - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:327
- d2e85e4849-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:211
- d2e85e4849-10 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/harness/Harness.ts:1815
- d2e85e4849-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66
- d2e85e4849-12 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66
- d2e85e4849-13 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.ts:110
- d2e85e4849-14 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/ThreadToolkit.ts:79
- d2e85e4849-15 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:600
- d2e85e4849-16 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:687
- d2e85e4849-17 - resolved - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/ThreadCard/ThreadCard.stories.tsx:71

## Issues

# WARN d2e85e4849-1 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:258`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 258-273 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-2 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:36`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 36-48 (`type Step =`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-3 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:80`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.85. The likeliest place is lines 80-91 (`const script = (request: ScriptedLanguageModel.ScriptedRequest) => {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-4 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:105`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 105-115 (`const layer = () =>`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-5 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:34`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.81. The likeliest place is lines 34-42 (`const Gate = Operation.make({`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-6 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:63`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 63-72 (`const script = (request: ScriptedLanguageModel.ScriptedRequest) => {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-7 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:89`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 89-103 (`const openTabWith = (options: AgentService.Options) =>`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-8 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:327`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 327-338 (`yield* Effect.sleep(1_500);`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-9 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:211`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 211-232 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-10 flat-layer-composition `packages/core/compute/assistant/src/harness/Harness.ts:1815`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 1815-1838 (`}).pipe(Effect.provideService(StorageService.StorageService, this.#storageSer...`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.93. The likeliest place is lines 66-77 (`const ran: [string, string | undefined, number][] = [];`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-12 no-sleep-in-test `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 66-77 (`const ran: [string, string | undefined, number][] = [];`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-13 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.ts:110`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 110-121 (`export const runLanes = <R>(`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-14 flat-layer-composition `packages/core/compute/assistant/src/session/ThreadToolkit.ts:79`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 79-93 (`DelegateToolkit.toLayer({`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-15 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:600`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 600-616 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-16 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:687`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.80. The likeliest place is lines 687-701 (`by: agent:claude-code`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN d2e85e4849-17 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/ThreadCard/ThreadCard.stories.tsx:71`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.84. The likeliest place is lines 71-81 (`export const WaitingNarrow: Story = {`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

- d2e85e4849-2, -5: every test sets the module-level gate, plans and maps before it uses them, and a file's tests run one at a time.
- d2e85e4849-8: the test asserts that nothing happens, which no event marks; without the lock the turns end within that time.

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 17 violations written to fragments, 466 uncertain, 298 clean, 0 unanswered
- left for an agentic reviewer: 110 batch(es)

```text
requests: 520 (293 verdicts re-asked with context the model requested)
estimated input tokens: 7050324
billed input tokens: 6748266 (cost $0.2834)
measured chars per token: 3.13
```
