---
branch: HEAD
commit: 01746cdef59c736d18195570625cbe2d6fd004ea
base: d0dc18137c5868da6c12524ffbd39679269b978e
mode: fast
createdAt: 2026-12-28T00:30:53.751Z
isFinalized: true
groups: 175
rules: [attribute-every-decision, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, no-casts, no-try-catch-in-effect-code, no-unused-new-api, per-test-mutable-fixtures, schema-points-by-ref-not-id, store-events-not-projections, structured-logging-not-console, test-real-scenario-not-narrower-proxy]
reviewId: 01746cdef5
---

_4 error(s), 22 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 01746cdef5-1 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:54
- 01746cdef5-2 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:61
- 01746cdef5-3 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:41
- 01746cdef5-4 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:65
- 01746cdef5-5 - ignored:false-positive - no-unused-new-api - packages/core/compute/agent-code-mode/src/testing/prompt-prefix.ts:49
- 01746cdef5-6 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/ai/src/AiPreprocessor.ts:315
- 01746cdef5-7 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/AiPreprocessor.ts:357
- 01746cdef5-8 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiPreprocessor.ts:765
- 01746cdef5-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/AiUsage.ts:100
- 01746cdef5-10 - ignored:pre-existing - flat-layer-composition - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:48
- 01746cdef5-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:142
- 01746cdef5-12 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:806
- 01746cdef5-13 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:56
- 01746cdef5-14 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:527
- 01746cdef5-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant-evals/src/Transcript.ts:56
- 01746cdef5-16 - ignored:pre-existing - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 01746cdef5-17 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:438
- 01746cdef5-18 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:510
- 01746cdef5-19 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:624
- 01746cdef5-20 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute/src/AiMetering.test.ts:41
- 01746cdef5-21 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/AiMetering.ts:1
- 01746cdef5-22 - ignored:pre-existing - schema-points-by-ref-not-id - packages/core/compute/compute/src/Trace.ts:169
- 01746cdef5-23 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute/src/Trace.ts:455
- 01746cdef5-24 - ignored:pre-existing - structured-logging-not-console - packages/core/compute/compute/src/Trace.ts:455
- 01746cdef5-25 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Trace.ts:479
- 01746cdef5-26 - ignored:pre-existing - store-events-not-projections - packages/plugins/plugin-brain/src/ConversationRun.ts:73

## Issues

# WARN 01746cdef5-1 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:54`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 54-60 (`const getEdgeClient = () =>`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:61`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 61-66 (`const edgeHttpClient = (service: 'protocol' | 'vertex') =>`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-3 flat-layer-composition `packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:41`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 41-52 (`const recordingEdge = (requests: AiProtocol.GenerateRequest[], call: ToolCall...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:65`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 65-76 (`const events = (index: number, request: AiProtocol.GenerateRequest, call: Too...`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-5 no-unused-new-api `packages/core/compute/agent-code-mode/src/testing/prompt-prefix.ts:49`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 49-60 (`export const findDivergence = (`, location confidence 0.69). Judged with added `diff, importers, test` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-6 error-messages-carry-context `packages/core/compute/ai/src/AiPreprocessor.ts:315`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 315-338 (`const unwrapFileBase64Data = (url: string): Effect.Effect<string, PromptPrepr...`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-7 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/AiPreprocessor.ts:357`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 357-382 (`data: bufferToArray(Buffer.from(imageBlock.source.data, 'base64')),`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 01746cdef5-8 no-casts `packages/core/compute/ai/src/AiPreprocessor.ts:765`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 765-789 (`break;`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-9 no-try-catch-in-effect-code `packages/core/compute/ai/src/AiUsage.ts:100`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 100-110 (`const json = (value: unknown): unknown => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-10 flat-layer-composition `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:48`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 48-64 (`provider: 'lmstudio',`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:142`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 142-165 (`const captureRequestBody = (`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 01746cdef5-12 no-casts `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:806`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 806-832 (`let body!: WireRequestBody;`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-13 no-try-catch-in-effect-code `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:56`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 56-80 (`const unknownError = (method: string, detail: string, cause?: unknown) =>`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 01746cdef5-14 no-casts `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:527`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 527-552 (`type: 'function',`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-15 no-try-catch-in-effect-code `packages/core/compute/assistant-evals/src/Transcript.ts:56`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 56-63 (`const tryParse = (value: string): unknown => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-16 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 01746cdef5-17 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:438`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 438-461 (`AiParser.parseResponse({`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-18 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:510`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 510-533 (`if (toolCalls.length === 0) {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-19 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:624`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 624-647 (`const enrichToolCallBlock = (`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-20 flat-layer-composition `packages/core/compute/compute/src/AiMetering.test.ts:41`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 41-50 (`const setup = () => {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-21 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/AiMetering.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-12 (`import * as Effect from 'effect/Effect';`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-22 schema-points-by-ref-not-id `packages/core/compute/compute/src/Trace.ts:169`

System One judges this a likely violation of `schema-points-by-ref-not-id` (A schema field that points at another object is a Ref, not its id), p=0.83. The likeliest place is lines 169-189 (`toolCallId: Schema.optional(Schema.String),`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-23 no-try-catch-in-effect-code `packages/core/compute/compute/src/Trace.ts:455`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 455-478 (`export const mergeSinks = (sinks: readonly Sink[]): Sink => {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-24 structured-logging-not-console `packages/core/compute/compute/src/Trace.ts:455`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 455-478 (`export const mergeSinks = (sinks: readonly Sink[]): Sink => {`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-25 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Trace.ts:479`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 479-499 (`export const testTraceService = (`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 01746cdef5-26 store-events-not-projections `packages/plugins/plugin-brain/src/ConversationRun.ts:73`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.81. The likeliest place is lines 73-84 (`export const merge = (previous: Pipeline.State | undefined, run: Run): Pipeli...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `d0dc18137c5868da6c12524ffbd39679269b978e`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 26 violations written to fragments, 249 uncertain, 866 clean, 0 unanswered
- left for an agentic reviewer: 98 batch(es)

```text
requests: 458 (145 verdicts re-asked with context the model requested)
estimated input tokens: 4779585
billed input tokens: 4590190 (cost $0.1928)
measured chars per token: 3.12
```
