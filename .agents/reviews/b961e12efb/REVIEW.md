---
branch: HEAD
commit: b961e12efbb7509f77f1f9f38e81b0af7d4e60e3
base: 5a19b61dd8f525abc9fb124894aa378f59e2d688
mode: fast
createdAt: 2026-12-28T16:32:11.715Z
isFinalized: true
groups: 171
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, consistent-file-naming-within-folder, extract-non-rendering-logic-from-component, namespace-export-with-internal-hiding, no-casts, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, reactive-state-via-atom-bridge]
reviewId: b961e12efb
---

_2 error(s), 14 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b961e12efb-1 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/ai/src/AiParser.test.ts:808
- b961e12efb-2 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiParser.ts:148
- b961e12efb-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/AiParser.ts:673
- b961e12efb-4 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- b961e12efb-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:13
- b961e12efb-6 - ignored:pre-existing - no-casts - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:96
- b961e12efb-7 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:192
- b961e12efb-8 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:183
- b961e12efb-9 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/ui/react-ui-assistant/src/index.ts:1
- b961e12efb-10 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-assistant/src/types.ts:220
- b961e12efb-11 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/ui/react-ui-document/src/components/DocumentEditor/DocumentEditor.tsx:82
- b961e12efb-12 - ignored:pre-existing - consistent-file-naming-within-folder - packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:75
- b961e12efb-13 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:104
- b961e12efb-14 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-editor/src/components/Editor/Editor.tsx:576
- b961e12efb-15 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-editor/src/components/SelectionPopup/SelectionPopup.tsx:67
- b961e12efb-16 - ignored:pre-existing - no-module-level-object-caches - packages/ui/react-ui-feed/src/components/Block/extensions.ts:70

## Issues

# WARN b961e12efb-1 per-test-mutable-fixtures `packages/core/compute/ai/src/AiParser.test.ts:808`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 808-825 (`const text = (text: string[]): Iterable<Response.StreamPart<any>> => {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b961e12efb-2 no-casts `packages/core/compute/ai/src/AiParser.ts:148`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.86. The likeliest place is lines 148-171 (`const transformer = new StreamTransform(MODEL_TAG_GRAMMAR);`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-3 no-try-catch-in-effect-code `packages/core/compute/ai/src/AiParser.ts:673`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.92. The likeliest place is lines 673-690 (`let data: Record<string, unknown> | undefined;`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-4 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 985-1006 (`````, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-5 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:13`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.88. The likeliest place is lines 13-22 (`import { arrangeLanes, laneHues } from './lanes.ts';`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b961e12efb-6 no-casts `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:96`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 96-119 (`model.patch(reply.id, { ...reply, blocks } as Message.Message);`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-7 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:192`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 192-215 (`const PromptInput = ({`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-8 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:183`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.84. The likeliest place is lines 183-194 (`const [streaming, setStreaming] = useState(!!model.streamingId);`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-9 namespace-export-with-internal-hiding `packages/ui/react-ui-assistant/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.96. The likeliest place is lines 1-12 (`export * from './components/index.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-10 no-try-catch-in-effect-code `packages/ui/react-ui-assistant/src/types.ts:220`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 220-230 (`export const parseLaneCards = (text: string | null | undefined): readonly Lan...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-11 atom-lifetime-bound-to-owner `packages/ui/react-ui-document/src/components/DocumentEditor/DocumentEditor.tsx:82`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 82-95 (`const DocumentEditorRoot = ({ children }: DocumentEditorRootProps) => {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-12 consistent-file-naming-within-folder `packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:75`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 75-82 (`export const Default: Story = {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-13 no-styling-wrapper-divs `packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:104`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 104-115 (`const FloatingStory = (args: EditorViewProps) => {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-14 extract-non-rendering-logic-from-component `packages/ui/react-ui-editor/src/components/Editor/Editor.tsx:576`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.90. The likeliest place is lines 576-587 (`let frame = 0;`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-15 extract-non-rendering-logic-from-component `packages/ui/react-ui-editor/src/components/SelectionPopup/SelectionPopup.tsx:67`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.87. The likeliest place is lines 67-78 (`frame = requestAnimationFrame(() => {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN b961e12efb-16 no-module-level-object-caches `packages/ui/react-ui-feed/src/components/Block/extensions.ts:70`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.86. The likeliest place is lines 70-83 (`? [`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5a19b61dd8f525abc9fb124894aa378f59e2d688`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 16 violations written to fragments, 257 uncertain, 678 clean, 0 unanswered
- left for an agentic reviewer: 98 batch(es)

```text
requests: 411 (131 verdicts re-asked with context the model requested)
estimated input tokens: 4334268
billed input tokens: 4223325 (cost $0.1774)
measured chars per token: 3.08
```

b961e12efb-11 to -14 are on lines this PR does not change. b961e12efb-15: the popup kept this logic in an effect of the
component before this PR, which only changes what it remembers of a dismissed selection.
