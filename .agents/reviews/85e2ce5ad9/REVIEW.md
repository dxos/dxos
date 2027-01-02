---
branch: HEAD
commit: 85e2ce5ad97925497290e65d9aac2eb101834cef
base: 2f0357c9e497df076f91941f585e0f730f68c5de
mode: fast
createdAt: 2026-12-29T12:11:41.009Z
isFinalized: true
groups: 170
rules: [attribute-every-decision, bounded-live-state, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, errors-extend-base-error, flat-layer-composition, inject-dependencies-via-constructor, machine-written-prompt-text-is-synthetic, namespace-brand-key-prefixing, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-try-catch-in-effect-code, operations-resolve-database-from-service, options-object-with-defaults, test-asserts-real-behavior]
reviewId: 85e2ce5ad9
---

_5 error(s), 23 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 85e2ce5ad9-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:184
- 85e2ce5ad9-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:466
- 85e2ce5ad9-3 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-code-mode/src/summary-facts.test.ts:127
- 85e2ce5ad9-4 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:46
- 85e2ce5ad9-5 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:62
- 85e2ce5ad9-6 - ignored:pre-existing - test-asserts-real-behavior - packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:73
- 85e2ce5ad9-7 - ignored:pre-existing - machine-written-prompt-text-is-synthetic - packages/core/compute/ai/src/AiPreprocessor.ts:66
- 85e2ce5ad9-8 - ignored:intentional - no-module-level-object-caches - packages/core/compute/ai/src/AiPreprocessor.ts:163
- 85e2ce5ad9-9 - ignored:false-positive - error-messages-carry-context - packages/core/compute/ai/src/AiPreprocessor.ts:372
- 85e2ce5ad9-10 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/AiPreprocessor.ts:407
- 85e2ce5ad9-11 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiPreprocessor.ts:813
- 85e2ce5ad9-12 - ignored:false-positive - flat-layer-composition - packages/core/compute/ai/src/AiSummarizer.test.ts:50
- 85e2ce5ad9-13 - ignored:false-positive - errors-extend-base-error - packages/core/compute/ai/src/errors.ts:8
- 85e2ce5ad9-14 - ignored:false-positive - namespace-brand-key-prefixing - packages/core/compute/ai/src/errors.ts:8
- 85e2ce5ad9-15 - ignored:pre-existing - consistent-private-field-convention - packages/core/compute/assistant/src/request/AiRequest.ts:194
- 85e2ce5ad9-16 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:578
- 85e2ce5ad9-17 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:674
- 85e2ce5ad9-18 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:774
- 85e2ce5ad9-19 - ignored:false-positive - options-object-with-defaults - packages/core/compute/assistant/src/request/compaction.ts:66
- 85e2ce5ad9-20 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 85e2ce5ad9-21 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:170
- 85e2ce5ad9-22 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:194
- 85e2ce5ad9-23 - ignored:false-positive - operations-resolve-database-from-service - packages/core/compute/assistant/src/session/TrajectoryStore.ts:161
- 85e2ce5ad9-24 - ignored:false-positive - inject-dependencies-via-constructor - packages/core/compute/assistant/src/session/TrajectoryStore.ts:161
- 85e2ce5ad9-25 - ignored:intentional - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:571
- 85e2ce5ad9-26 - ignored:pre-existing - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:665
- 85e2ce5ad9-27 - ignored:pre-existing - bounded-live-state - packages/core/compute/compute/src/trajectory/Reducer.ts:608
- 85e2ce5ad9-28 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/compute/src/trajectory/Trajectory.ts:420

## Issues

# WARN 85e2ce5ad9-1 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:184`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 184-195 (`afterSummary: params.notes ? params.notes('compacted').pipe(Effect.provide(ru...`, location confidence 0.40). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-2 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:466`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 466-478 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-3 flat-layer-composition `packages/core/compute/agent-code-mode/src/summary-facts.test.ts:127`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 127-140 (`const liveModel = AiService.languageModel('com.google.model.gemini-4-carbon.d...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-4 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:46`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 46-57 (`const toolkitLayer = TestToolkit.toLayer({`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-5 flat-layer-composition `packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:62`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 62-72 (`const TestLayer = Layer.empty.pipe(`, location confidence 0.54). Judged with added `importers` context after a first pass of 0.66. This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-6 test-asserts-real-behavior `packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:73`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.88. The likeliest place is lines 73-84 (`describe('AiRequest.Request', { tags: ['model-fixture'] }, () => {`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-7 machine-written-prompt-text-is-synthetic `packages/core/compute/ai/src/AiPreprocessor.ts:66`

