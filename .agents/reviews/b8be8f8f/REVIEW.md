---
branch: HEAD
commit: b8be8f8f191a20ec4e22c07e393f8a286e10a5bb
base: 1d3337317cb75180f6e2ec2783825d87a0cfa676
mode: fast
createdAt: 2026-12-28T03:32:03.818Z
isFinalized: true
groups: 158
rules: [consistent-file-naming-within-folder, event-handler-naming-convention, extract-non-rendering-logic-from-component, no-sleep-in-test, no-styling-wrapper-divs, ref-collections-via-query, test-real-scenario-not-narrower-proxy]
reviewId: b8be8f8f
---

_0 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b8be8f8f-1 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:56
- b8be8f8f-2 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:343
- b8be8f8f-3 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- b8be8f8f-4 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- b8be8f8f-5 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- b8be8f8f-6 - ignored:pre-existing - ref-collections-via-query - packages/sdk/types/src/types/Task.ts:1220
- b8be8f8f-7 - ignored:false-positive - consistent-file-naming-within-folder - packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:95
- b8be8f8f-8 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:172
- b8be8f8f-9 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:390

## Issues

# WARN b8be8f8f-1 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:56`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 56-67 (`const layer = (extensions: ExtensionOptions, script: Turn[] | ScriptedLanguag...`, location confidence 0.63). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-2 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:343`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 343-354 (`}`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-3 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-4 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-5 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-6 ref-collections-via-query `packages/sdk/types/src/types/Task.ts:1220`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.80. The likeliest place is lines 1220-1231 (`.map((ref) => ref.target)`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-7 consistent-file-naming-within-folder `packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:95`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 95-106 (`export const Default: Story = {`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-8 extract-non-rendering-logic-from-component `packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:172`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 172-183 (`if (!path) {`, location confidence 0.28). Judged with added `siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN b8be8f8f-9 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:390`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 390-402 (`const TaskGroupHeading = ({ group, translationKey }: { group: TaskGroupHeader...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1d3337317cb75180f6e2ec2783825d87a0cfa676`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 440 uncertain, 316 clean, 0 unanswered
- left for an agentic reviewer: 105 batch(es)

```text
requests: 455 (283 verdicts re-asked with context the model requested)
estimated input tokens: 5393659
billed input tokens: 5370156 (cost $0.2255)
measured chars per token: 3.01
```
