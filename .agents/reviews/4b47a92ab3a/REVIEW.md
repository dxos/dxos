---
branch: worktree-github-pull-requests-page
commit: 4b47a92ab3a105ff83116e32b0d1b5f786909526
base: 908e4a3415338cb51c26190b7a3b5e30e0f41196
mode: fast
createdAt: 2026-12-26T21:10:07.397Z
isFinalized: true
groups: 184
rules: [declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, extract-non-rendering-logic-from-component, named-durations-and-budgets, no-unused-new-api, stable-component-for-optional-content]
reviewId: 4b47a92ab3a
---

_0 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 4b47a92ab3a-1 - ignored:false-positive - no-unused-new-api - packages/apps/github-redirect-crx/src/redirect.ts:23
- 4b47a92ab3a-2 - resolved - declare-optional-services-with-noop-layers - packages/plugins/plugin-github/src/capabilities/navigation-handler.ts:43
- 4b47a92ab3a-3 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/capabilities/navigation-handler.ts:55
- 4b47a92ab3a-4 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-github/src/components/PullRequestFiles/PullRequestFiles.tsx:67
- 4b47a92ab3a-5 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:168
- 4b47a92ab3a-6 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:576
- 4b47a92ab3a-7 - ignored:pre-existing - named-durations-and-budgets - packages/plugins/plugin-github/src/stories/PullRequestOverview.stories.tsx:81

## Issues

# WARN 4b47a92ab3a-1 no-unused-new-api `packages/apps/github-redirect-crx/src/redirect.ts:23`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 23-27 (`export const opensPullRequest = (from: string, to: string): boolean => {`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4b47a92ab3a-2 declare-optional-services-with-noop-layers `packages/plugins/plugin-github/src/capabilities/navigation-handler.ts:43`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 43-54 (`const WORKSPACE_TIMEOUT = '30 seconds';`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4b47a92ab3a-3 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/capabilities/navigation-handler.ts:55`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 55-66 (`const awaitActiveSpace = Effect.gen(function* () {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4b47a92ab3a-4 extract-non-rendering-logic-from-component `packages/plugins/plugin-github/src/components/PullRequestFiles/PullRequestFiles.tsx:67`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.89. The likeliest place is lines 67-78 (`observer.observe(root, { childList: true, subtree: true });`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4b47a92ab3a-5 extract-non-rendering-logic-from-component `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:168`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.85. The likeliest place is lines 168-179 (`).then((path) => {`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4b47a92ab3a-6 stable-component-for-optional-content `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:576`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 576-587 (`) : (`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4b47a92ab3a-7 named-durations-and-budgets `packages/plugins/plugin-github/src/stories/PullRequestOverview.stories.tsx:81`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.89. The likeliest place is lines 81-92 (`export const FailingChecks: Story = {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `908e4a3415338cb51c26190b7a3b5e30e0f41196`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 213 uncertain, 862 clean, 0 unanswered
- left for an agentic reviewer: 103 batch(es)

```text
requests: 481 (134 verdicts re-asked with context the model requested)
estimated input tokens: 2797122
billed input tokens: 2624121 (cost $0.1102)
measured chars per token: 3.20
```
