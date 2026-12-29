---
branch: HEAD
commit: 565663fcea37f583d7d4411c7ab1bc10cefba2d8
base: 00c2c927cb4c0cadc410b0980c8af6de6acb56f2
mode: fast
createdAt: 2026-12-27T23:27:51.649Z
isFinalized: true
groups: 220
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, consistent-file-naming-within-folder, design-tokens-not-raw-spacing-sizing, errors-extend-base-error, flat-layer-composition, leaf-objects-render-as-cards, log-fire-and-forget-rejections, namespace-brand-key-prefixing, no-casts, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, retries-via-schedule-with-evidence, story-for-new-ui-component]
reviewId: 565663fcea
---

_2 error(s), 14 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 565663fcea-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- 565663fcea-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- 565663fcea-3 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:1009
- 565663fcea-4 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:134
- 565663fcea-5 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177
- 565663fcea-6 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:395
- 565663fcea-7 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:563
- 565663fcea-8 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:611
- 565663fcea-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:731
- 565663fcea-10 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-assistant/src/chat-model/trajectory-view.ts:128
- 565663fcea-11 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.stories.tsx:121
- 565663fcea-12 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.stories.tsx:144
- 565663fcea-13 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:195
- 565663fcea-14 - resolved - no-trivial-wrappers-over-official-apis - packages/plugins/plugin-assistant/src/components/ChatDetails/context-window.test.ts:18
- 565663fcea-15 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/ChatContext/ChatContext.tsx:14
- 565663fcea-16 - resolved - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1

## Issues

# WARN 565663fcea-1 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.54). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-2 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-3 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:1009`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 1009-1019 (`affects: [QA-3]`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-4 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:134`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 134-145 (`Surface.create({`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 565663fcea-5 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.95. The likeliest place is lines 177-191 (`export class AiUsageQuotaError extends Error {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-6 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:395`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.92. The likeliest place is lines 395-418 (`public readonly retryable = Atom.make<boolean>(false);`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-7 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:563`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 563-586 (`Effect.provide(this._conversation.getTools(), ToolExecutionServices.pipe(Laye...`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-8 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:611`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.89. The likeliest place is lines 611-634 (`this.#outbox.remove(id);`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-9 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:731`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 731-754 (`async request(requestProp: ChatRequest, submission?: PromptSubmission): Promi...`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-10 retries-via-schedule-with-evidence `packages/plugins/plugin-assistant/src/chat-model/trajectory-view.ts:128`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.80. The likeliest place is lines 128-139 (`export const loadViewBase = Effect.fnUntraced(function* (`, location confidence 0.83). Judged with added `pr` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-11 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.stories.tsx:121`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.87. The likeliest place is lines 121-132 (`const meta = {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-12 consistent-file-naming-within-folder `packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.stories.tsx:144`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.85. The likeliest place is lines 144-148 (`export const Default: Story = {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-13 leaf-objects-render-as-cards `packages/plugins/plugin-assistant/src/components/ChatDetails/ChatDetails.tsx:195`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.81. The likeliest place is lines 195-206 (`<ContextRow`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-14 no-trivial-wrappers-over-official-apis `packages/plugins/plugin-assistant/src/components/ChatDetails/context-window.test.ts:18`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.84. The likeliest place is lines 18-25 (`const call = (input: string): ContentBlock.Any => ({`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 565663fcea-15 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/ChatContext/ChatContext.tsx:14`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 14-20 (`export const ChatContext = (props: ChatContextProps) => {`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 565663fcea-16 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.81. The likeliest place is lines 1-26 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Notes

- 565663fcea-15: `ChatContext` only resolves capabilities for `ChatContextPanel`; the changed rendering has its story in `ContextWindowGraphic`.

### System One pass

- model: jev-latest
- base for context: `00c2c927cb4c0cadc410b0980c8af6de6acb56f2`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 16 violations written to fragments, 273 uncertain, 1108 clean, 0 unanswered
- left for an agentic reviewer: 113 batch(es)

```text
requests: 592 (177 verdicts re-asked with context the model requested)
estimated input tokens: 4880823
billed input tokens: 4593840 (cost $0.1929)
measured chars per token: 3.19
```
