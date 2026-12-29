---
branch: HEAD
commit: a9adeb702b73af3ceef77f2b9b267d3198b94c79
base: c0626bdc67b69332d5465c6c6c89dc93853f75f7
mode: fast
createdAt: 2026-12-29T17:27:31.840Z
isFinalized: true
groups: 165
rules: [effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, flat-layer-composition, named-durations-and-budgets, no-casts, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, one-changeset-per-pr, test-real-scenario-not-narrower-proxy]
reviewId: a9adeb70
---

_1 error(s), 12 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a9adeb70-1 - ignored:intentional - one-changeset-per-pr - .changeset/dx-session-prompt.md:1
- a9adeb70-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/apps/composer-app/src/util/offer-client-services.ts:64
- a9adeb70-3 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:39
- a9adeb70-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:194
- a9adeb70-5 - ignored:pre-existing - named-durations-and-budgets - packages/core/compute/assistant/src/session/TrajectoryStore.ts:522
- a9adeb70-6 - ignored:false-positive - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:569
- a9adeb70-7 - ignored:pre-existing - flat-layer-composition - packages/devtools/cli/src/bin.ts:244
- a9adeb70-8 - ignored:pre-existing - no-casts - packages/devtools/cli/src/bin.ts:256
- a9adeb70-9 - ignored:pre-existing - effect-requirement-type-not-erased - packages/devtools/cli/src/bin.ts:256
- a9adeb70-10 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:52
- a9adeb70-11 - ignored:pre-existing - no-sleep-in-test - packages/sdk/host-bridge/src/bridge.test.ts:240
- a9adeb70-12 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/sdk/host-bridge/src/bridge.test.ts:263
- a9adeb70-13 - ignored:pre-existing - error-messages-carry-context - packages/sdk/host-bridge/src/bridge.test.ts:287

## Issues

# WARN a9adeb70-1 one-changeset-per-pr `.changeset/dx-session-prompt.md:1`

System One judges this a likely violation of `one-changeset-per-pr` (A PR carries at most one changeset, and none for a chore), p=0.93. This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-2 no-try-catch-in-effect-code `packages/apps/composer-app/src/util/offer-client-services.ts:64`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 64-67 (`log.warn('client services not offered to dx', { error });`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-3 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:39`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 39-50 (`const makeHarness = Effect.fnUntraced(function* (delegationStrategy?: Delegat...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-4 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:194`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 194-219 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-5 named-durations-and-budgets `packages/core/compute/assistant/src/session/TrajectoryStore.ts:522`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.80. The likeliest place is lines 522-545 (`export const waitForThread = Effect.fnUntraced(function* (`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-6 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:569`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 569-586 (`const entryMessages = new WeakMap<Reducer.PromptEntry, Message.Message>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-7 flat-layer-composition `packages/devtools/cli/src/bin.ts:244`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 244-255 (`JsonOutput,`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a9adeb70-8 no-casts `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-9 effect-requirement-type-not-erased `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.86. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-10 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:52`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 52-58 (`const makeChat = Effect.gen(function* () {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-11 no-sleep-in-test `packages/sdk/host-bridge/src/bridge.test.ts:240`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 240-251 (`socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nU...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-12 test-real-scenario-not-narrower-proxy `packages/sdk/host-bridge/src/bridge.test.ts:263`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 263-274 (`const startShell = async () => {`, location confidence 0.59). Judged with added `imports, test` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN a9adeb70-13 error-messages-carry-context `packages/sdk/host-bridge/src/bridge.test.ts:287`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.82. The likeliest place is lines 287-298 (`const invoke = async (command: string, args?: any, options?: { headers: Recor...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `c0626bdc67b69332d5465c6c6c89dc93853f75f7`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 13 violations written to fragments, 259 uncertain, 785 clean, 0 unanswered
- left for an agentic reviewer: 95 batch(es)

```text
requests: 490 (153 verdicts re-asked with context the model requested)
estimated input tokens: 4629804
billed input tokens: 4346311 (cost $0.1825)
measured chars per token: 3.20
```
