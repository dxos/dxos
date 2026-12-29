---
branch: HEAD
commit: f691dda6c2d1df146b06d43e6e9bdd430d167b70
base: 69f2b659d73cda9893d823477d98cbfc88e178f5
mode: fast
createdAt: 2026-12-28T08:11:54.907Z
isFinalized: true
groups: 90
rules: [effect-fn-not-hand-wrapped-gen, log-fire-and-forget-rejections, named-durations-and-budgets]
reviewId: f691dda6
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- f691dda6-1 - ignored:pre-existing - named-durations-and-budgets - packages/apps/composer-app/src/playwright/perf/scenario.ts:133
- f691dda6-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:422
- f691dda6-3 - ignored:pre-existing - log-fire-and-forget-rejections - packages/e2e/perf-harness/src/cdp.ts:317

## Issues

# WARN f691dda6-1 named-durations-and-budgets `packages/apps/composer-app/src/playwright/perf/scenario.ts:133`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.93. The likeliest place is lines 133-144 (`const runScenario = async (scenario: Scenario, mode: Mode, iteration: number)...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN f691dda6-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:422`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 422-433 (`}),`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN f691dda6-3 log-fire-and-forget-rejections `packages/e2e/perf-harness/src/cdp.ts:317`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.87. The likeliest place is lines 317-322 (`export const closeBrowserSocket = async (port: number): Promise<void> => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `69f2b659d73cda9893d823477d98cbfc88e178f5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 265 uncertain, 288 clean, 0 unanswered
- left for an agentic reviewer: 75 batch(es)

```text
requests: 299 (135 verdicts re-asked with context the model requested)
estimated input tokens: 2409755
billed input tokens: 2321553 (cost $0.0975)
measured chars per token: 3.11
```
