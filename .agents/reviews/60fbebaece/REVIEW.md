---
branch: HEAD
commit: 60fbebaecee24a82b9799b2d6c9142fd3d0a43c4
base: pub-2
mode: fast
createdAt: 2026-12-28T00:14:40.421Z
isFinalized: true
groups: 158
rules: [effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, flat-layer-composition, no-casts, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, test-real-scenario-not-narrower-proxy]
reviewId: 60fbebaece
---

_1 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 60fbebaece-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/apps/composer-app/src/util/offer-client-services.ts:64
- 60fbebaece-2 - ignored:false-positive - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:536
- 60fbebaece-3 - ignored:pre-existing - flat-layer-composition - packages/devtools/cli/src/bin.ts:244
- 60fbebaece-4 - ignored:pre-existing - no-casts - packages/devtools/cli/src/bin.ts:256
- 60fbebaece-5 - ignored:pre-existing - effect-requirement-type-not-erased - packages/devtools/cli/src/bin.ts:256
- 60fbebaece-6 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:44
- 60fbebaece-7 - ignored:pre-existing - no-sleep-in-test - packages/sdk/host-bridge/src/bridge.test.ts:240
- 60fbebaece-8 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/sdk/host-bridge/src/bridge.test.ts:263
- 60fbebaece-9 - ignored:pre-existing - error-messages-carry-context - packages/sdk/host-bridge/src/bridge.test.ts:287
- 60fbebaece-10 - ignored:false-positive - error-messages-carry-context - packages/sdk/host-bridge/src/operation-rpc.ts:52

## Issues

# WARN 60fbebaece-1 no-try-catch-in-effect-code `packages/apps/composer-app/src/util/offer-client-services.ts:64`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 64-67 (`log.warn('client services not offered to dx', { error });`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-2 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:536`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 536-552 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-3 flat-layer-composition `packages/devtools/cli/src/bin.ts:244`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 244-255 (`JsonOutput,`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60fbebaece-4 no-casts `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-5 effect-requirement-type-not-erased `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.85. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-6 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:44`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 44-50 (`const makeChat = Effect.gen(function* () {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-7 no-sleep-in-test `packages/sdk/host-bridge/src/bridge.test.ts:240`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 240-251 (`socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nU...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-8 test-real-scenario-not-narrower-proxy `packages/sdk/host-bridge/src/bridge.test.ts:263`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 263-274 (`const startShell = async () => {`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-9 error-messages-carry-context `packages/sdk/host-bridge/src/bridge.test.ts:287`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 287-298 (`const invoke = async (command: string, args?: any, options?: { headers: Recor...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60fbebaece-10 error-messages-carry-context `packages/sdk/host-bridge/src/operation-rpc.ts:52`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 52-65 (`export const makeHostOperationHandlers = (invokeOperation: InvokeOperation | ...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `pub-2`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 399 uncertain, 452 clean, 0 unanswered
- left for an agentic reviewer: 99 batch(es)

```text
requests: 478 (242 verdicts re-asked with context the model requested)
estimated input tokens: 3388077
billed input tokens: 3220145 (cost $0.1352)
measured chars per token: 3.16
```
