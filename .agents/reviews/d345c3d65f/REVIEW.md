---
branch: HEAD
commit: d345c3d65ff4911ebcbc3add5b62387b5c3c72db
base: d0dc18137c5868da6c12524ffbd39679269b978e
mode: fast
createdAt: 2026-12-27T23:35:29.841Z
isFinalized: true
groups: 163
rules: [attribute-every-decision, bounded-live-state, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, errors-extend-base-error, flat-layer-composition, inject-dependencies-via-constructor, namespace-brand-key-prefixing, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, test-asserts-real-behavior]
reviewId: d345c3d65f
---

_5 error(s), 19 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d345c3d65f-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:466
- d345c3d65f-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:46
- d345c3d65f-3 - ignored:pre-existing - test-asserts-real-behavior - packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:73
- d345c3d65f-4 - ignored:intentional - no-module-level-object-caches - packages/core/compute/ai/src/AiPreprocessor.ts:172
- d345c3d65f-5 - ignored:false-positive - error-messages-carry-context - packages/core/compute/ai/src/AiPreprocessor.ts:335
- d345c3d65f-6 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiPreprocessor.ts:848
- d345c3d65f-7 - ignored:false-positive - flat-layer-composition - packages/core/compute/ai/src/AiSummarizer.test.ts:50
- d345c3d65f-8 - resolved - per-test-mutable-fixtures - packages/core/compute/ai/src/AiSummarizer.test.ts:50
- d345c3d65f-9 - ignored:false-positive - errors-extend-base-error - packages/core/compute/ai/src/errors.ts:8
- d345c3d65f-10 - ignored:false-positive - namespace-brand-key-prefixing - packages/core/compute/ai/src/errors.ts:8
- d345c3d65f-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:364
- d345c3d65f-12 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- d345c3d65f-13 - ignored:pre-existing - consistent-private-field-convention - packages/core/compute/assistant/src/request/AiRequest.ts:212
- d345c3d65f-14 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:572
- d345c3d65f-15 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:668
- d345c3d65f-16 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:783
- d345c3d65f-17 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- d345c3d65f-18 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:170
- d345c3d65f-19 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:194
- d345c3d65f-20 - ignored:false-positive - operations-resolve-database-from-service - packages/core/compute/assistant/src/session/TrajectoryStore.ts:161
- d345c3d65f-21 - ignored:false-positive - inject-dependencies-via-constructor - packages/core/compute/assistant/src/session/TrajectoryStore.ts:161
- d345c3d65f-22 - ignored:intentional - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:571
- d345c3d65f-23 - ignored:pre-existing - bounded-live-state - packages/core/compute/compute/src/trajectory/Reducer.ts:608
- d345c3d65f-24 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/compute/src/trajectory/Trajectory.ts:420

## Issues

# WARN d345c3d65f-1 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:466`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.92. The likeliest place is lines 466-478 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:46`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 46-57 (`const toolkitLayer = TestToolkit.toLayer({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-3 test-asserts-real-behavior `packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:73`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.90. The likeliest place is lines 73-84 (`describe('AiRequest.Request', { tags: ['model-fixture'] }, () => {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-4 no-module-level-object-caches `packages/core/compute/ai/src/AiPreprocessor.ts:172`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 172-203 (`export const estimateMessages = (`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-5 error-messages-carry-context `packages/core/compute/ai/src/AiPreprocessor.ts:335`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 335-358 (`return Prompt.makePart('file', {`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d345c3d65f-6 no-casts `packages/core/compute/ai/src/AiPreprocessor.ts:848`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 848-872 (`break;`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-7 flat-layer-composition `packages/core/compute/ai/src/AiSummarizer.test.ts:50`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 50-61 (`const summary = yield* AiSummarizer.summarize([`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-8 per-test-mutable-fixtures `packages/core/compute/ai/src/AiSummarizer.test.ts:50`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.83. The likeliest place is lines 50-61 (`const summary = yield* AiSummarizer.summarize([`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d345c3d65f-9 errors-extend-base-error `packages/core/compute/ai/src/errors.ts:8`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.84. The likeliest place is lines 8-12 (`export class PromptPreprocessingError extends BaseError.extend(`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-10 namespace-brand-key-prefixing `packages/core/compute/ai/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.90. The likeliest place is lines 8-12 (`export class PromptPreprocessingError extends BaseError.extend(`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:364`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 364-375 (`export const makeScriptedLanguageModel = (script: Script): Effect.Effect<Lang...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-12 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.13). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-13 consistent-private-field-convention `packages/core/compute/assistant/src/request/AiRequest.ts:212`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.81. The likeliest place is lines 212-235 (`private _pending: Message.Message[] = [];`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d345c3d65f-14 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:572`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 572-595 (`}),`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-15 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:668`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 668-691 (`);`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-16 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:783`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 783-801 (`let operationOpt: Option.Option<Operation.Definition.Any>;`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d345c3d65f-17 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-18 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:170`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.91. The likeliest place is lines 170-181 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-19 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:194`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 194-205 (`return ToolExecutionServices.pipe(`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-20 operations-resolve-database-from-service `packages/core/compute/assistant/src/session/TrajectoryStore.ts:161`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.82. The likeliest place is lines 161-180 (`const compactionLock = (feed: Feed.Feed, db: object): Semaphore.Semaphore => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-21 inject-dependencies-via-constructor `packages/core/compute/assistant/src/session/TrajectoryStore.ts:161`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.80. The likeliest place is lines 161-180 (`const compactionLock = (feed: Feed.Feed, db: object): Semaphore.Semaphore => {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-22 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:571`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 571-587 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d345c3d65f-23 bounded-live-state `packages/core/compute/compute/src/trajectory/Reducer.ts:608`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.81. The likeliest place is lines 608-630 (`const grow = (entries: readonly PromptEntry[], entry: PromptEntry): readonly ...`, location confidence 0.40). Judged with added `diff, importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN d345c3d65f-24 no-module-level-object-caches `packages/core/compute/compute/src/trajectory/Trajectory.ts:420`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 420-425 (`const threads = new WeakMap<Event, ThreadId>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Dismissals

- d345c3d65f-4 and -22: values derived from immutable objects and a lock per database, held like the checkpoints beside them (`TrajectoryCache`), so they end with the object they are keyed by.

### System One pass

- model: jev-latest
- base for context: `d0dc18137c5868da6c12524ffbd39679269b978e`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 24 violations written to fragments, 288 uncertain, 743 clean, 0 unanswered
- left for an agentic reviewer: 94 batch(es)

```text
requests: 447 (168 verdicts re-asked with context the model requested)
estimated input tokens: 5703525
billed input tokens: 5502405 (cost $0.2311)
measured chars per token: 3.11
```
