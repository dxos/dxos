---
branch: dm/keen-hopper-j7k0fy
commit: 16780f022fff76f95cc0b0ddbc2a9995213dd9f5
base: 1b4efd0e1ba9d3f0501e9b0b3840d78b58359860
mode: fast
createdAt: 2026-12-16T18:59:36.353Z
isFinalized: true
groups: 191
rules: [consistent-file-naming-within-folder, effect-fn-not-hand-wrapped-gen, flat-layer-composition, inject-dependencies-via-constructor, log-fire-and-forget-rejections, no-styling-wrapper-divs, no-try-catch-in-effect-code, stable-component-for-optional-content, structured-logging-not-console, use-context-scoped-cancellation]
reviewId: 16780f02
---

_0 error(s), 11 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 16780f02-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant-toolkit/src/operations/run-instructions.ts:224
- 16780f02-2 - ignored:out-of-scope - structured-logging-not-console - packages/core/compute/plugin-builder/src/bin/check-release.ts:51
- 16780f02-3 - ignored:out-of-scope - structured-logging-not-console - packages/core/compute/plugin-builder/src/bin/publish-release.ts:86
- 16780f02-4 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-calls/src/components/Participant/ParticipantAvatar.tsx:21
- 16780f02-5 - ignored:pre-existing - consistent-file-naming-within-folder - packages/plugins/plugin-canvas/src/samples/architecture/Template.stories.tsx:129
- 16780f02-6 - resolved - log-fire-and-forget-rejections - packages/stories/stories-meeting/src/stories/product-demo/support/edge-discord.ts:142
- 16780f02-7 - ignored:intentional - use-context-scoped-cancellation - packages/stories/stories-meeting/src/stories/product-demo/support/edge-discord.ts:142
- 16780f02-8 - ignored:false-positive - inject-dependencies-via-constructor - packages/stories/stories-meeting/src/stories/product-demo/support/jobs.ts:86
- 16780f02-9 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/stories/stories-meeting/src/stories/product-demo/support/seed.ts:173
- 16780f02-10 - ignored:intentional - stable-component-for-optional-content - packages/stories/stories-meeting/src/stories/product-demo/support/SupportPanels.tsx:248
- 16780f02-11 - ignored:pre-existing - no-try-catch-in-effect-code - packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:242

## Issues

# WARN 16780f02-1 flat-layer-composition `packages/core/compute/assistant-toolkit/src/operations/run-instructions.ts:224`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 224-235 (`const ToolExecutionService = ({ feed }: ToolExecutionServiceOptions) =>`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-2 structured-logging-not-console `packages/core/compute/plugin-builder/src/bin/check-release.ts:51`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.87. The likeliest place is lines 51-54 (`console.error(error);`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-3 structured-logging-not-console `packages/core/compute/plugin-builder/src/bin/publish-release.ts:86`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 86-97 (`console.error(`✗ ${bundleDir} not published: no checked bundle (its check-edg...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-4 no-styling-wrapper-divs `packages/plugins/plugin-calls/src/components/Participant/ParticipantAvatar.tsx:21`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 21-32 (`export const ParticipantAvatar = ({ identityKey, hue, emoji, name }: Particip...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-5 consistent-file-naming-within-folder `packages/plugins/plugin-canvas/src/samples/architecture/Template.stories.tsx:129`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 129-134 (`export const Default: Story = {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-6 log-fire-and-forget-rejections `packages/stories/stories-meeting/src/stories/product-demo/support/edge-discord.ts:142`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.98. The likeliest place is lines 142-153 (`status: () => status,`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-7 use-context-scoped-cancellation `packages/stories/stories-meeting/src/stories/product-demo/support/edge-discord.ts:142`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.85. The likeliest place is lines 142-153 (`status: () => status,`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-8 inject-dependencies-via-constructor `packages/stories/stories-meeting/src/stories/product-demo/support/jobs.ts:86`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.80. The likeliest place is lines 86-97 (`const draftReply =`, location confidence 0.38). Judged with added `diff, importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-9 effect-fn-not-hand-wrapped-gen `packages/stories/stories-meeting/src/stories/product-demo/support/seed.ts:173`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 173-190 (`const makeDefinition = () => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-10 stable-component-for-optional-content `packages/stories/stories-meeting/src/stories/product-demo/support/SupportPanels.tsx:248`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.91. The likeliest place is lines 248-259 (`? { object: discordChat, component: ChatArticle }`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 16780f02-11 no-try-catch-in-effect-code `packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:242`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 242-253 (`await call.start(scene).catch(async (error) => {`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1b4efd0e1ba9d3f0501e9b0b3840d78b58359860`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 11 violations written to fragments, 266 uncertain, 1049 clean, 0 unanswered
- left for an agentic reviewer: 110 batch(es)

```text
requests: 544 (134 verdicts re-asked with context the model requested)
estimated input tokens: 4268907
billed input tokens: 3953805 (cost $0.1661)
measured chars per token: 3.24
```
