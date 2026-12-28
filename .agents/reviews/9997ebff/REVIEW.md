---
branch: HEAD
commit: 9997ebff69c0f1ecf5ed7b9f3344905e3be6db8f
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T02:03:12.669Z
isFinalized: true
groups: 76
rules: [effect-fn-not-hand-wrapped-gen, no-casts, no-try-catch-in-effect-code]
reviewId: 9997ebff
---

_1 error(s), 2 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 9997ebff-1 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/config/src/config-service.test.ts:114
- 9997ebff-2 - ignored:pre-existing - no-casts - packages/sdk/config/src/plugin/definitions.ts:49
- 9997ebff-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/config/src/plugin/definitions.ts:49

## Issues

# WARN 9997ebff-1 effect-fn-not-hand-wrapped-gen `packages/sdk/config/src/config-service.test.ts:114`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 114-124 (`const load = (contents: string) =>`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9997ebff-2 no-casts `packages/sdk/config/src/plugin/definitions.ts:49`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 49-60 (`try {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9997ebff-3 no-try-catch-in-effect-code `packages/sdk/config/src/plugin/definitions.ts:49`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 49-60 (`try {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 107 uncertain, 168 clean, 0 unanswered
- left for an agentic reviewer: 54 batch(es)

```text
requests: 149 (65 verdicts re-asked with context the model requested)
estimated input tokens: 776833
billed input tokens: 721840 (cost $0.0303)
measured chars per token: 3.23
```
