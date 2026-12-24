---
branch: worktree-outliner-toggle-checkbox
commit: 67717caea8569c131e576ce0f9304ddf5ed0ba60
base: a457f120abf7f4140c25bfd646199980a576669f
mode: fast
createdAt: 2026-12-24T12:33:19.232Z
isFinalized: true
groups: 294
rules: [apis-in-structured-blocks, attribute-every-decision, business-logic-out-of-ui, call-effect-api-not-promise-bridge, consistent-file-naming-within-folder, containers-share-core-hooks, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, extract-non-rendering-logic-from-component, import-as-namespace-is-all-or-nothing, inline-obj-parent, namespace-export-with-internal-hiding, no-casts, no-hand-rolled-lists, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, scope-of-every-op-is-explicit, stable-component-for-optional-content, usage-shapes-the-api]
reviewId: 67717caea85
---

_3 error(s), 24 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 67717caea85-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/plugins/plugin-assistant/src/operations/run-prompt-in-chat.ts:35
- 67717caea85-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:27
- 67717caea85-3 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:75
- 67717caea85-4 - ignored:pre-existing - no-casts - packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:171
- 67717caea85-5 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-space/PLUGIN.mdl:995
- 67717caea85-6 - ignored:pre-existing - scope-of-every-op-is-explicit - packages/plugins/plugin-space/PLUGIN.mdl:2310
- 67717caea85-7 - ignored:false-positive - usage-shapes-the-api - packages/plugins/plugin-tasks/PLUGIN.mdl:379
- 67717caea85-8 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.stories.tsx:67
- 67717caea85-9 - ignored:false-positive - business-logic-out-of-ui - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:87
- 67717caea85-10 - resolved - inline-obj-parent - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:87
- 67717caea85-11 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:219
- 67717caea85-12 - ignored:false-positive - inline-obj-parent - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineView.stories.tsx:67
- 67717caea85-13 - ignored:false-positive - namespace-export-with-internal-hiding - packages/plugins/plugin-tasks/src/index.ts:1
- 67717caea85-14 - resolved - no-try-catch-in-effect-code - packages/plugins/plugin-tasks/src/operations/outline-item.ts:13
- 67717caea85-15 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-tasks/src/skills/index.ts:1
- 67717caea85-16 - ignored:intentional - stable-component-for-optional-content - packages/stories/stories-assistant/src/stories/outline/OutlineChat.stories.tsx:50
- 67717caea85-17 - ignored:intentional - stable-component-for-optional-content - packages/stories/stories-assistant/src/stories/outline/OutlineMention.stories.tsx:59
- 67717caea85-18 - resolved - consistent-file-naming-within-folder - packages/stories/stories-assistant/src/stories/outline/OutlineMention.stories.tsx:82
- 67717caea85-19 - ignored:pre-existing - no-casts - packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:98
- 67717caea85-20 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:146
- 67717caea85-21 - ignored:pre-existing - no-hand-rolled-lists - packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:304
- 67717caea85-22 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:320
- 67717caea85-23 - ignored:pre-existing - no-module-level-object-caches - packages/ui/ui-editor/src/extensions/structure/outliner/dnd.ts:13
- 67717caea85-24 - ignored:pre-existing - apis-in-structured-blocks - packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37
- 67717caea85-25 - ignored:pre-existing - no-casts - packages/ui/ui-editor/src/extensions/structure/outliner/tree.ts:70
- 67717caea85-26 - resolved - no-module-level-object-caches - packages/ui/ui-editor/src/extensions/widgets/anchor.ts:10
- 67717caea85-27 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/ui-editor/src/extensions/widgets/object-links.ts:32

## Issues

# WARN 67717caea85-1 declare-optional-services-with-noop-layers `packages/plugins/plugin-assistant/src/operations/run-prompt-in-chat.ts:35`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.82. The likeliest place is lines 35-46 (`}) {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-2 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:27`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 27-38 (`const resolveLink = (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-3 call-effect-api-not-promise-bridge `packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:75`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.80. The likeliest place is lines 75-86 (`if (trigger !== activeTrigger) {`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 67717caea85-4 no-casts `packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:171`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 171-182 (`LayoutOperation.UpdatePopover,`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-5 attribute-every-decision `packages/plugins/plugin-space/PLUGIN.mdl:995`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.90. The likeliest place is lines 995-1018 (`by: agent:claude-code`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-6 scope-of-every-op-is-explicit `packages/plugins/plugin-space/PLUGIN.mdl:2310`

