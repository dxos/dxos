---
branch: HEAD
commit: d5fc1759cfb56333373445a7a0449b3702d16f76
base: 636c6966251
mode: fast
createdAt: 2026-12-30T13:57:01.754Z
isFinalized: true
groups: 279
rules: [attribute-every-decision, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, flat-layer-composition, jsdoc-every-exported-api, leaf-objects-render-as-cards, namespace-brand-key-prefixing, no-casts, no-mixed-promise-effect-lifecycle, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, reactive-state-via-atom-bridge, ref-collections-via-query, stable-component-for-optional-content, story-for-new-ui-component]
reviewId: d5fc1759cfb
---

_2 error(s), 30 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d5fc1759cfb-1 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:1033
- d5fc1759cfb-2 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135
- d5fc1759cfb-3 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:72
- d5fc1759cfb-4 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:196
- d5fc1759cfb-5 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:61
- d5fc1759cfb-6 - ignored:false-positive - stable-component-for-optional-content - packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:61
- d5fc1759cfb-7 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/InspectedObject.tsx:23
- d5fc1759cfb-8 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionEvents.tsx:27
- d5fc1759cfb-9 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionState.tsx:29
- d5fc1759cfb-10 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTranscript.tsx:32
- d5fc1759cfb-11 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTree.tsx:37
- d5fc1759cfb-12 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/SessionUsage.tsx:21
- d5fc1759cfb-13 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/SessionInspector/ThreadStatusTag.tsx:28
- d5fc1759cfb-14 - ignored:intentional - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1
- d5fc1759cfb-15 - ignored:intentional - jsdoc-every-exported-api - packages/plugins/plugin-assistant/src/containers/index.ts:1
- d5fc1759cfb-16 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionInspector/AgentInspection.tsx:27
- d5fc1759cfb-17 - ignored:false-positive - ref-collections-via-query - packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionContext.tsx:94
- d5fc1759cfb-18 - ignored:false-positive - stable-component-for-optional-content - packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionInspector.tsx:141
- d5fc1759cfb-19 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-assistant/src/hooks/useContextBinder.ts:30
- d5fc1759cfb-20 - ignored:false-positive - no-trivial-wrappers-over-official-apis - packages/plugins/plugin-assistant/src/testing/session-threads.ts:35
- d5fc1759cfb-21 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81
- d5fc1759cfb-22 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-devtools/src/capabilities/DevtoolsSurfaces.stories.tsx:41
- d5fc1759cfb-23 - ignored:pre-existing - no-casts - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:95
- d5fc1759cfb-24 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:191
- d5fc1759cfb-25 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:238
- d5fc1759cfb-26 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:179
- d5fc1759cfb-27 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:135
- d5fc1759cfb-28 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:435
- d5fc1759cfb-29 - ignored:pre-existing - stable-component-for-optional-content - packages/ui/react-ui-assistant/src/widgets/RequestWidget.tsx:33
- d5fc1759cfb-30 - ignored:pre-existing - jsdoc-every-exported-api - packages/ui/react-ui-assistant/src/widgets/SelectWidget.ts:14
- d5fc1759cfb-31 - ignored:false-positive - jsdoc-every-exported-api - packages/ui/react-ui-assistant/src/widgets/submit-button.ts:12
- d5fc1759cfb-32 - ignored:pre-existing - jsdoc-every-exported-api - packages/ui/react-ui-assistant/src/widgets/SuggestionWidget.ts:14

## Issues

