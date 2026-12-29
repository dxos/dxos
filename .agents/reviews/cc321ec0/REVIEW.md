---
branch: HEAD
commit: cc321ec0aeb58f7c2ecdc0590b7a9b100602a972
base: c0626bdc67b69332d5465c6c6c89dc93853f75f7
mode: fast
createdAt: 2026-12-29T15:48:36.767Z
isFinalized: true
groups: 158
rules: [effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, flat-layer-composition, no-casts, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, test-real-scenario-not-narrower-proxy]
reviewId: cc321ec0
---

_1 error(s), 10 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- cc321ec0-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/apps/composer-app/src/util/offer-client-services.ts:64
- cc321ec0-2 - ignored:false-positive - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:564
- cc321ec0-3 - ignored:pre-existing - flat-layer-composition - packages/devtools/cli/src/bin.ts:244
- cc321ec0-4 - ignored:pre-existing - no-casts - packages/devtools/cli/src/bin.ts:256
- cc321ec0-5 - ignored:pre-existing - effect-requirement-type-not-erased - packages/devtools/cli/src/bin.ts:256
- cc321ec0-6 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:39
- cc321ec0-7 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:52
- cc321ec0-8 - ignored:pre-existing - no-sleep-in-test - packages/sdk/host-bridge/src/bridge.test.ts:240
- cc321ec0-9 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/sdk/host-bridge/src/bridge.test.ts:263
- cc321ec0-10 - ignored:pre-existing - error-messages-carry-context - packages/sdk/host-bridge/src/bridge.test.ts:299
- cc321ec0-11 - ignored:false-positive - error-messages-carry-context - packages/sdk/host-bridge/src/operation-rpc.ts:52

## Issues

# WARN cc321ec0-1 no-try-catch-in-effect-code `packages/apps/composer-app/src/util/offer-client-services.ts:64`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 64-67 (`log.warn('client services not offered to dx', { error });`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-2 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:564`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 564-580 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-3 flat-layer-composition `packages/devtools/cli/src/bin.ts:244`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 244-255 (`JsonOutput,`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# ERROR cc321ec0-4 no-casts `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-5 effect-requirement-type-not-erased `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.83. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-6 flat-layer-composition `packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:39`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 39-51 (`const layerFor = (aiService: ReturnType<typeof ScriptedLanguageModel.scripted...`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-7 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:52`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 52-58 (`const makeChat = Effect.gen(function* () {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-8 no-sleep-in-test `packages/sdk/host-bridge/src/bridge.test.ts:240`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 240-251 (`socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nU...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-9 test-real-scenario-not-narrower-proxy `packages/sdk/host-bridge/src/bridge.test.ts:263`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 263-274 (`const startShell = async () => {`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-10 error-messages-carry-context `packages/sdk/host-bridge/src/bridge.test.ts:299`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 299-311 (`case 'dx_host_send':`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN cc321ec0-11 error-messages-carry-context `packages/sdk/host-bridge/src/operation-rpc.ts:52`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 52-65 (`export const makeHostOperationHandlers = (invokeOperation: InvokeOperation | ...`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `c0626bdc67b69332d5465c6c6c89dc93853f75f7`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 11 violations written to fragments, 404 uncertain, 446 clean, 0 unanswered
- left for an agentic reviewer: 98 batch(es)

```text
requests: 470 (233 verdicts re-asked with context the model requested)
estimated input tokens: 3473550
billed input tokens: 3298799 (cost $0.1385)
measured chars per token: 3.16
```
