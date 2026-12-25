---
branch: dm/wonderful-ptolemy-w2ridq
commit: a6c1b4300a94aa192e000913edf0c25308e4b9ab
base: 7690d3c970f711df367e7c945cf2cbff59e13a0f
mode: fast
createdAt: 2026-12-25T10:25:29.113Z
isFinalized: true
groups: 75
rules: [flat-layer-composition, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code]
reviewId: a6c1b430
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a6c1b430-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:105
- a6c1b430-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:153
- a6c1b430-3 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:225

## Issues

# WARN a6c1b430-1 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:105`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 105-116 (`const recordTrace = (message: Trace.Message): void => {`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN a6c1b430-2 flat-layer-composition `packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:153`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 153-164 (`Effect.map((context) => Context.get(context, SqlService.SqlService)),`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN a6c1b430-3 no-mixed-promise-effect-lifecycle `packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:225`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 225-236 (`}),`, location confidence 0.24). Judged with added `importers, imports` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7690d3c970f711df367e7c945cf2cbff59e13a0f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 46 uncertain, 18 clean, 0 unanswered
- left for an agentic reviewer: 57 batch(es)

```text
requests: 44 (19 verdicts re-asked with context the model requested)
estimated input tokens: 539174
billed input tokens: 522347 (cost $0.0219)
measured chars per token: 3.10
```
