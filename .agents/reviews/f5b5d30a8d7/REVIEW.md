---
branch: worktree-outliner-toggle-checkbox
commit: f5b5d30a8d7a8854a5e42386930ed244887c9dbf
base: 11c344311408127f85e3bdc6659e96295d17d3dd
mode: fast
createdAt: 2026-12-24T13:32:01.191Z
isFinalized: true
groups: 300
rules: [apis-in-structured-blocks, attribute-every-decision, business-logic-out-of-ui, call-effect-api-not-promise-bridge, containers-share-core-hooks, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, extract-non-rendering-logic-from-component, import-as-namespace-is-all-or-nothing, inline-obj-parent, namespace-export-with-internal-hiding, no-casts, no-hand-rolled-lists, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, no-unused-new-api, operations-resolve-database-from-service, scope-of-every-op-is-explicit, stable-component-for-optional-content, usage-shapes-the-api]
reviewId: f5b5d30a8d7
---

_3 error(s), 23 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- f5b5d30a8d7-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/plugins/plugin-assistant/src/operations/run-prompt-in-chat.ts:35
- f5b5d30a8d7-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:27
- f5b5d30a8d7-3 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:75
- f5b5d30a8d7-4 - ignored:pre-existing - no-casts - packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:171
- f5b5d30a8d7-5 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-space/PLUGIN.mdl:727
- f5b5d30a8d7-6 - ignored:pre-existing - scope-of-every-op-is-explicit - packages/plugins/plugin-space/PLUGIN.mdl:2310
- f5b5d30a8d7-7 - ignored:false-positive - usage-shapes-the-api - packages/plugins/plugin-tasks/PLUGIN.mdl:379
- f5b5d30a8d7-8 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-tasks/src/components/Outline/Outline.tsx:420
- f5b5d30a8d7-9 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.stories.tsx:67
- f5b5d30a8d7-10 - ignored:false-positive - business-logic-out-of-ui - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:87
- f5b5d30a8d7-11 - ignored:false-positive - inline-obj-parent - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineView.stories.tsx:67
- f5b5d30a8d7-12 - ignored:false-positive - namespace-export-with-internal-hiding - packages/plugins/plugin-tasks/src/index.ts:1
- f5b5d30a8d7-13 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-tasks/src/skills/index.ts:1
- f5b5d30a8d7-14 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-tasks/src/types/OutlineOperation.ts:1
- f5b5d30a8d7-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/app-toolkit/src/echo/Query.ts:23
- f5b5d30a8d7-16 - ignored:pre-existing - operations-resolve-database-from-service - packages/sdk/app-toolkit/src/echo/Query.ts:34
- f5b5d30a8d7-17 - ignored:intentional - stable-component-for-optional-content - packages/stories/stories-assistant/src/stories/outline/OutlineChat.stories.tsx:50
- f5b5d30a8d7-18 - ignored:intentional - stable-component-for-optional-content - packages/stories/stories-assistant/src/stories/outline/OutlineMention.stories.tsx:59
- f5b5d30a8d7-19 - ignored:false-positive - no-unused-new-api - packages/stories/stories-assistant/src/testing/outline-entities-plugin.ts:49
- f5b5d30a8d7-20 - ignored:pre-existing - no-casts - packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:98
- f5b5d30a8d7-21 - ignored:pre-existing - no-hand-rolled-lists - packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:304
- f5b5d30a8d7-22 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:320
- f5b5d30a8d7-23 - ignored:pre-existing - no-module-level-object-caches - packages/ui/ui-editor/src/extensions/structure/outliner/dnd.ts:13
- f5b5d30a8d7-24 - ignored:pre-existing - apis-in-structured-blocks - packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37
- f5b5d30a8d7-25 - ignored:pre-existing - no-casts - packages/ui/ui-editor/src/extensions/structure/outliner/tree.ts:70
- f5b5d30a8d7-26 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/ui-editor/src/extensions/widgets/object-links.ts:32

## Issues

# WARN f5b5d30a8d7-1 declare-optional-services-with-noop-layers `packages/plugins/plugin-assistant/src/operations/run-prompt-in-chat.ts:35`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.82. The likeliest place is lines 35-46 (`}) {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-2 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:27`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 27-38 (`const resolveLink = (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-3 call-effect-api-not-promise-bridge `packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:75`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.81. The likeliest place is lines 75-86 (`if (trigger !== activeTrigger) {`, location confidence 0.24). Judged with added `imports` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# ERROR f5b5d30a8d7-4 no-casts `packages/plugins/plugin-preview/src/capabilities/preview-popover.ts:171`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 171-182 (`LayoutOperation.UpdatePopover,`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-5 attribute-every-decision `packages/plugins/plugin-space/PLUGIN.mdl:727`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.92. The likeliest place is lines 727-750 (`- name: Place it in the collection`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-6 scope-of-every-op-is-explicit `packages/plugins/plugin-space/PLUGIN.mdl:2310`

