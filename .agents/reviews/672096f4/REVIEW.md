---
branch: dm/jolly-tesla-n3hx78
commit: 672096f48d6b622b8705abdadbb2db5cddaff4c9
base: e8c6b1a8d28b7a6b03858970fc6663bde920c48d
mode: fast
createdAt: 2026-12-27T22:18:43.581Z
isFinalized: true
groups: 92
rules: [atom-family-keys, atom-lifetime-bound-to-owner, no-module-level-object-caches, no-styling-wrapper-divs, stable-component-for-optional-content]
reviewId: 672096f4
---

_0 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 672096f4-1 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.stories.tsx:22
- 672096f4-2 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:105
- 672096f4-3 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-qa/src/components/queries.ts:80
- 672096f4-4 - ignored:pre-existing - atom-family-keys - packages/plugins/plugin-qa/src/components/queries.ts:80
- 672096f4-5 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-qa/src/components/queries.ts:80

## Issues

# WARN 672096f4-1 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.stories.tsx:22`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 22-33 (`const Navigable = ({ start = 'overview' }: { start?: Design }) => {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 672096f4-2 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:105`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 105-118 (`matrix.runs.length === 0 && (design === 'overview' || !isMain) ? (`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 672096f4-3 atom-lifetime-bound-to-owner `packages/plugins/plugin-qa/src/components/queries.ts:80`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.97. The likeliest place is lines 80-85 (`const byClient = new WeakMap<QaService.Reader, Queries>();`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 672096f4-4 atom-family-keys `packages/plugins/plugin-qa/src/components/queries.ts:80`

System One judges this a likely violation of `atom-family-keys` (Key atom families by one structural tuple and by identity, never a family of families), p=0.86. The likeliest place is lines 80-85 (`const byClient = new WeakMap<QaService.Reader, Queries>();`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 672096f4-5 no-module-level-object-caches `packages/plugins/plugin-qa/src/components/queries.ts:80`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 80-85 (`const byClient = new WeakMap<QaService.Reader, Queries>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `e8c6b1a8d28b7a6b03858970fc6663bde920c48d`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 89 uncertain, 56 clean, 0 unanswered
- left for an agentic reviewer: 66 batch(es)

```text
requests: 91 (56 verdicts re-asked with context the model requested)
estimated input tokens: 590716
billed input tokens: 586517 (cost $0.0246)
measured chars per token: 3.02
```
