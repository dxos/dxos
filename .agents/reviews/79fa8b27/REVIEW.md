---
branch: HEAD
commit: 79fa8b27f96dc7d8631f5a1e41f2f5711ba0d399
base: 69f2b659d73cda9893d823477d98cbfc88e178f5
mode: fast
createdAt: 2026-12-28T07:00:34.434Z
isFinalized: true
groups: 86
rules: [effect-fn-not-hand-wrapped-gen, named-durations-and-budgets]
reviewId: 79fa8b27
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 79fa8b27-1 - ignored:pre-existing - named-durations-and-budgets - packages/apps/composer-app/src/playwright/perf/scenario.ts:253
- 79fa8b27-2 - resolved - named-durations-and-budgets - packages/apps/composer-app/src/playwright/scenarios/perf-work-in-long-chat.spec.ts:196
- 79fa8b27-3 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:422

## Issues

# WARN 79fa8b27-1 named-durations-and-budgets `packages/apps/composer-app/src/playwright/perf/scenario.ts:253`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.94. The likeliest place is lines 253-264 (`spins++;`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 79fa8b27-2 named-durations-and-budgets `packages/apps/composer-app/src/playwright/scenarios/perf-work-in-long-chat.spec.ts:196`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.94. The likeliest place is lines 196-207 (`let longChat: string | undefined;`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 79fa8b27-3 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:422`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 422-433 (`}),`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `69f2b659d73cda9893d823477d98cbfc88e178f5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 185 uncertain, 185 clean, 0 unanswered
- left for an agentic reviewer: 68 batch(es)

```text
requests: 205 (97 verdicts re-asked with context the model requested)
estimated input tokens: 1692898
billed input tokens: 1634352 (cost $0.0686)
measured chars per token: 3.11
```
