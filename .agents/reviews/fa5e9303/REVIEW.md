---
branch: HEAD
commit: fa5e93036f63267ac6dd95a4eb938612e86dcf92
base: 744f9ecd70cd95f16617244d316439688aed8e4f
mode: fast
createdAt: 2026-12-28T01:41:52.284Z
isFinalized: true
groups: 127
rules: [attribute-every-decision, declare-optional-services-with-noop-layers, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, jsdoc-every-exported-api, no-mixed-promise-effect-lifecycle, no-styling-wrapper-divs, no-try-catch-in-effect-code]
reviewId: fa5e9303
---

_1 error(s), 13 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- fa5e9303-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-code-mode/src/producer.ts:136
- fa5e9303-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- fa5e9303-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- fa5e9303-4 - ignored:false-positive - jsdoc-every-exported-api - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:49
- fa5e9303-5 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73
- fa5e9303-6 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:295
- fa5e9303-7 - ignored:pre-existing - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- fa5e9303-8 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:212
- fa5e9303-9 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- fa5e9303-10 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- fa5e9303-11 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- fa5e9303-12 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- fa5e9303-13 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:134
- fa5e9303-14 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:434

## Issues

# WARN fa5e9303-1 declare-optional-services-with-noop-layers `packages/core/compute/agent-code-mode/src/producer.ts:136`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.83. The likeliest place is lines 136-147 (`}),`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-3 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-4 jsdoc-every-exported-api `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:49`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.86. The likeliest place is lines 49-60 (`export const buildExtensions = (`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-5 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.93. The likeliest place is lines 73-84 (`} catch (error) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 295-306 (`yield* Effect.addFinalizer(() => harness.close.pipe(Effect.provide(closeServi...`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-7 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-8 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:212`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 212-233 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR fa5e9303-9 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-10 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-11 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-12 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 985-1002 (`date: 2026-10-21`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-13 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:134`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 134-145 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN fa5e9303-14 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:434`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.80. The likeliest place is lines 434-445 (`</div>`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `744f9ecd70cd95f16617244d316439688aed8e4f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 14 violations written to fragments, 453 uncertain, 249 clean, 0 unanswered
- left for an agentic reviewer: 108 batch(es)

```text
requests: 472 (257 verdicts re-asked with context the model requested)
estimated input tokens: 6097008
billed input tokens: 5845676 (cost $0.2455)
measured chars per token: 3.13
```
