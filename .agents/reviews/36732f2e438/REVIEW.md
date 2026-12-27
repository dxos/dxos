---
branch: HEAD
commit: 36732f2e438c739ce1353e39827cd23066ea6f7c
base: 32f7615e7f1cc47477815e36249533eccbda0996
mode: fast
createdAt: 2026-12-27T21:48:18.892Z
isFinalized: true
groups: 175
rules: [atom-lifetime-bound-to-owner, containers-share-core-hooks, errors-extend-base-error, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, log-fire-and-forget-rejections, minimal-precise-tests, named-durations-and-budgets, no-casts, no-hand-rolled-lists, no-layer-type-alias, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, retries-via-schedule-with-evidence, stable-component-for-optional-content, use-context-scoped-cancellation]
reviewId: 36732f2e438
---

_3 error(s), 21 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 36732f2e438-1 - ignored:false-positive - named-durations-and-budgets - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143
- 36732f2e438-2 - ignored:false-positive - minimal-precise-tests - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:167
- 36732f2e438-3 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/assistant/src/session/AiContext.ts:213
- 36732f2e438-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/session/AiContext.ts:381
- 36732f2e438-5 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.ts:381
- 36732f2e438-6 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/core/compute/assistant/src/session/AiContext.ts:405
- 36732f2e438-7 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:165
- 36732f2e438-8 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:369
- 36732f2e438-9 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561
- 36732f2e438-10 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:585
- 36732f2e438-11 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:753
- 36732f2e438-12 - resolved - no-sleep-in-test - packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.test.ts:39
- 36732f2e438-13 - resolved - no-layer-type-alias - packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:25
- 36732f2e438-14 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:61
- 36732f2e438-15 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:310
- 36732f2e438-16 - ignored:false-positive - event-handler-naming-convention - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:43
- 36732f2e438-17 - ignored:pre-existing - stable-component-for-optional-content - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:335
- 36732f2e438-18 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:479
- 36732f2e438-19 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.test.tsx:19
- 36732f2e438-20 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.tsx:172
- 36732f2e438-21 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512
- 36732f2e438-22 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608
- 36732f2e438-23 - ignored:pre-existing - no-hand-rolled-lists - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:817
- 36732f2e438-24 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841

## Issues

# WARN 36732f2e438-1 named-durations-and-budgets `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.84. The likeliest place is lines 143-154 (`const settled = (page: Page): Promise<void> =>`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-2 minimal-precise-tests `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:167`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.83. The likeliest place is lines 167-178 (`const openChat = async (page: Page, path: string, answer: string, timeout: nu...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-3 atom-lifetime-bound-to-owner `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.95. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-4 no-try-catch-in-effect-code `packages/core/compute/assistant/src/session/AiContext.ts:381`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 381-404 (`async sync(): Promise<void> {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-5 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.ts:381`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.86. The likeliest place is lines 381-404 (`async sync(): Promise<void> {`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-6 retries-via-schedule-with-evidence `packages/core/compute/assistant/src/session/AiContext.ts:405`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.82. The likeliest place is lines 405-428 (`const local = bindingWrites.get(this._feed.id) ?? 0;`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 36732f2e438-7 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:165`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 165-179 (`export class AiUsageQuotaError extends Error {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-8 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:369`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.92. The likeliest place is lines 369-392 (`public readonly streaming = Atom.make<boolean>((get) => get(this.#streaming)....`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-9 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.88. The likeliest place is lines 561-584 (`removePrompt(id: string): void {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-10 use-context-scoped-cancellation `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:585`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 585-608 (`}`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-11 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:753`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 753-776 (`submission?.reject(new PromptCancelledError());`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-12 no-sleep-in-test `packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.test.ts:39`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.96. The likeliest place is lines 39-50 (`const { messages } = registry.get(feedTrajectory(feed, broker));`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-13 no-layer-type-alias `packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:25`

System One judges this a likely violation of `no-layer-type-alias` (Write a Layer's type where it is used, never behind an alias), p=0.96. The likeliest place is lines 25-36 (`export const makeFeedTrajectory = (feed: Feed.Feed, store?: CheckpointStore):...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-14 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:61`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 61-74 (`const keptTrajectory = Atom.family(([feed, broker]: readonly [Feed.Feed, Serv...`, location confidence 0.52). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-15 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:310`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 310-318 (`const deliveryRows = new WeakMap<`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-16 event-handler-naming-convention `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:43`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 43-54 (`export const ToolWidget = ({ view, data, renderCallAspect, renderRunAspect, e...`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-17 stable-component-for-optional-content `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:335`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.81. The likeliest place is lines 335-346 (`if (single && !hasDetail(single)) {`, location confidence 0.74). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-18 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:479`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 479-490 (`const ToolSection = ({ label, data }: { label: string; data: unknown }) => (`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 36732f2e438-19 no-casts `packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.test.tsx:19`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 19-27 (`const mount = () => {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-20 extract-non-rendering-logic-from-component `packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.tsx:172`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.87. The likeliest place is lines 172-183 (`useEffect(() => {`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 36732f2e438-21 no-casts `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 512-535 (`}`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-22 containers-share-core-hooks `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.82. The likeliest place is lines 608-631 (`if (!viewport) {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-23 no-hand-rolled-lists `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:817`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.81. The likeliest place is lines 817-840 (`if (!message) {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 36732f2e438-24 no-styling-wrapper-divs `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.84. The likeliest place is lines 841-864 (`scrollbars={scrollbars}`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `32f7615e7f1cc47477815e36249533eccbda0996`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 24 violations written to fragments, 310 uncertain, 747 clean, 0 unanswered
- left for an agentic reviewer: 105 batch(es)

```text
requests: 473 (172 verdicts re-asked with context the model requested)
estimated input tokens: 5176571
billed input tokens: 4981264 (cost $0.2092)
measured chars per token: 3.12
```
