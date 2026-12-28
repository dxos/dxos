---
branch: HEAD
commit: 960bd4152c827b6713475d7f8c2d16b053afd301
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T00:27:00.196Z
isFinalized: true
groups: 170
rules: [attribute-every-decision, bounded-live-state, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, errors-extend-base-error, flat-layer-composition, inject-dependencies-via-constructor, namespace-brand-key-prefixing, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, test-asserts-real-behavior]
reviewId: 960bd4152c
---

_5 error(s), 22 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 960bd4152c-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:466
- 960bd4152c-2 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-code-mode/src/summary-facts.test.ts:127
- 960bd4152c-3 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:46
- 960bd4152c-4 - ignored:pre-existing - test-asserts-real-behavior - packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:73
- 960bd4152c-5 - ignored:intentional - no-module-level-object-caches - packages/core/compute/ai/src/AiPreprocessor.ts:151
- 960bd4152c-6 - ignored:false-positive - error-messages-carry-context - packages/core/compute/ai/src/AiPreprocessor.ts:399
- 960bd4152c-7 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/AiPreprocessor.ts:434
- 960bd4152c-8 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiPreprocessor.ts:842
- 960bd4152c-9 - ignored:false-positive - flat-layer-composition - packages/core/compute/ai/src/AiSummarizer.test.ts:50
- 960bd4152c-10 - ignored:false-positive - errors-extend-base-error - packages/core/compute/ai/src/errors.ts:8
- 960bd4152c-11 - ignored:false-positive - namespace-brand-key-prefixing - packages/core/compute/ai/src/errors.ts:8
- 960bd4152c-12 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:364
- 960bd4152c-13 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 960bd4152c-14 - ignored:pre-existing - consistent-private-field-convention - packages/core/compute/assistant/src/request/AiRequest.ts:212
- 960bd4152c-15 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:596
- 960bd4152c-16 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:668
- 960bd4152c-17 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:793
- 960bd4152c-18 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 960bd4152c-19 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:170
- 960bd4152c-20 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:194
- 960bd4152c-21 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:13
- 960bd4152c-22 - ignored:false-positive - operations-resolve-database-from-service - packages/core/compute/assistant/src/session/TrajectoryStore.ts:161
- 960bd4152c-23 - ignored:false-positive - inject-dependencies-via-constructor - packages/core/compute/assistant/src/session/TrajectoryStore.ts:161
- 960bd4152c-24 - ignored:intentional - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:571
- 960bd4152c-25 - ignored:pre-existing - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:641
- 960bd4152c-26 - ignored:pre-existing - bounded-live-state - packages/core/compute/compute/src/trajectory/Reducer.ts:608
- 960bd4152c-27 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/compute/src/trajectory/Trajectory.ts:420

## Issues

# WARN 960bd4152c-1 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:466`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.92. The likeliest place is lines 466-478 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/summary-facts.test.ts:127`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 127-140 (`const liveModel = AiService.languageModel('com.google.model.gemini-4-carbon.d...`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-3 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:46`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 46-57 (`const toolkitLayer = TestToolkit.toLayer({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-4 test-asserts-real-behavior `packages/core/compute/agent-runtime/src/assistant-session-tests/request.test.ts:73`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.89. The likeliest place is lines 73-84 (`describe('AiRequest.Request', { tags: ['model-fixture'] }, () => {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-5 no-module-level-object-caches `packages/core/compute/ai/src/AiPreprocessor.ts:151`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 151-171 (`}`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-6 error-messages-carry-context `packages/core/compute/ai/src/AiPreprocessor.ts:399`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 399-415 (`const unwrapFileBase64Data = (url: string): Effect.Effect<string, PromptPrepr...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-7 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/AiPreprocessor.ts:434`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 434-457 (`const contentBlockToUserMessagePart = (`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 960bd4152c-8 no-casts `packages/core/compute/ai/src/AiPreprocessor.ts:842`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 842-865 (`const next = processUserOrAssistantPart(part);`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-9 flat-layer-composition `packages/core/compute/ai/src/AiSummarizer.test.ts:50`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 50-61 (`message('user', `FIRST ${'word '.repeat(20_000)}LAST`),`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 960bd4152c-10 errors-extend-base-error `packages/core/compute/ai/src/errors.ts:8`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.82. The likeliest place is lines 8-12 (`export class PromptPreprocessingError extends BaseError.extend(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-11 namespace-brand-key-prefixing `packages/core/compute/ai/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.89. The likeliest place is lines 8-12 (`export class PromptPreprocessingError extends BaseError.extend(`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-12 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:364`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 364-375 (`export const makeScriptedLanguageModel = (script: Script): Effect.Effect<Lang...`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-13 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.14). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-14 consistent-private-field-convention `packages/core/compute/assistant/src/request/AiRequest.ts:212`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.83. The likeliest place is lines 212-235 (`private _pending: Message.Message[] = [];`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 960bd4152c-15 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:596`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 596-619 (`onBegin: () => observer.onBegin(),`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-16 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:668`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 668-691 (`this._ended = Date.now();`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-17 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:793`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 793-811 (`let operationOpt: Option.Option<Operation.Definition.Any>;`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 960bd4152c-18 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-19 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:170`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 170-181 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-20 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:194`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 194-205 (`return ToolExecutionServices.pipe(`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-21 per-test-mutable-fixtures `packages/core/compute/assistant/src/session/TrajectoryStore.test.ts:13`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.80. The likeliest place is lines 13-27 (`import { DXN } from '@dxos/keys';`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-22 operations-resolve-database-from-service `packages/core/compute/assistant/src/session/TrajectoryStore.ts:161`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.80. The likeliest place is lines 161-180 (`const compactionLock = (feed: Feed.Feed, db: object): Semaphore.Semaphore => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-23 inject-dependencies-via-constructor `packages/core/compute/assistant/src/session/TrajectoryStore.ts:161`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.81. The likeliest place is lines 161-180 (`const compactionLock = (feed: Feed.Feed, db: object): Semaphore.Semaphore => {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-24 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:571`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 571-587 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-25 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:641`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 641-652 (`date: 2026-10-21`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 960bd4152c-26 bounded-live-state `packages/core/compute/compute/src/trajectory/Reducer.ts:608`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.81. The likeliest place is lines 608-630 (`const grow = (entries: readonly PromptEntry[], entry: PromptEntry): readonly ...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 960bd4152c-27 no-module-level-object-caches `packages/core/compute/compute/src/trajectory/Trajectory.ts:420`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 420-425 (`const threads = new WeakMap<Event, ThreadId>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Dismissals

- 960bd4152c-5 and -24: values derived from immutable objects and a lock per database, held like the checkpoints beside them (`TrajectoryCache`), so they end with the object they are keyed by.

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 27 violations written to fragments, 307 uncertain, 832 clean, 0 unanswered
- left for an agentic reviewer: 99 batch(es)

```text
requests: 508 (186 verdicts re-asked with context the model requested)
estimated input tokens: 6294159
billed input tokens: 6066217 (cost $0.2548)
measured chars per token: 3.11
```
