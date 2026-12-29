---
branch: dm/warm-chat-open
commit: c0915d1709d09ca625ac08c09d881ed0f4c8f6bd
base: 32f7615e7f1cc47477815e36249533eccbda0996
mode: fast
createdAt: 2026-12-27T22:38:19.266Z
isFinalized: true
groups: 178
rules: [atom-lifetime-bound-to-owner, containers-share-core-hooks, errors-extend-base-error, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, log-fire-and-forget-rejections, minimal-precise-tests, named-durations-and-budgets, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, stable-component-for-optional-content, structured-logging-not-console, use-context-scoped-cancellation]
reviewId: c0915d1709
---

_3 error(s), 20 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- c0915d1709-1 - ignored:false-positive - named-durations-and-budgets - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143
- c0915d1709-2 - ignored:false-positive - minimal-precise-tests - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:167
- c0915d1709-3 - ignored:false-positive - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.test.ts:136
- c0915d1709-4 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/assistant/src/session/AiContext.ts:213
- c0915d1709-5 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.ts:333
- c0915d1709-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/session/AiContext.ts:405
- c0915d1709-7 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43
- c0915d1709-8 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:165
- c0915d1709-9 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:369
- c0915d1709-10 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561
- c0915d1709-11 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:585
- c0915d1709-12 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:753
- c0915d1709-13 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:64
- c0915d1709-14 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:310
- c0915d1709-15 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-assistant/src/hooks/useDebug.ts:28
- c0915d1709-16 - ignored:false-positive - event-handler-naming-convention - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:43
- c0915d1709-17 - ignored:pre-existing - stable-component-for-optional-content - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:335
- c0915d1709-18 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:479
- c0915d1709-19 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.test.tsx:19
- c0915d1709-20 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.tsx:172
- c0915d1709-21 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512
- c0915d1709-22 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608
- c0915d1709-23 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841

## Issues

# WARN c0915d1709-1 named-durations-and-budgets `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.83. The likeliest place is lines 143-154 (`const settled = (page: Page): Promise<void> =>`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-2 minimal-precise-tests `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:167`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.83. The likeliest place is lines 167-178 (`const openChat = async (page: Page, path: string, answer: string, timeout: nu...`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-3 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.test.ts:136`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 136-147 (`const opening = binder.open().then(`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-4 atom-lifetime-bound-to-owner `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.95. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-5 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.ts:333`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.85. The likeliest place is lines 333-356 (`async whenRead(): Promise<void> {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-6 no-try-catch-in-effect-code `packages/core/compute/assistant/src/session/AiContext.ts:405`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 405-428 (`log.warn('bindings sync failed; keeping the current bindings', { error });`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-7 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.84. The likeliest place is lines 43-61 (`const Gate = Operation.make({`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c0915d1709-8 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:165`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.95. The likeliest place is lines 165-179 (`export class AiUsageQuotaError extends Error {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-9 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:369`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.92. The likeliest place is lines 369-392 (`public readonly streaming = Atom.make<boolean>((get) => get(this.#streaming)....`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-10 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.88. The likeliest place is lines 561-584 (`removePrompt(id: string): void {`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-11 use-context-scoped-cancellation `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:585`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 585-608 (`}`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-12 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:753`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 753-776 (`submission?.reject(new PromptCancelledError());`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-13 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/feed-trajectory.ts:64`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 64-77 (`const keptTrajectory = Atom.family(([feed, broker]: readonly [Feed.Feed, Serv...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-14 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:310`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 310-318 (`const deliveryRows = new WeakMap<`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-15 structured-logging-not-console `packages/plugins/plugin-assistant/src/hooks/useDebug.ts:28`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 28-39 (`try {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-16 event-handler-naming-convention `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:43`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.84. The likeliest place is lines 43-54 (`export const ToolWidget = ({ view, data, renderCallAspect, renderRunAspect, e...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-17 stable-component-for-optional-content `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:335`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 335-346 (`if (single && !hasDetail(single)) {`, location confidence 0.76). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-18 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:479`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 479-490 (`const ToolSection = ({ label, data }: { label: string; data: unknown }) => (`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c0915d1709-19 no-casts `packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.test.tsx:19`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 19-27 (`const mount = () => {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-20 extract-non-rendering-logic-from-component `packages/ui/react-ui-feed/src/components/Block/MarkdownBlock.tsx:172`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.88. The likeliest place is lines 172-183 (`useEffect(() => {`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c0915d1709-21 no-casts `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 512-535 (`}`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-22 containers-share-core-hooks `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.83. The likeliest place is lines 608-631 (`if (!viewport) {`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN c0915d1709-23 no-styling-wrapper-divs `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.85. The likeliest place is lines 841-864 (`scrollbars={scrollbars}`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `32f7615e7f1cc47477815e36249533eccbda0996`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 23 violations written to fragments, 358 uncertain, 948 clean, 0 unanswered
- left for an agentic reviewer: 112 batch(es)

```text
requests: 573 (212 verdicts re-asked with context the model requested)
estimated input tokens: 6295049
billed input tokens: 6005557 (cost $0.2522)
measured chars per token: 3.14
```
