---
branch: worktree-quick-report
commit: 9128aa7f8913fb519a828cc200d6ad803810d3fe
base: 7690d3c970f711df367e7c945cf2cbff59e13a0f
mode: fast
createdAt: 2026-12-24T19:14:08.513Z
isFinalized: true
groups: 100
rules: [effect-fn-not-hand-wrapped-gen, log-fire-and-forget-rejections, no-casts, no-sleep-in-test, no-try-catch-in-effect-code, one-test-suite-per-module, use-context-scoped-cancellation]
reviewId: 9128aa7f891
---

_1 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 9128aa7f891-1 - ignored:pre-existing - one-test-suite-per-module - packages/sdk/worker-framework/src/Client.hostile.test.ts:37
- 9128aa7f891-2 - ignored:pre-existing - no-sleep-in-test - packages/sdk/worker-framework/src/Client.hostile.test.ts:181
- 9128aa7f891-3 - ignored:pre-existing - log-fire-and-forget-rejections - packages/sdk/worker-framework/src/Client.test.ts:626
- 9128aa7f891-4 - ignored:pre-existing - no-sleep-in-test - packages/sdk/worker-framework/src/Client.test.ts:770
- 9128aa7f891-5 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/worker-framework/src/Client.test.ts:909
- 9128aa7f891-6 - ignored:pre-existing - use-context-scoped-cancellation - packages/sdk/worker-framework/src/Client.ts:804
- 9128aa7f891-7 - ignored:pre-existing - no-casts - packages/sdk/worker-framework/src/Client.ts:924
- 9128aa7f891-8 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/worker-framework/src/Client.ts:924

## Issues

# WARN 9128aa7f891-1 one-test-suite-per-module `packages/sdk/worker-framework/src/Client.hostile.test.ts:37`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.81. The likeliest place is lines 37-48 (`describe('Connection under hostile callers and browsers', () => {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9128aa7f891-2 no-sleep-in-test `packages/sdk/worker-framework/src/Client.hostile.test.ts:181`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.96. The likeliest place is lines 181-192 (`await sleep(1_000);`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9128aa7f891-3 log-fire-and-forget-rejections `packages/sdk/worker-framework/src/Client.test.ts:626`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.94. The likeliest place is lines 626-649 (`onTakeoverRequired: (takeover) => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9128aa7f891-4 no-sleep-in-test `packages/sdk/worker-framework/src/Client.test.ts:770`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 770-793 (`await sleep(200);`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9128aa7f891-5 effect-fn-not-hand-wrapped-gen `packages/sdk/worker-framework/src/Client.test.ts:909`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 909-929 (`Effect.gen(function* () {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9128aa7f891-6 use-context-scoped-cancellation `packages/sdk/worker-framework/src/Client.ts:804`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 804-827 (`resolve(LEADER_TIMEOUT);`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9128aa7f891-7 no-casts `packages/sdk/worker-framework/src/Client.ts:924`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 924-947 (`} catch (caught: any) {`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9128aa7f891-8 no-try-catch-in-effect-code `packages/sdk/worker-framework/src/Client.ts:924`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 924-947 (`} catch (caught: any) {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7690d3c970f711df367e7c945cf2cbff59e13a0f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 160 uncertain, 138 clean, 0 unanswered
- left for an agentic reviewer: 68 batch(es)

```text
requests: 234 (112 verdicts re-asked with context the model requested)
estimated input tokens: 2881147
billed input tokens: 2830306 (cost $0.1189)
measured chars per token: 3.05
```
