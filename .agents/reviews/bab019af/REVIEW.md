---
branch: HEAD
commit: bab019af8f67976d4366ca17cf94a07c7d50e608
base: 1d3337317cb75180f6e2ec2783825d87a0cfa676
mode: fast
createdAt: 2026-12-28T02:45:49.837Z
isFinalized: true
groups: 109
rules: [consistent-file-naming-within-folder, event-handler-naming-convention, extract-non-rendering-logic-from-component, no-styling-wrapper-divs]
reviewId: bab019af
---

_0 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- bab019af-1 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- bab019af-2 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- bab019af-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- bab019af-4 - ignored:false-positive - consistent-file-naming-within-folder - packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:46
- bab019af-5 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:390

## Issues

# WARN bab019af-1 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN bab019af-2 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN bab019af-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.83. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN bab019af-4 consistent-file-naming-within-folder `packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:46`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.85. The likeliest place is lines 46-57 (`const StepsStory = ({ anchored = false, arrange }: { anchored?: boolean; arra...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN bab019af-5 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:390`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 390-402 (`const TaskGroupHeading = ({ group, translationKey }: { group: TaskGroupHeader...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1d3337317cb75180f6e2ec2783825d87a0cfa676`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 327 uncertain, 267 clean, 0 unanswered
- left for an agentic reviewer: 91 batch(es)

```text
requests: 362 (195 verdicts re-asked with context the model requested)
estimated input tokens: 3527722
billed input tokens: 3525166 (cost $0.1481)
measured chars per token: 3.00
```
