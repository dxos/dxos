---
branch: HEAD
commit: a9b63d2618b35eaafe6ebed2b692b7f123d48123
base: 815ea4833142b1fbfb6e72a9a50ddb534790fcc9
mode: fast
createdAt: 2026-12-30T14:41:55.480Z
isFinalized: true
groups: 179
rules: [attribute-every-decision, declare-optional-services-with-noop-layers, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, jsdoc-every-exported-api, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, test-real-scenario-not-narrower-proxy]
reviewId: a9b63d26
---

_1 error(s), 17 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a9b63d26-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-code-mode/src/producer.ts:124
- a9b63d26-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- a9b63d26-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- a9b63d26-4 - ignored:false-positive - jsdoc-every-exported-api - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:52
- a9b63d26-5 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:76
- a9b63d26-6 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:39
- a9b63d26-7 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:295
- a9b63d26-8 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:59
- a9b63d26-9 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:363
- a9b63d26-10 - ignored:pre-existing - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:737
- a9b63d26-11 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:212
- a9b63d26-12 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- a9b63d26-13 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- a9b63d26-14 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- a9b63d26-15 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:30
- a9b63d26-16 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:572
- a9b63d26-17 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:134
- a9b63d26-18 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:434

## Issues

# WARN a9b63d26-1 declare-optional-services-with-noop-layers `packages/core/compute/agent-code-mode/src/producer.ts:124`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 124-135 (`const dialect = options.dialect ?? sandbox.defaultDialect ?? EffectDialect;`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.54). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-3 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-4 jsdoc-every-exported-api `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:52`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.94. The likeliest place is lines 52-63 (`export const buildExtensions = (`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-5 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:76`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 76-87 (`return route.call(extension, entry);`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-6 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:39`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 39-50 (`const makeHarness = Effect.fnUntraced(function* ({`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-7 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 295-306 (`yield* Effect.addFinalizer(() => harness.close.pipe(Effect.provide(closeServi...`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-8 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:59`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 59-70 (`const layer = (extensions: ExtensionOptions, script: Turn[] | ScriptedLanguag...`, location confidence 0.65). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-9 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/steps-scripted.test.ts:363`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 363-374 (`'a change of a task while its session runs has the date in its log, or the ti...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-10 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:737`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 737-748 (`- `Host.setAlarm` and `Host.complete`: closer to the code as it is, but the l...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-11 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:212`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 212-233 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a9b63d26-12 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-13 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-14 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-15 per-test-mutable-fixtures `packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:30`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.80. The likeliest place is lines 30-33 (`const TestLayer = TestDatabaseLayer({`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-16 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:572`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 572-589 (`const entryMessages = new WeakMap<Reducer.PromptEntry, Message.Message>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-17 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:134`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 134-145 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN a9b63d26-18 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:434`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.81. The likeliest place is lines 434-445 (`</div>`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `815ea4833142b1fbfb6e72a9a50ddb534790fcc9`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 18 violations written to fragments, 580 uncertain, 327 clean, 0 unanswered
- left for an agentic reviewer: 126 batch(es)

```text
requests: 582 (355 verdicts re-asked with context the model requested)
estimated input tokens: 7736821
billed input tokens: 7443831 (cost $0.3126)
measured chars per token: 3.12
```
