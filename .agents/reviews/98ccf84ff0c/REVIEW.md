---
branch: dm/session-steps-815d58
commit: 98ccf84ff0ce4bed575a377be833bf6d770d08e7
base: 4690e8b0298e80b803c09bde6670ccdaa51e4b31
mode: fast
createdAt: 2026-12-26T15:10:04.886Z
isFinalized: true
groups: 241
rules: [apis-in-structured-blocks, attribute-every-decision, code-not-in-strings, consistent-file-naming-within-folder, design-tokens-not-raw-spacing-sizing, event-handler-naming-convention, extract-non-rendering-logic-from-component, import-as-namespace-is-all-or-nothing, inline-obj-parent, no-sleep-in-test, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, operations-resolve-database-from-service, per-test-mutable-fixtures, ref-collections-via-query, test-real-scenario-not-narrower-proxy]
reviewId: 98ccf84ff0c
---

_0 error(s), 22 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 98ccf84ff0c-1 - ignored:pre-existing - apis-in-structured-blocks - packages/core/compute/agent-code-mode/SPEC.mdl:127
- 98ccf84ff0c-2 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/producer.test.ts:41
- 98ccf84ff0c-3 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:93
- 98ccf84ff0c-4 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- 98ccf84ff0c-5 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:55
- 98ccf84ff0c-6 - ignored:pre-existing - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:709
- 98ccf84ff0c-7 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:957
- 98ccf84ff0c-8 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-assistant/src/Chat.ts:1
- 98ccf84ff0c-9 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- 98ccf84ff0c-10 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:937
- 98ccf84ff0c-11 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1035
- 98ccf84ff0c-12 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1131
- 98ccf84ff0c-13 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/containers/ChatArticle/ChatArticle.tsx:134
- 98ccf84ff0c-14 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/containers/ChatArticle/ChatArticle.tsx:267
- 98ccf84ff0c-15 - ignored:pre-existing - ref-collections-via-query - packages/sdk/types/src/types/Task.ts:1208
- 98ccf84ff0c-16 - ignored:intentional - no-trivial-wrappers-over-official-apis - packages/stories/stories-assistant/src/scripts/task-steps.ts:32
- 98ccf84ff0c-17 - ignored:intentional - no-trivial-wrappers-over-official-apis - packages/stories/stories-assistant/src/scripts/task-threads.ts:108
- 98ccf84ff0c-18 - ignored:intentional - no-trivial-wrappers-over-official-apis - packages/stories/stories-assistant/src/stories/chat/Steps.stories.tsx:50
- 98ccf84ff0c-19 - ignored:pre-existing - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:530
- 98ccf84ff0c-20 - ignored:false-positive - operations-resolve-database-from-service - packages/stories/stories-assistant/src/testing/launch-project.ts:17
- 98ccf84ff0c-21 - ignored:false-positive - consistent-file-naming-within-folder - packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:92
- 98ccf84ff0c-22 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:385

## Issues

# WARN 98ccf84ff0c-1 apis-in-structured-blocks `packages/core/compute/agent-code-mode/SPEC.mdl:127`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.85. The likeliest place is lines 127-138 (`| `Tools[name]`                                               | host    | `Sa...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-2 code-not-in-strings `packages/core/compute/agent-code-mode/src/producer.test.ts:41`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.84. The likeliest place is lines 41-49 (`const DIALECTS = [`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-3 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:93`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.84. The likeliest place is lines 93-98 (`const delegationRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-4 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 194-205 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-5 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:55`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 55-66 (`const layer = (extensions: ExtensionOptions, script: Turn[] | ScriptedLanguag...`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-6 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:709`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 709-720 (`- `Host.setAlarm` and `Host.complete`: closer to the code as it is, but the l...`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-7 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:957`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.87. The likeliest place is lines 957-961 (`````, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-8 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-assistant/src/Chat.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-10 (`import { Chat as ChatParts } from './components/Chat/index.ts';`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-9 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.82. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-10 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:937`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.80. The likeliest place is lines 937-960 (`}`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-11 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1035`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 1035-1058 (`const { timings, done } = useAtomValue(`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-12 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1131`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 1131-1154 (`<div {...Util.composableProps(props, { classNames: 'flex flex-col dx-grow px-...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-13 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/containers/ChatArticle/ChatArticle.tsx:134`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 134-145 (`const state = atomRegistry.get(stateAtom);`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-14 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/containers/ChatArticle/ChatArticle.tsx:267`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.83. The likeliest place is lines 267-278 (`const ForkBar = ({ onBack, onMerge }: ForkBarProps) => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-15 ref-collections-via-query `packages/sdk/types/src/types/Task.ts:1208`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.80. The likeliest place is lines 1208-1219 (`.map((ref) => ref.target)`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-16 no-trivial-wrappers-over-official-apis `packages/stories/stories-assistant/src/scripts/task-steps.ts:32`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.89. The likeliest place is lines 32-38 (`const update = (id: string, status: Steps.Status, note?: string) =>`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-17 no-trivial-wrappers-over-official-apis `packages/stories/stories-assistant/src/scripts/task-threads.ts:108`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.83. The likeliest place is lines 108-111 (`const update = (step: string, status: Steps.Status) =>`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-18 no-trivial-wrappers-over-official-apis `packages/stories/stories-assistant/src/stories/chat/Steps.stories.tsx:50`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.82. The likeliest place is lines 50-56 (`const update = (id: string, status: Steps.Status, note?: string) =>`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-19 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:530`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.84. The likeliest place is lines 530-541 (`Obj.setParent(agent, project);`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-20 operations-resolve-database-from-service `packages/stories/stories-assistant/src/testing/launch-project.ts:17`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.91. The likeliest place is lines 17-28 (`export const seedLaunchProject = async ({ db, chat }: { db: Database.Database...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-21 consistent-file-naming-within-folder `packages/ui/react-ui-task/src/components/TaskList/TaskListSteps.stories.tsx:92`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 92-103 (`export const Default: Story = {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98ccf84ff0c-22 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskTreeNode.tsx:385`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 385-397 (`const TaskGroupHeading = ({ group, translationKey }: { group: TaskGroupHeader...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4690e8b0298e80b803c09bde6670ccdaa51e4b31`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 22 violations written to fragments, 458 uncertain, 1354 clean, 0 unanswered
- left for an agentic reviewer: 132 batch(es)

```text
requests: 799 (253 verdicts re-asked with context the model requested)
estimated input tokens: 8139628
billed input tokens: 7871917 (cost $0.3306)
measured chars per token: 3.10
```
