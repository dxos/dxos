---
branch: HEAD
commit: 2ae6a4b6bb417be6b386fde969dbb659df32fd5b
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T03:39:58.983Z
isFinalized: true
groups: 101
rules: [call-effect-api-not-promise-bridge, declare-optional-services-with-noop-layers, flat-layer-composition, no-casts, per-test-mutable-fixtures]
reviewId: 2ae6a4b6
---

_2 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 2ae6a4b6-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:318
- 2ae6a4b6-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431
- 2ae6a4b6-3 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:546
- 2ae6a4b6-4 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666
- 2ae6a4b6-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:1395
- 2ae6a4b6-6 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.ts:1046

## Issues

# WARN 2ae6a4b6-1 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:318`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.80. The likeliest place is lines 318-345 (`Effect.gen(function* () {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ae6a4b6-2 flat-layer-composition `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 431-453 (`const TestLayer = ProcessOperationInvoker.layer.pipe(Layer.provideMerge(Unifi...`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2ae6a4b6-3 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:546`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 546-569 (`'stamps the process space on every span a handler opens',`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ae6a4b6-4 call-effect-api-not-promise-bridge `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.85. The likeliest place is lines 666-689 (`Effect.fn(`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ae6a4b6-5 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:1395`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 1395-1418 (`capturedTraceMessages.length = 0;`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2ae6a4b6-6 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.ts:1046`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 1046-1069 (`return handle as unknown as Process.Process<I, O, _Rpcs>;`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 108 uncertain, 27 clean, 0 unanswered
- left for an agentic reviewer: 85 batch(es)

```text
requests: 154 (64 verdicts re-asked with context the model requested)
estimated input tokens: 3273896
billed input tokens: 3215735 (cost $0.1351)
measured chars per token: 3.05
```
