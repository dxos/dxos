---
branch: HEAD
commit: 19da03792b591e190c12037bcd7087a1821140ce
base: 636c6966251acdc1b7db3ae3cd95ac676541d258
mode: fast
createdAt: 2026-12-29T18:04:29.068Z
isFinalized: true
groups: 232
rules: [attribute-every-decision, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, flat-layer-composition, jsdoc-every-exported-api, leaf-objects-render-as-cards, namespace-brand-key-prefixing, no-casts, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, reactive-state-via-atom-bridge, ref-collections-via-query, stable-component-for-optional-content, story-for-new-ui-component]
reviewId: 19da03792b5
---

_1 error(s), 25 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 19da03792b5-1 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:1009
- 19da03792b5-2 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135
- 19da03792b5-3 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:72
- 19da03792b5-4 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:196
- 19da03792b5-5 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:49
- 19da03792b5-6 - ignored:false-positive - stable-component-for-optional-content - packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:49
- 19da03792b5-7 - resolved - jsdoc-every-exported-api - packages/plugins/plugin-assistant/src/components/SessionInspector/session-inspector.ts:57
- 19da03792b5-8 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionEvents.tsx:27
- 19da03792b5-9 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionState.tsx:29
- 19da03792b5-10 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTranscript.tsx:32
- 19da03792b5-11 - ignored:false-positive - stable-component-for-optional-content - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTranscript.tsx:44
- 19da03792b5-12 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTree.tsx:25
- 19da03792b5-13 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionUsage.tsx:21
- 19da03792b5-14 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/ThreadStatusTag.tsx:25
- 19da03792b5-15 - ignored:intentional - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1
- 19da03792b5-16 - ignored:intentional - jsdoc-every-exported-api - packages/plugins/plugin-assistant/src/containers/index.ts:1
- 19da03792b5-17 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionInspector/AgentInspection.tsx:26
- 19da03792b5-18 - resolved - jsdoc-every-exported-api - packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionContext.tsx:34
- 19da03792b5-19 - ignored:false-positive - ref-collections-via-query - packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionContext.tsx:91
- 19da03792b5-20 - ignored:false-positive - stable-component-for-optional-content - packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionInspection.tsx:63
- 19da03792b5-21 - ignored:false-positive - stable-component-for-optional-content - packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionInspector.tsx:141
- 19da03792b5-22 - ignored:false-positive - no-trivial-wrappers-over-official-apis - packages/plugins/plugin-assistant/src/testing/session-threads.ts:35
- 19da03792b5-23 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81
- 19da03792b5-24 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:166
- 19da03792b5-25 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:135
- 19da03792b5-26 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:435

## Issues

# WARN 19da03792b5-1 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:1009`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 1009-1035 (`expect: a column opens for each of two threads`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-2 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 135-146 (`Surface.create({`, location confidence 0.65). Judged with added `package` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-3 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:72`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 72-85 (`const keptTrajectory = Atom.family(([feed, broker]: readonly [Feed.Feed, Serv...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-4 leaf-objects-render-as-cards `packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:196`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.81. The likeliest place is lines 196-207 (`<ContextRow`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-5 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:49`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 49-60 (`export const DataTable = ({ columns, rows, footer, testId }: DataTableProps) ...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-6 stable-component-for-optional-content `packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:49`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 49-60 (`export const DataTable = ({ columns, rows, footer, testId }: DataTableProps) ...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-7 jsdoc-every-exported-api `packages/plugins/plugin-assistant/src/components/SessionInspector/session-inspector.ts:57`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.93. The likeliest place is lines 57-69 (`export const selectionNodeId = (selection: InspectorSelection): string => {`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-8 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionEvents.tsx:27`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 27-38 (`export const SessionEvents = ({ events }: SessionEventsProps) => {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-9 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionState.tsx:29`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.91. The likeliest place is lines 29-40 (`export const SessionState = ({ state, events, processes }: SessionStateProps)...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-10 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTranscript.tsx:32`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.95. The likeliest place is lines 32-43 (`export const SessionTranscript = ({ view, thread, db, classNames }: SessionTr...`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-11 stable-component-for-optional-content `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTranscript.tsx:44`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 44-55 (`const objectImage = useMemo(() => objectCardWidget(db), [db]);`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-12 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTree.tsx:25`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 25-36 (`export const SessionTree = ({ root, selection, isOpen, onOpenChange, onSelect...`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-13 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionUsage.tsx:21`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 21-32 (`export const SessionUsage = ({ events }: SessionUsageProps) => {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-14 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/ThreadStatusTag.tsx:25`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.95. The likeliest place is lines 25-35 (`export const ThreadStatusTag = ({ kind, status }: ThreadStatusTagProps) => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 19da03792b5-15 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.90. The likeliest place is lines 1-29 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-16 jsdoc-every-exported-api `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.89. The likeliest place is lines 1-29 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-17 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionInspector/AgentInspection.tsx:26`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.83. The likeliest place is lines 26-37 (`export const AgentInspection = ({ agent, sessions }: AgentInspectionProps) => {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-18 jsdoc-every-exported-api `packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionContext.tsx:34`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.81. The likeliest place is lines 34-42 (`export type SessionContextProps = {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-19 ref-collections-via-query `packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionContext.tsx:91`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.84. The likeliest place is lines 91-102 (`columns={[{ label: t('inspector.kind.label') }, { label: t('inspector.uri.lab...`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-20 stable-component-for-optional-content `packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionInspection.tsx:63`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 63-76 (`export const SessionInspection = ({ trajectoryAtom, ...props }: SessionInspec...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-21 stable-component-for-optional-content `packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionInspector.tsx:141`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.81. The likeliest place is lines 141-152 (`<ScrollArea.Viewport>`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-22 no-trivial-wrappers-over-official-apis `packages/plugins/plugin-assistant/src/testing/session-threads.ts:35`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.83. The likeliest place is lines 35-40 (`const reply = (...blocks: ContentBlock.Any[]) => Message.make({ sender: 'assi...`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-23 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 81-92 (`export const createDevtoolsExtension = (appGraphAtom: Atom.Atom<AppCapabiliti...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-24 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:166`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.84. The likeliest place is lines 166-177 (`const handleRewind = useCallback((id: string) => onEvent?.({ type: 'rewind', ...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-25 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:135`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 135-146 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 19da03792b5-26 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:435`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.80. The likeliest place is lines 435-446 (`</div>`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `636c6966251acdc1b7db3ae3cd95ac676541d258`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 26 violations written to fragments, 289 uncertain, 1272 clean, 0 unanswered
- left for an agentic reviewer: 104 batch(es)

```text
requests: 654 (146 verdicts re-asked with context the model requested)
estimated input tokens: 4468069
billed input tokens: 4173902 (cost $0.1753)
measured chars per token: 3.21
```

The parts of the session inspector have no story of their own: the container's story mounts all of them on a seeded
space, and its play function selects each kind of row and every tab (5, 8, 9, 10, 12, 13, 14, 17). The lazy container
export keeps the form every other export of that barrel has (15, 16).
