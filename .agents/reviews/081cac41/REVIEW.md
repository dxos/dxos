---
branch: HEAD
commit: 081cac41a8e7310d3d4843679d7d3ace5dc9759d
base: b04e6e889c9b33428a94cc6c1fbb98e4b4c6b9bb
mode: fast
createdAt: 2026-12-29T17:04:36.180Z
isFinalized: true
groups: 77
rules: [flat-layer-composition, no-try-catch-in-effect-code]
reviewId: 081cac41
---

_0 error(s), 2 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 081cac41-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:39
- 081cac41-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:194

## Issues

# WARN 081cac41-1 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:39`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 39-50 (`const makeHarness = Effect.fnUntraced(function* (delegationStrategy?: Delegat...`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 081cac41-2 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:194`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 194-219 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `b04e6e889c9b33428a94cc6c1fbb98e4b4c6b9bb`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 2 violations written to fragments, 73 uncertain, 33 clean, 0 unanswered
- left for an agentic reviewer: 66 batch(es)

```text
requests: 98 (37 verdicts re-asked with context the model requested)
estimated input tokens: 1761261
billed input tokens: 1662113 (cost $0.0698)
measured chars per token: 3.18
```
