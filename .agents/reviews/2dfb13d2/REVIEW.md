---
branch: HEAD
commit: 2dfb13d25bd169ce2b4122c45453c87247940dc3
base: 2d3ebe961cdc1ea36af183634215fc705ca54189
mode: fast
createdAt: 2026-12-29T18:37:10.059Z
isFinalized: true
groups: 81
rules: [flat-layer-composition, no-try-catch-in-effect-code, reuse-shared-test-layer]
reviewId: 2dfb13d2
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 2dfb13d2-1 - ignored:pre-existing - reuse-shared-test-layer - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:27
- 2dfb13d2-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:116
- 2dfb13d2-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:194

## Issues

# WARN 2dfb13d2-1 reuse-shared-test-layer `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:27`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.82. The likeliest place is lines 27-32 (`const host: Harness.Host = {`, location confidence 0.40). Judged with added `siblings, similar` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2dfb13d2-2 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:116`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 116-127 (`const makeConversation = Effect.gen(function* () {`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2dfb13d2-3 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:194`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 194-219 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `2d3ebe961cdc1ea36af183634215fc705ca54189`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 84 uncertain, 27 clean, 0 unanswered
- left for an agentic reviewer: 68 batch(es)

```text
requests: 100 (48 verdicts re-asked with context the model requested)
estimated input tokens: 1986319
billed input tokens: 1873410 (cost $0.0787)
measured chars per token: 3.18
```
