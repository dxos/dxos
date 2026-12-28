---
branch: HEAD
commit: bfb3fc322850d263f19c392e5389852de170bf36
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T01:54:36.459Z
isFinalized: true
groups: 176
rules: [attribute-every-decision, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, flat-layer-composition, named-durations-and-budgets, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, per-test-mutable-fixtures, test-real-scenario-not-narrower-proxy]
reviewId: bfb3fc32
---

_0 error(s), 19 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- bfb3fc32-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:258
- bfb3fc32-2 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:36
- bfb3fc32-3 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:95
- bfb3fc32-4 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:123
- bfb3fc32-5 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:34
- bfb3fc32-6 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:63
- bfb3fc32-7 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:89
- bfb3fc32-8 - ignored:intentional - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:332
- bfb3fc32-9 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/ChatLock.ts:162
- bfb3fc32-10 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:211
- bfb3fc32-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66
- bfb3fc32-12 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66
- bfb3fc32-13 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.ts:110
- bfb3fc32-14 - ignored:intentional - no-sleep-in-test - packages/core/compute/assistant/src/session/ThreadToolkit.test.ts:43
- bfb3fc32-15 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/ThreadToolkit.ts:79
- bfb3fc32-16 - ignored:pre-existing - named-durations-and-budgets - packages/core/compute/assistant/src/session/TrajectoryStore.ts:480
- bfb3fc32-17 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:600
- bfb3fc32-18 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:675
- bfb3fc32-19 - ignored:intentional - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/ThreadCard/ThreadCard.stories.tsx:72

## Issues

# WARN bfb3fc32-1 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:258`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 258-273 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-2 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:36`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 36-56 (`type Step =`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-3 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:95`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 95-106 (`const script = (request: ScriptedLanguageModel.ScriptedRequest) => {`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-4 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/deadlocks-scripted.test.ts:123`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 123-133 (`const layer = () =>`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-5 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:34`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.80. The likeliest place is lines 34-42 (`const Gate = Operation.make({`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-6 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:63`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 63-72 (`const script = (request: ScriptedLanguageModel.ScriptedRequest) => {`, location confidence 0.62). Judged with added `imports, test` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-7 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:89`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 89-103 (`const openTabWith = (options: AgentService.Options) =>`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-8 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/two-tabs.test.ts:332`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 332-343 (`yield* beginMainAndForkTurns(session.feed);`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-9 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/ChatLock.ts:162`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 162-173 (`export const announcements: Effect.Effect<Announcements, never, Scope.Scope> ...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-10 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:211`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 211-232 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.92. The likeliest place is lines 66-77 (`const ran: [string, string | undefined, number][] = [];`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-12 no-sleep-in-test `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:66`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 66-77 (`const ran: [string, string | undefined, number][] = [];`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-13 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.ts:110`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 110-121 (`export const runLanes = <R>(`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-14 no-sleep-in-test `packages/core/compute/assistant/src/session/ThreadToolkit.test.ts:43`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 43-54 (`(thread) =>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-15 flat-layer-composition `packages/core/compute/assistant/src/session/ThreadToolkit.ts:79`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 79-93 (`DelegateToolkit.toLayer({`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-16 named-durations-and-budgets `packages/core/compute/assistant/src/session/TrajectoryStore.ts:480`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.82. The likeliest place is lines 480-503 (`export const waitForThread = Effect.fnUntraced(function* (`, location confidence 0.45). Judged with added `siblings` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-17 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:600`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 600-616 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-18 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:675`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.81. The likeliest place is lines 675-686 (`and `threadMerge { mode: raw }` joins it to main. Fills in [D-1] and [D-2].`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN bfb3fc32-19 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/ThreadCard/ThreadCard.stories.tsx:72`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 72-83 (`export const WaitingNarrow: Story = {`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

- bfb3fc32-2, -5: every test sets the module-level gate, plans and maps before it uses them, and a file's tests run one at a time.
- bfb3fc32-8, -14: the tests assert that nothing happens, which no event marks.
- bfb3fc32-9: `announcements` is an effect, not a function that returns one.
- bfb3fc32-19: the width is the case the story shows, a narrow plank, and no spacing of the design.

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 19 violations written to fragments, 542 uncertain, 363 clean, 0 unanswered
- left for an agentic reviewer: 122 batch(es)

```text
requests: 594 (336 verdicts re-asked with context the model requested)
estimated input tokens: 7525674
billed input tokens: 7192337 (cost $0.3021)
measured chars per token: 3.14
```
