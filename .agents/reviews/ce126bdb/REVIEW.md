---
branch: HEAD
commit: ce126bdb7459ea3e762fe30cc636816e73bb06d5
base: 1d3337317cb75180f6e2ec2783825d87a0cfa676
mode: fast
createdAt: 2026-12-28T02:58:20.665Z
isFinalized: true
groups: 109
rules: [consistent-file-naming-within-folder, event-handler-naming-convention, extract-non-rendering-logic-from-component, no-styling-wrapper-divs]
reviewId: ce126bdb
---

_0 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- ce126bdb-1 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- ce126bdb-2 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- ce126bdb-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- ce126bdb-4 - ignored:false-positive - consistent-file-naming-within-folder - packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:95
- ce126bdb-5 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:172
- ce126bdb-6 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:390

## Issues

# WARN ce126bdb-1 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.80. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN ce126bdb-2 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN ce126bdb-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN ce126bdb-4 consistent-file-naming-within-folder `packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:95`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 95-106 (`export const Default: Story = {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN ce126bdb-5 extract-non-rendering-logic-from-component `packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:172`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 172-183 (`if (!path) {`, location confidence 0.27). Judged with added `siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN ce126bdb-6 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:390`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 390-402 (`const TaskGroupHeading = ({ group, translationKey }: { group: TaskGroupHeader...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1d3337317cb75180f6e2ec2783825d87a0cfa676`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 323 uncertain, 271 clean, 0 unanswered
- left for an agentic reviewer: 89 batch(es)

```text
requests: 365 (199 verdicts re-asked with context the model requested)
estimated input tokens: 3584259
billed input tokens: 3578513 (cost $0.1503)
measured chars per token: 3.00
```
