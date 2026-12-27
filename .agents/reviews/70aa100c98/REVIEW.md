---
branch: HEAD
commit: 70aa100c98aeb2a69c4e1aa52d459ebf8554cf35
base: d4c68e0927853f06cbd278c4cd5fb8f5d8e81bc6
mode: fast
createdAt: 2026-12-27T23:17:22.000Z
isFinalized: true
groups: 92
rules: [no-casts, no-try-catch-in-effect-code, per-test-mutable-fixtures]
reviewId: 70aa100c98
---

_1 error(s), 2 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 70aa100c98-1 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiParser.test.ts:713
- 70aa100c98-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/ai/src/AiParser.test.ts:761
- 70aa100c98-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/AiParser.ts:639

## Issues

# ERROR 70aa100c98-1 no-casts `packages/core/compute/ai/src/AiParser.test.ts:713`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 713-736 (`const result = yield* makeInputStream([`, location confidence 0.32). Judged with added `test` context after a first pass of 0.69. This is a single-shot classifier: confirm against the rule before acting.

# WARN 70aa100c98-2 per-test-mutable-fixtures `packages/core/compute/ai/src/AiParser.test.ts:761`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 761-777 (`const makeInputStream = (`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 70aa100c98-3 no-try-catch-in-effect-code `packages/core/compute/ai/src/AiParser.ts:639`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 639-650 (`let data: Record<string, unknown> | undefined;`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `d4c68e0927853f06cbd278c4cd5fb8f5d8e81bc6`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 94 uncertain, 66 clean, 0 unanswered
- left for an agentic reviewer: 71 batch(es)

```text
requests: 83 (51 verdicts re-asked with context the model requested)
estimated input tokens: 1133220
billed input tokens: 1091380 (cost $0.0458)
measured chars per token: 3.12
```