# WARN d5fc1759cfb-1 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:1033`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 1033-1054 (`````, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-2 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.83. The likeliest place is lines 135-146 (`Surface.create({`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-3 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:72`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 72-85 (`const keptTrajectory = Atom.family(([feed, broker]: readonly [Feed.Feed, Serv...`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-4 leaf-objects-render-as-cards `packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:196`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.83. The likeliest place is lines 196-207 (`<ContextRow`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-5 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:61`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 61-72 (`export const DataTable = ({ columns, rows, footer, testId }: DataTableProps) ...`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-6 stable-component-for-optional-content `packages/plugins/plugin-assistant/src/components/SessionInspector/DataTable.tsx:61`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 61-72 (`export const DataTable = ({ columns, rows, footer, testId }: DataTableProps) ...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-7 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/InspectedObject.tsx:23`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 23-34 (`export const InspectedObject = ({ db, eid, label }: InspectedObjectProps) => {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-8 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionEvents.tsx:27`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 27-38 (`export const SessionEvents = ({ events }: SessionEventsProps) => {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-9 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionState.tsx:29`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 29-40 (`export const SessionState = ({ state, events, processes }: SessionStateProps)...`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-10 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTranscript.tsx:32`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.94. The likeliest place is lines 32-43 (`export const SessionTranscript = ({ view, thread, db, classNames }: SessionTr...`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-11 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionTree.tsx:37`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 37-48 (`export const SessionTree = ({ root, selection, isOpen, onOpenChange, onSelect...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-12 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/SessionUsage.tsx:21`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 21-32 (`export const SessionUsage = ({ events }: SessionUsageProps) => {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-13 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/SessionInspector/ThreadStatusTag.tsx:28`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.95. The likeliest place is lines 28-38 (`export const ThreadStatusTag = ({ status }: ThreadStatusTagProps) => {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d5fc1759cfb-14 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.88. The likeliest place is lines 1-29 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-15 jsdoc-every-exported-api `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.83. The likeliest place is lines 1-29 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-16 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionInspector/AgentInspection.tsx:27`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.83. The likeliest place is lines 27-38 (`export const AgentInspection = ({ agent, sessions }: AgentInspectionProps) => {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-17 ref-collections-via-query `packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionContext.tsx:94`

System One judges this a likely violation of `ref-collections-via-query` (List, count, or walk referenced objects through a query or Database.load, not by reading the ref array), p=0.86. The likeliest place is lines 94-105 (`columns={[{ label: t('inspector.kind.label') }, { label: t('inspector.uri.lab...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-18 stable-component-for-optional-content `packages/plugins/plugin-assistant/src/containers/SessionInspector/SessionInspector.tsx:141`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 141-152 (`<ScrollArea.Viewport>`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-19 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-assistant/src/hooks/useContextBinder.ts:30`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.84. The likeliest place is lines 30-41 (`}`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-20 no-trivial-wrappers-over-official-apis `packages/plugins/plugin-assistant/src/testing/session-threads.ts:35`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.83. The likeliest place is lines 35-40 (`const reply = (...blocks: ContentBlock.Any[]) => Message.make({ sender: 'assi...`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-21 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 81-92 (`export const createDevtoolsExtension = (appGraphAtom: Atom.Atom<AppCapabiliti...`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-22 no-styling-wrapper-divs `packages/plugins/plugin-devtools/src/capabilities/DevtoolsSurfaces.stories.tsx:41`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 41-52 (`const DefaultStory = () => {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d5fc1759cfb-23 no-casts `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:95`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 95-118 (`model.patch(reply.id, { ...reply, blocks } as Message.Message);`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-24 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:191`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.82. The likeliest place is lines 191-214 (`const PromptInput = ({`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-25 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:238`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 238-264 (`[model, count],`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-26 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:179`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.83. The likeliest place is lines 179-190 (`const [streaming, setStreaming] = useState(!!model.streamingId);`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-27 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:135`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 135-146 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-28 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:435`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.80. The likeliest place is lines 435-446 (`</div>`, location confidence 0.34). Judged with added `imports, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-29 stable-component-for-optional-content `packages/ui/react-ui-assistant/src/widgets/RequestWidget.tsx:33`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 33-44 (`export const RequestWidget = ({ children, message, readOnly }: RequestWidgetP...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-30 jsdoc-every-exported-api `packages/ui/react-ui-assistant/src/widgets/SelectWidget.ts:14`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.84. The likeliest place is lines 14-25 (`export class SelectWidget extends WidgetType {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-31 jsdoc-every-exported-api `packages/ui/react-ui-assistant/src/widgets/submit-button.ts:12`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.87. The likeliest place is lines 12-26 (`export const submitButton = (value: string, { icon, disabled }: { icon?: stri...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d5fc1759cfb-32 jsdoc-every-exported-api `packages/ui/react-ui-assistant/src/widgets/SuggestionWidget.ts:14`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.89. The likeliest place is lines 14-25 (`export class SuggestionWidget extends WidgetType {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `636c6966251`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 32 violations written to fragments, 328 uncertain, 1646 clean, 0 unanswered
- left for an agentic reviewer: 107 batch(es)

```text
requests: 820 (177 verdicts re-asked with context the model requested)
estimated input tokens: 5671701
billed input tokens: 5311421 (cost $0.2231)
measured chars per token: 3.20
```

The parts of the session inspector have no story of their own: the container's story mounts all of them on a seeded
space, and its play function selects each kind of row and every tab (5, 7-13, 16). The lazy container export keeps the
form every other export of that barrel has (14, 15). The button helper has JSDoc (31). The story's wrapper divs are now
a `Panel` (22).
