---
branch: claude/feed-cursor-reset-echo
commit: e820bb22d37672b2c2c549548e53fb0d7c51131a
base: dd603d78f73ae40028ab979439e90078cc2625ae
mode: fast
createdAt: 2026-12-08T18:14:06.312Z
isFinalized: true
groups: 85
rules: [effect-fn-not-hand-wrapped-gen, flat-layer-composition, log-fire-and-forget-rejections, no-casts]
reviewId: e820bb22d3
---

_1 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- e820bb22d3-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:83
- e820bb22d3-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:117
- e820bb22d3-3 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.ts:33
- e820bb22d3-4 - ignored:pre-existing - log-fire-and-forget-rejections - packages/core/compute/compute-runtime/src/TriggerManager.ts:81
- e820bb22d3-5 - ignored:pre-existing - no-casts - packages/core/mesh/edge-client/src/edge-http-client.ts:1098
- e820bb22d3-6 - ignored:pre-existing - flat-layer-composition - packages/core/mesh/edge-client/src/edge-http-client.ts:1098

## Issues

# WARN e820bb22d3-1 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:83`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 83-94 (`const recordingRemoteManager = () => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN e820bb22d3-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:117`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 117-127 (`const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effe...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN e820bb22d3-3 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.ts:33`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 33-44 (`export const layer: Layer.Layer<`, location confidence 0.42). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN e820bb22d3-4 log-fire-and-forget-rejections `packages/core/compute/compute-runtime/src/TriggerManager.ts:81`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 81-92 (`};`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e820bb22d3-5 no-casts `packages/core/mesh/edge-client/src/edge-http-client.ts:1098`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 1098-1121 (`public async _fetch<T>(url: URL, _args: { method: string }): Promise<T> {`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN e820bb22d3-6 flat-layer-composition `packages/core/mesh/edge-client/src/edge-http-client.ts:1098`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 1098-1121 (`public async _fetch<T>(url: URL, _args: { method: string }): Promise<T> {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `dd603d78f73ae40028ab979439e90078cc2625ae`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 179 uncertain, 114 clean, 0 unanswered
- left for an agentic reviewer: 70 batch(es)

```text
requests: 167 (114 verdicts re-asked with context the model requested)
estimated input tokens: 1701853
billed input tokens: 1695742 (cost $0.0712)
measured chars per token: 3.01
```
