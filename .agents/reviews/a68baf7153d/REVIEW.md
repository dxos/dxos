---
branch: worktree-github-pull-requests-page
commit: a68baf7153df96e4e292be47ba53407e5ac3ebbd
base: 908e4a3415338cb51c26190b7a3b5e30e0f41196
mode: fast
createdAt: 2026-12-26T21:38:09.495Z
isFinalized: true
groups: 192
rules: [barrel-imports-not-internal-paths, consistent-file-naming-within-folder, event-handler-naming-convention, flat-layer-composition, named-durations-and-budgets, no-sleep-in-test, stable-component-for-optional-content]
reviewId: a68baf7153d
---

_0 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a68baf7153d-1 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-github/src/capabilities/navigation-handler.ts:127
- a68baf7153d-2 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:551
- a68baf7153d-3 - ignored:false-positive - event-handler-naming-convention - packages/plugins/plugin-github/src/hooks/useFollowTarget.ts:18
- a68baf7153d-4 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-github/src/stories/PullRequestOverview.stories.tsx:59
- a68baf7153d-5 - ignored:pre-existing - named-durations-and-budgets - packages/plugins/plugin-github/src/stories/PullRequestOverview.stories.tsx:81
- a68baf7153d-6 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-github/src/types/PullRequestTarget.ts:1
- a68baf7153d-7 - ignored:pre-existing - no-sleep-in-test - packages/ui/ui-editor/src/extensions/state/selection.test.ts:60

## Issues

# WARN a68baf7153d-1 flat-layer-composition `packages/plugins/plugin-github/src/capabilities/navigation-handler.ts:127`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 127-138 (`const status = importFailureStatus(error);`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN a68baf7153d-2 stable-component-for-optional-content `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:551`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.84. The likeliest place is lines 551-562 (`{tab === 'walkthrough' &&`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN a68baf7153d-3 event-handler-naming-convention `packages/plugins/plugin-github/src/hooks/useFollowTarget.ts:18`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.80. The likeliest place is lines 18-29 (`export const useFollowTarget = (`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN a68baf7153d-4 consistent-file-naming-within-folder `packages/plugins/plugin-github/src/stories/PullRequestOverview.stories.tsx:59`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 59-70 (`export const Default: Story = {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN a68baf7153d-5 named-durations-and-budgets `packages/plugins/plugin-github/src/stories/PullRequestOverview.stories.tsx:81`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.88. The likeliest place is lines 81-92 (`export const FailingChecks: Story = {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN a68baf7153d-6 barrel-imports-not-internal-paths `packages/plugins/plugin-github/src/types/PullRequestTarget.ts:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.82. The likeliest place is lines 1-9 (`import * as Schema from 'effect/Schema';`, location confidence 0.60). Judged with added `imports, public-api` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN a68baf7153d-7 no-sleep-in-test `packages/ui/ui-editor/src/extensions/state/selection.test.ts:60`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.97. The likeliest place is lines 60-71 (`test('a restore cancels a write queued before it', async ({ expect }) => {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `908e4a3415338cb51c26190b7a3b5e30e0f41196`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 217 uncertain, 1041 clean, 0 unanswered
- left for an agentic reviewer: 104 batch(es)

```text
requests: 536 (137 verdicts re-asked with context the model requested)
estimated input tokens: 3157467
billed input tokens: 2959976 (cost $0.1243)
measured chars per token: 3.20
```