System One judges this a likely violation of `machine-written-prompt-text-is-synthetic` (Text the reader did not write goes into a conversation as synthetic), p=0.80. The likeliest place is lines 66-89 (`case 'user': {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-8 no-module-level-object-caches `packages/core/compute/ai/src/AiPreprocessor.ts:163`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.91. The likeliest place is lines 163-194 (`export const estimateMessages = (messages: readonly Message.Message[]): numbe...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-9 error-messages-carry-context `packages/core/compute/ai/src/AiPreprocessor.ts:372`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 372-388 (`const unwrapFileBase64Data = (url: string): Effect.Effect<string, PromptPrepr...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-10 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/AiPreprocessor.ts:407`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 407-430 (`const contentBlockToUserMessagePart = (`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 85e2ce5ad9-11 no-casts `packages/core/compute/ai/src/AiPreprocessor.ts:813`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 813-836 (`const next = processUserOrAssistantPart(part);`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-12 flat-layer-composition `packages/core/compute/ai/src/AiSummarizer.test.ts:50`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 50-61 (`message('user', `FIRST ${'word '.repeat(20_000)}LAST`),`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 85e2ce5ad9-13 errors-extend-base-error `packages/core/compute/ai/src/errors.ts:8`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.87. The likeliest place is lines 8-12 (`export class PromptPreprocessingError extends BaseError.extend(`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-14 namespace-brand-key-prefixing `packages/core/compute/ai/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.88. The likeliest place is lines 8-12 (`export class PromptPreprocessingError extends BaseError.extend(`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-15 consistent-private-field-convention `packages/core/compute/assistant/src/request/AiRequest.ts:194`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.81. The likeliest place is lines 194-217 (`export class Request {`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 85e2ce5ad9-16 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:578`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 578-601 (`let emitted = false;`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-17 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:674`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.82. The likeliest place is lines 674-697 (`toolkit: opaqueToolkit,`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-18 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:774`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 774-797 (`const enrichToolCallBlock = (`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-19 options-object-with-defaults `packages/core/compute/assistant/src/request/compaction.ts:66`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.82. The likeliest place is lines 66-77 (`export const planCompaction = (`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 85e2ce5ad9-20 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-21 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:170`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.91. The likeliest place is lines 170-181 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-22 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:194`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 194-205 (`return ToolExecutionServices.pipe(`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-23 operations-resolve-database-from-service `packages/core/compute/assistant/src/session/TrajectoryStore.ts:161`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 161-180 (`const compactionLock = (feed: Feed.Feed, db: object): Semaphore.Semaphore => {`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-24 inject-dependencies-via-constructor `packages/core/compute/assistant/src/session/TrajectoryStore.ts:161`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.81. The likeliest place is lines 161-180 (`const compactionLock = (feed: Feed.Feed, db: object): Semaphore.Semaphore => {`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-25 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:571`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 571-587 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-26 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:665`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 665-677 (`option for the per-turn status line.`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 85e2ce5ad9-27 bounded-live-state `packages/core/compute/compute/src/trajectory/Reducer.ts:608`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.82. The likeliest place is lines 608-630 (`const grow = (entries: readonly PromptEntry[], entry: PromptEntry): readonly ...`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 85e2ce5ad9-28 no-module-level-object-caches `packages/core/compute/compute/src/trajectory/Trajectory.ts:420`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 420-425 (`const threads = new WeakMap<Event, ThreadId>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `2f0357c9e497df076f91941f585e0f730f68c5de`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 28 violations written to fragments, 306 uncertain, 832 clean, 0 unanswered
- left for an agentic reviewer: 100 batch(es)

```text
requests: 505 (185 verdicts re-asked with context the model requested)
estimated input tokens: 6300943
billed input tokens: 6061507 (cost $0.2546)
measured chars per token: 3.12
```
