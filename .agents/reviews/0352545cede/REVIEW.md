---
branch: worktree-quick-report
commit: 0352545cedea533a7f6afc028575aa4cce1fb3a4
base: 7690d3c970f711df367e7c945cf2cbff59e13a0f
mode: fast
createdAt: 2026-12-24T18:44:45.965Z
isFinalized: true
groups: 89
rules: [effect-fn-not-hand-wrapped-gen, log-fire-and-forget-rejections, no-casts, no-sleep-in-test, no-try-catch-in-effect-code, one-test-suite-per-module, use-context-scoped-cancellation]
reviewId: 0352545cede
---

_1 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 0352545cede-1 - ignored:pre-existing - one-test-suite-per-module - packages/sdk/worker-framework/src/Client.hostile.test.ts:37
- 0352545cede-2 - ignored:pre-existing - no-sleep-in-test - packages/sdk/worker-framework/src/Client.hostile.test.ts:181
- 0352545cede-3 - ignored:pre-existing - log-fire-and-forget-rejections - packages/sdk/worker-framework/src/Client.test.ts:98
- 0352545cede-4 - ignored:pre-existing - no-sleep-in-test - packages/sdk/worker-framework/src/Client.test.ts:770
- 0352545cede-5 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/worker-framework/src/Client.test.ts:909
- 0352545cede-6 - ignored:pre-existing - use-context-scoped-cancellation - packages/sdk/worker-framework/src/Client.ts:804
- 0352545cede-7 - ignored:pre-existing - no-casts - packages/sdk/worker-framework/src/Client.ts:852
- 0352545cede-8 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/worker-framework/src/Client.ts:852

## Issues

# WARN 0352545cede-1 one-test-suite-per-module `packages/sdk/worker-framework/src/Client.hostile.test.ts:37`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.80. The likeliest place is lines 37-48 (`describe('Connection under hostile callers and browsers', () => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0352545cede-2 no-sleep-in-test `packages/sdk/worker-framework/src/Client.hostile.test.ts:181`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.96. The likeliest place is lines 181-192 (`await sleep(1_000);`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0352545cede-3 log-fire-and-forget-rejections `packages/sdk/worker-framework/src/Client.test.ts:98`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.94. The likeliest place is lines 98-121 (`leaderTimeouts: { heartbeatInterval: 50, staleTimeout: 1_000, portTimeout: 3_...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0352545cede-4 no-sleep-in-test `packages/sdk/worker-framework/src/Client.test.ts:770`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 770-793 (`await sleep(200);`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0352545cede-5 effect-fn-not-hand-wrapped-gen `packages/sdk/worker-framework/src/Client.test.ts:909`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 909-929 (`Effect.gen(function* () {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0352545cede-6 use-context-scoped-cancellation `packages/sdk/worker-framework/src/Client.ts:804`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 804-827 (`}, this.#leaderPortTimeout);`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 0352545cede-7 no-casts `packages/sdk/worker-framework/src/Client.ts:852`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 852-875 (`} catch (err: any) {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 0352545cede-8 no-try-catch-in-effect-code `packages/sdk/worker-framework/src/Client.ts:852`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 852-875 (`} catch (err: any) {`, location confidence 0.68). Judged with added `package` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7690d3c970f711df367e7c945cf2cbff59e13a0f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 132 uncertain, 86 clean, 0 unanswered
- left for an agentic reviewer: 66 batch(es)

```text
requests: 182 (95 verdicts re-asked with context the model requested)
estimated input tokens: 2615714
billed input tokens: 2578613 (cost $0.1083)
measured chars per token: 3.04
```