System One judges this a likely violation of `scope-of-every-op-is-explicit` (Say where each op's scope comes from), p=0.83. The likeliest place is lines 2310-2333 (`by: agent:claude-code`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-7 usage-shapes-the-api `packages/plugins/plugin-tasks/PLUGIN.mdl:379`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.86. The likeliest place is lines 379-402 (````mdl`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-8 no-styling-wrapper-divs `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.stories.tsx:67`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 67-80 (`<div className='dx-expand grid grid-cols-3 gap-3 p-trim-md'>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-9 business-logic-out-of-ui `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:87`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.87. The likeliest place is lines 87-98 (`const handleConvertToView = useCallback(`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-10 inline-obj-parent `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:87`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.91. The likeliest place is lines 87-98 (`const handleConvertToView = useCallback(`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-11 stable-component-for-optional-content `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:219`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 219-230 (`) : (`, location confidence 0.88). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-12 inline-obj-parent `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineView.stories.tsx:67`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.83. The likeliest place is lines 67-74 (``- [ ] ${CONVERTED}`,`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-13 namespace-export-with-internal-hiding `packages/plugins/plugin-tasks/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.94. The likeliest place is lines 1-9 (`export * as TasksPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-14 no-try-catch-in-effect-code `packages/plugins/plugin-tasks/src/operations/outline-item.ts:13`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.92. The likeliest place is lines 13-27 (`export const resolveItem = (text: Text.Text, anchor: string): { from: number;...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-15 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-tasks/src/skills/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-6 (`export * as OutlineSkill from './OutlineSkill.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-16 stable-component-for-optional-content `packages/stories/stories-assistant/src/stories/outline/OutlineChat.stories.tsx:50`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.85. The likeliest place is lines 50-57 (`{ spaceId: Obj.getDatabase(outline)?.spaceId },`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-17 stable-component-for-optional-content `packages/stories/stories-assistant/src/stories/outline/OutlineMention.stories.tsx:59`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.87. The likeliest place is lines 59-67 (`outline={outline}`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-18 consistent-file-naming-within-folder `packages/stories/stories-assistant/src/stories/outline/OutlineMention.stories.tsx:82`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.84. The likeliest place is lines 82-86 (`export const Default: Story = {`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 67717caea85-19 no-casts `packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:98`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 98-109 (`return;`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-20 extract-non-rendering-logic-from-component `packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:146`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 146-157 (`if (!search || !open) {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-21 no-hand-rolled-lists `packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:304`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.90. The likeliest place is lines 304-313 (`<MenuItem key={item.id} item={item} current={currentItem === item.id} onSelec...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-22 containers-share-core-hooks `packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:320`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.84. The likeliest place is lines 320-331 (`const MenuItem = ({ item, current, onSelect }: MenuItemProps) => {`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-23 no-module-level-object-caches `packages/ui/ui-editor/src/extensions/structure/outliner/dnd.ts:13`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 13-25 (`blockSelectionField,`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-24 apis-in-structured-blocks `packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.81. The likeliest place is lines 37-48 (`module tree`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 67717caea85-25 no-casts `packages/ui/ui-editor/src/extensions/structure/outliner/tree.ts:70`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 70-81 (`traverse<T = any>(item: Item, cb: (item: Item, level: number) => T | void): T...`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-26 no-module-level-object-caches `packages/ui/ui-editor/src/extensions/widgets/anchor.ts:10`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 10-25 (`export type AnchorTarget = {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 67717caea85-27 no-try-catch-in-effect-code `packages/ui/ui-editor/src/extensions/widgets/object-links.ts:32`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 32-43 (`export const createObjectLinkResolver =`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a457f120abf7f4140c25bfd646199980a576669f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 27 violations written to fragments, 436 uncertain, 1916 clean, 0 unanswered
- left for an agentic reviewer: 125 batch(es)

```text
requests: 1024 (266 verdicts re-asked with context the model requested)
estimated input tokens: 7080276
billed input tokens: 6689524 (cost $0.2810)
measured chars per token: 3.18
```
