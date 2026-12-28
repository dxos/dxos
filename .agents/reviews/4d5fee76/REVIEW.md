---
branch: HEAD
commit: 4d5fee76c3b320f24d118ae6f3e2bf59bd1c740c
base: 5a19b61dd8f525abc9fb124894aa378f59e2d688
mode: fast
createdAt: 2026-12-28T15:35:06.650Z
isFinalized: true
groups: 124
rules: [atom-lifetime-bound-to-owner, errors-extend-base-error, extract-non-rendering-logic-from-component, flat-layer-composition, inject-dependencies-via-constructor, leaf-objects-render-as-cards, log-fire-and-forget-rejections, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, reactive-state-via-atom-bridge, state-owned-once, story-for-new-ui-component, use-context-scoped-cancellation]
reviewId: 4d5fee76
---

_1 error(s), 23 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 4d5fee76-1 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.test.ts:138
- 4d5fee76-2 - resolved - no-sleep-in-test - packages/core/compute/assistant/src/session/AiContext.test.ts:834
- 4d5fee76-3 - ignored:intentional - atom-lifetime-bound-to-owner - packages/core/compute/assistant/src/session/AiContext.ts:220
- 4d5fee76-4 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.ts:220
- 4d5fee76-5 - ignored:false-positive - no-try-catch-in-effect-code - packages/core/compute/assistant/src/session/AiContext.ts:772
- 4d5fee76-6 - ignored:intentional - no-module-level-object-caches - packages/core/echo/echo-client/src/testing/echo-test-builder.ts:90
- 4d5fee76-7 - ignored:intentional - state-owned-once - packages/core/echo/echo-client/src/testing/echo-test-builder.ts:90
- 4d5fee76-8 - ignored:false-positive - inject-dependencies-via-constructor - packages/core/echo/echo-client/src/testing/echo-test-builder.ts:90
- 4d5fee76-9 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/echo/echo-client/src/testing/echo-test-builder.ts:308
- 4d5fee76-10 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:48
- 4d5fee76-11 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:612
- 4d5fee76-12 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:176
- 4d5fee76-13 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:516
- 4d5fee76-14 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:588
- 4d5fee76-15 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:617
- 4d5fee76-16 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:660
- 4d5fee76-17 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:708
- 4d5fee76-18 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- 4d5fee76-19 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- 4d5fee76-20 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/Chat/ChatErrorToast.tsx:25
- 4d5fee76-21 - ignored:intentional - reactive-state-via-atom-bridge - packages/plugins/plugin-assistant/src/components/Chat/ChatErrorToast.tsx:25
- 4d5fee76-22 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:226
- 4d5fee76-23 - ignored:false-positive - reactive-state-via-atom-bridge - packages/plugins/plugin-assistant/src/hooks/useMcpConnections.test.tsx:29
- 4d5fee76-24 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-assistant/src/hooks/useMcpConnections.ts:35

## Issues

# WARN 4d5fee76-1 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.test.ts:138`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.82. The likeliest place is lines 138-161 (`const opening = binder.open().then(`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-2 no-sleep-in-test `packages/core/compute/assistant/src/session/AiContext.test.ts:834`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.91. The likeliest place is lines 834-857 (`test('a holding binder that closes while a late target resolves stays empty',...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-3 atom-lifetime-bound-to-owner `packages/core/compute/assistant/src/session/AiContext.ts:220`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 220-243 (`export class Binder extends Resource {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-4 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.ts:220`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.85. The likeliest place is lines 220-243 (`export class Binder extends Resource {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-5 no-try-catch-in-effect-code `packages/core/compute/assistant/src/session/AiContext.ts:772`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 772-795 (`try {`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-6 no-module-level-object-caches `packages/core/echo/echo-client/src/testing/echo-test-builder.ts:90`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 90-97 (`const peers = new WeakMap<Database.Database, { db: DatabaseImpl; peer: EchoTe...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-7 state-owned-once `packages/core/echo/echo-client/src/testing/echo-test-builder.ts:90`

System One judges this a likely violation of `state-owned-once` (Track state on the record that owns it, not in a side-table), p=0.89. The likeliest place is lines 90-97 (`const peers = new WeakMap<Database.Database, { db: DatabaseImpl; peer: EchoTe...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-8 inject-dependencies-via-constructor `packages/core/echo/echo-client/src/testing/echo-test-builder.ts:90`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.86. The likeliest place is lines 90-97 (`const peers = new WeakMap<Database.Database, { db: DatabaseImpl; peer: EchoTe...`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-9 no-mixed-promise-effect-lifecycle `packages/core/echo/echo-client/src/testing/echo-test-builder.ts:308`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.87. The likeliest place is lines 308-319 (`async reload(): Promise<void> {`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-10 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:48`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.82. The likeliest place is lines 48-66 (`const Gate = Operation.make({`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-11 no-sleep-in-test `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:612`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.80. The likeliest place is lines 612-635 (`yield* awaitPromise(async () => {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 4d5fee76-12 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:176`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 176-190 (`export class AiUsageQuotaError extends Error {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-13 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:516`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 516-539 (`return this._conversation;`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-14 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:588`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.90. The likeliest place is lines 588-611 (`sendNow(id: string): Promise<void> {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-15 use-context-scoped-cancellation `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:617`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.84. The likeliest place is lines 617-628 (`await idle;`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-16 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:660`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 660-683 (`this.#registry.update(this.#withdrawn, (withdrawn) => new Set([...withdrawn, ...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-17 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:708`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 708-731 (`try {`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-18 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-19 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-20 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/Chat/ChatErrorToast.tsx:25`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.80. The likeliest place is lines 25-36 (`export const ChatErrorToast = ({ event, context }: ChatErrorToastProps) => {`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-21 reactive-state-via-atom-bridge `packages/plugins/plugin-assistant/src/components/Chat/ChatErrorToast.tsx:25`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.87. The likeliest place is lines 25-36 (`export const ChatErrorToast = ({ event, context }: ChatErrorToastProps) => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-22 leaf-objects-render-as-cards `packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:226`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.81. The likeliest place is lines 226-237 (`const ContextRow = ({ id, removeLabel, onRemove }: ContextRowProps) => {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-23 reactive-state-via-atom-bridge `packages/plugins/plugin-assistant/src/hooks/useMcpConnections.test.tsx:29`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.85. The likeliest place is lines 29-41 (`const { result, unmount } = renderHook(() => ({`, location confidence 0.63). Judged with added `test` context after a first pass of 0.16. This is a single-shot classifier: confirm against the rule before acting.

# WARN 4d5fee76-24 reactive-state-via-atom-bridge `packages/plugins/plugin-assistant/src/hooks/useMcpConnections.ts:35`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.88. The likeliest place is lines 35-44 (`const useBuiltinMcpServers = (db: Database.Database | undefined): Connection....`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5a19b61dd8f525abc9fb124894aa378f59e2d688`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 24 violations written to fragments, 437 uncertain, 281 clean, 0 unanswered
- left for an agentic reviewer: 108 batch(es)

```text
requests: 460 (282 verdicts re-asked with context the model requested)
estimated input tokens: 6047150
billed input tokens: 5892452 (cost $0.2475)
measured chars per token: 3.08
```
