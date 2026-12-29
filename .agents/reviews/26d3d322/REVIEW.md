---
branch: HEAD
commit: 26d3d322cb79a60b30b7a58b51c2e6ada59bcd26
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T03:53:31.677Z
isFinalized: true
groups: 101
rules: [call-effect-api-not-promise-bridge, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, flat-layer-composition, no-casts, per-test-mutable-fixtures]
reviewId: 26d3d322
---

_2 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 26d3d322-1 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:128
- 26d3d322-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431
- 26d3d322-3 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:546
- 26d3d322-4 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666
- 26d3d322-5 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:2198
- 26d3d322-6 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.ts:191
- 26d3d322-7 - ignored:pre-existing - effect-requirement-type-not-erased - packages/core/compute/compute-runtime/src/ProcessManager.ts:916

## Issues

# WARN 26d3d322-1 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:128`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.85. The likeliest place is lines 128-144 (`const SlowChildGate = {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 26d3d322-2 flat-layer-composition `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 431-453 (`const TestLayer = ProcessOperationInvoker.layer.pipe(Layer.provideMerge(Unifi...`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 26d3d322-3 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:546`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 546-569 (`'stamps the process space on every span a handler opens',`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 26d3d322-4 call-effect-api-not-promise-bridge `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.80. The likeliest place is lines 666-689 (`Effect.fn(`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 26d3d322-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:2198`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 2198-2221 (`onInput: () =>`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 26d3d322-6 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.ts:191`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 191-208 (`const FINISHED_PROCESS_RETENTION = 200;`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 26d3d322-7 effect-requirement-type-not-erased `packages/core/compute/compute-runtime/src/ProcessManager.ts:916`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.80. The likeliest place is lines 916-939 (`let serviceCtx: Context.Context<never> = Context.empty() as Context.Context<n...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 112 uncertain, 22 clean, 0 unanswered
- left for an agentic reviewer: 87 batch(es)

```text
requests: 173 (72 verdicts re-asked with context the model requested)
estimated input tokens: 3771967
billed input tokens: 3667419 (cost $0.1540)
measured chars per token: 3.09
```
