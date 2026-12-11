---
branch: dm/sweet-edison-aznjgq
commit: 9de371df6d58888b5ced344976691f7f73be089b
base: 5d75f5accea0816a852f841086c4e6703e4f78cf
mode: fast
createdAt: 2026-12-11T11:28:37.940Z
isFinalized: true
groups: 86
rules: [flat-layer-composition, import-as-namespace-is-all-or-nothing, no-casts, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code]
reviewId: 9de371df
---

_1 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 9de371df-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/script-operations.test.ts:104
- 9de371df-2 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/Operation.ts:1
- 9de371df-3 - ignored:pre-existing - no-casts - packages/core/compute/compute/src/Operation.ts:850
- 9de371df-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute/src/Operation.ts:988
- 9de371df-5 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/compute/src/Operation.ts:1376

## Issues

# WARN 9de371df-1 flat-layer-composition `packages/core/compute/compute-runtime/src/script-operations.test.ts:104`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 104-115 (`const testLayer = (`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9de371df-2 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/Operation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-24 (`import * as Cause from 'effect/Cause';`, location confidence 0.63). Judged with added `public-api` context after a first pass of 0.55. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9de371df-3 no-casts `packages/core/compute/compute/src/Operation.ts:850`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 850-873 (`export const makeScript = <const P extends Types.NoExcessProperties<ScriptPro...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9de371df-4 no-try-catch-in-effect-code `packages/core/compute/compute/src/Operation.ts:988`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 988-1003 (`export const serializable = (operations: readonly Definition.Any[]): Persiste...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9de371df-5 no-mixed-promise-effect-lifecycle `packages/core/compute/compute/src/Operation.ts:1376`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.92. The likeliest place is lines 1376-1399 (`export interface OperationService {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5d75f5accea0816a852f841086c4e6703e4f78cf`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 77 uncertain, 35 clean, 0 unanswered
- left for an agentic reviewer: 67 batch(es)

```text
requests: 95 (41 verdicts re-asked with context the model requested)
estimated input tokens: 1414998
billed input tokens: 1404671 (cost $0.0590)
measured chars per token: 3.02
```