System One judges this a likely violation of `scope-of-every-op-is-explicit` (Say where each op's scope comes from), p=0.83. The likeliest place is lines 2310-2333 (`by: agent:claude-code`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-7 usage-shapes-the-api `packages/plugins/plugin-tasks/PLUGIN.mdl:379`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.88. The likeliest place is lines 379-402 (````mdl`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-8 extract-non-rendering-logic-from-component `packages/plugins/plugin-tasks/src/components/Outline/Outline.tsx:420`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 420-431 (`useEffect(() => {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-9 no-styling-wrapper-divs `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.stories.tsx:67`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 67-80 (`<div className='dx-expand grid grid-cols-3 gap-3 p-trim-md'>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-10 business-logic-out-of-ui `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:87`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.87. The likeliest place is lines 87-98 (`const handleConvertToView = useCallback(`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-11 inline-obj-parent `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineView.stories.tsx:67`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.80. The likeliest place is lines 67-74 (``- [ ] ${CONVERTED}`,`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-12 namespace-export-with-internal-hiding `packages/plugins/plugin-tasks/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.94. The likeliest place is lines 1-9 (`export * as TasksPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-13 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-tasks/src/skills/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.86. The likeliest place is lines 1-6 (`export * as OutlineSkill from './OutlineSkill.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-14 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-tasks/src/types/OutlineOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-15 no-try-catch-in-effect-code `packages/sdk/app-toolkit/src/echo/Query.ts:23`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 23-33 (`export const evalQuery = (queryString: string): Query.Any => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-16 operations-resolve-database-from-service `packages/sdk/app-toolkit/src/echo/Query.ts:34`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.88. The likeliest place is lines 34-45 (`export const resolveSchemaWithRegistry = (db: Database.Database, query: Query...`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-17 stable-component-for-optional-content `packages/stories/stories-assistant/src/stories/outline/OutlineChat.stories.tsx:50`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 50-57 (`{ spaceId: Obj.getDatabase(outline)?.spaceId },`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-18 stable-component-for-optional-content `packages/stories/stories-assistant/src/stories/outline/OutlineMention.stories.tsx:59`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.85. The likeliest place is lines 59-67 (`outline={outline}`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-19 no-unused-new-api `packages/stories/stories-assistant/src/testing/outline-entities-plugin.ts:49`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 49-60 (`export const OutlineEntitiesPlugin = Plugin.define(`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR f5b5d30a8d7-20 no-casts `packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:98`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 98-109 (`return;`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-21 no-hand-rolled-lists `packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:304`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.91. The likeliest place is lines 304-313 (`<MenuItem key={item.id} item={item} current={currentItem === item.id} onSelec...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-22 containers-share-core-hooks `packages/ui/react-ui-editor/src/components/EditorMenuProvider/EditorMenuProvider.tsx:320`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.84. The likeliest place is lines 320-331 (`const MenuItem = ({ item, current, onSelect }: MenuItemProps) => {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-23 no-module-level-object-caches `packages/ui/ui-editor/src/extensions/structure/outliner/dnd.ts:13`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.90. The likeliest place is lines 13-25 (`blockSelectionField,`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-24 apis-in-structured-blocks `packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.80. The likeliest place is lines 37-48 (`module tree`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# ERROR f5b5d30a8d7-25 no-casts `packages/ui/ui-editor/src/extensions/structure/outliner/tree.ts:70`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 70-81 (`traverse<T = any>(item: Item, cb: (item: Item, level: number) => T | void): T...`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN f5b5d30a8d7-26 no-try-catch-in-effect-code `packages/ui/ui-editor/src/extensions/widgets/object-links.ts:32`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 32-43 (`export const createObjectLinkResolver =`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `11c344311408127f85e3bdc6659e96295d17d3dd`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 26 violations written to fragments, 482 uncertain, 2090 clean, 0 unanswered
- left for an agentic reviewer: 129 batch(es)

```text
requests: 1110 (292 verdicts re-asked with context the model requested)
estimated input tokens: 7535467
billed input tokens: 7109562 (cost $0.2986)
measured chars per token: 3.18
```
