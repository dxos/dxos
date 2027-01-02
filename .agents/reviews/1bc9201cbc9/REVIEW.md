---
branch: HEAD
commit: 1bc9201cbc90ee821e9e22c83117b2066bedbed6
base: 473b6fade6a96ea23d324e188348735bf81b60f4
mode: fast
createdAt: 2026-12-30T17:07:06.967Z
isFinalized: true
groups: 180
rules: [consistent-file-naming-within-folder, empty-container-uses-empty, error-messages-carry-context, event-handler-naming-convention, extract-non-rendering-logic-from-component, jsdoc-every-exported-api, named-durations-and-budgets, no-casts, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, story-for-new-ui-component, usage-shapes-the-api]
reviewId: 1bc9201cbc9
---

_1 error(s), 14 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 1bc9201cbc9-1 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- 1bc9201cbc9-2 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- 1bc9201cbc9-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- 1bc9201cbc9-4 - ignored:pre-existing - usage-shapes-the-api - packages/plugins/plugin-tasks/PLUGIN.mdl:427
- 1bc9201cbc9-5 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-tasks/src/containers/TaskSetArticle/TaskSetArticle.stories.tsx:137
- 1bc9201cbc9-6 - resolved - jsdoc-every-exported-api - packages/sdk/app-toolkit/src/ui/hooks/working-tasks.ts:15
- 1bc9201cbc9-7 - ignored:pre-existing - no-trivial-wrappers-over-official-apis - packages/stories/stories-assistant/src/stories/chat/Steps.stories.tsx:50
- 1bc9201cbc9-8 - resolved - jsdoc-every-exported-api - packages/ui/react-ui-task/src/components/StatusIcon/StatusIcon.tsx:12
- 1bc9201cbc9-9 - resolved - story-for-new-ui-component - packages/ui/react-ui-task/src/components/StatusIcon/StatusIcon.tsx:19
- 1bc9201cbc9-10 - ignored:pre-existing - empty-container-uses-empty - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:755
- 1bc9201cbc9-11 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:755
- 1bc9201cbc9-12 - ignored:pre-existing - named-durations-and-budgets - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1314
- 1bc9201cbc9-13 - ignored:pre-existing - error-messages-carry-context - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1405
- 1bc9201cbc9-14 - ignored:pre-existing - no-casts - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:2344
- 1bc9201cbc9-15 - ignored:false-positive - consistent-file-naming-within-folder - packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:109

## Issues

# WARN 1bc9201cbc9-1 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.82. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-2 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-4 usage-shapes-the-api `packages/plugins/plugin-tasks/PLUGIN.mdl:427`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.88. The likeliest place is lines 427-450 (`note: |`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-5 no-styling-wrapper-divs `packages/plugins/plugin-tasks/src/containers/TaskSetArticle/TaskSetArticle.stories.tsx:137`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.91. The likeliest place is lines 137-152 (`);`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-6 jsdoc-every-exported-api `packages/sdk/app-toolkit/src/ui/hooks/working-tasks.ts:15`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.93. The likeliest place is lines 15-25 (`export type WorkingTasksOptions = {`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-7 no-trivial-wrappers-over-official-apis `packages/stories/stories-assistant/src/stories/chat/Steps.stories.tsx:50`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.83. The likeliest place is lines 50-56 (`const update = (id: string, status: Steps.Status, note?: string) =>`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-8 jsdoc-every-exported-api `packages/ui/react-ui-task/src/components/StatusIcon/StatusIcon.tsx:12`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.88. The likeliest place is lines 12-18 (`export type StatusIconProps = {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-9 story-for-new-ui-component `packages/ui/react-ui-task/src/components/StatusIcon/StatusIcon.tsx:19`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.94. The likeliest place is lines 19-27 (`export const StatusIcon = ({ status, working = false }: StatusIconProps) =>`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-10 empty-container-uses-empty `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:755`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.89. The likeliest place is lines 755-800 (`const ListDetailStory = ({ seed = seedQuestions }: { seed?: () => Task.Task[]...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-11 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:755`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.91. The likeliest place is lines 755-800 (`const ListDetailStory = ({ seed = seedQuestions }: { seed?: () => Task.Task[]...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-12 named-durations-and-budgets `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1314`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.81. The likeliest place is lines 1314-1337 (`const pill = await waitFor(`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-13 error-messages-carry-context `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1405`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 1405-1424 (`throw new Error('No delegated task is listed.');`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 1bc9201cbc9-14 no-casts `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:2344`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 2344-2370 (`const described = rows().find(({ row }) => row.querySelector('.line-clamp-3'))!;`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1bc9201cbc9-15 consistent-file-naming-within-folder `packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:109`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 109-120 (`export const Default: Story = {`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `473b6fade6a96ea23d324e188348735bf81b60f4`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 15 violations written to fragments, 300 uncertain, 713 clean, 0 unanswered
- left for an agentic reviewer: 105 batch(es)

```text
requests: 463 (147 verdicts re-asked with context the model requested)
estimated input tokens: 5216866
billed input tokens: 5173354 (cost $0.2173)
measured chars per token: 3.03
```
