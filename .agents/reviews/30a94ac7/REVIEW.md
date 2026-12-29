---
branch: HEAD
commit: 30a94ac712d9f5f24b709eea7d78fd1739c46935
base: d0dc18137c5868da6c12524ffbd39679269b978e
mode: fast
createdAt: 2026-12-28T01:56:33.048Z
isFinalized: true
groups: 182
rules: [attribute-every-decision, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, event-handler-naming-convention, flat-layer-composition, import-as-namespace-is-all-or-nothing, no-casts, no-sleep-in-test, no-try-catch-in-effect-code, per-test-mutable-fixtures, schema-points-by-ref-not-id, store-events-not-projections, structured-logging-not-console, telemetry-raw-and-opt-in, test-real-scenario-not-narrower-proxy]
reviewId: 30a94ac7
---

_4 error(s), 24 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 30a94ac7-1 - ignored:intentional - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:54
- 30a94ac7-2 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:61
- 30a94ac7-3 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:41
- 30a94ac7-4 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:65
- 30a94ac7-5 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/ai/src/AiPreprocessor.ts:315
- 30a94ac7-6 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/AiPreprocessor.ts:357
- 30a94ac7-7 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiPreprocessor.ts:765
- 30a94ac7-8 - ignored:pre-existing - telemetry-raw-and-opt-in - packages/core/compute/ai/src/AiUsage.ts:77
- 30a94ac7-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/AiUsage.ts:100
- 30a94ac7-10 - ignored:pre-existing - flat-layer-composition - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:142
- 30a94ac7-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:142
- 30a94ac7-12 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:806
- 30a94ac7-13 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:56
- 30a94ac7-14 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:527
- 30a94ac7-15 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/assistant-evals/src/Transcript.ts:1
- 30a94ac7-16 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant-evals/src/Transcript.ts:56
- 30a94ac7-17 - ignored:pre-existing - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 30a94ac7-18 - ignored:pre-existing - event-handler-naming-convention - packages/core/compute/assistant/src/request/AiRequest.ts:103
- 30a94ac7-19 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:438
- 30a94ac7-20 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:510
- 30a94ac7-21 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:624
- 30a94ac7-22 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute/src/AiMetering.test.ts:41
- 30a94ac7-23 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/AiMetering.ts:13
- 30a94ac7-24 - ignored:pre-existing - schema-points-by-ref-not-id - packages/core/compute/compute/src/Trace.ts:169
- 30a94ac7-25 - ignored:pre-existing - structured-logging-not-console - packages/core/compute/compute/src/Trace.ts:455
- 30a94ac7-26 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Trace.ts:479
- 30a94ac7-27 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-brain/src/ConversationRoutine.test.ts:204
- 30a94ac7-28 - ignored:pre-existing - store-events-not-projections - packages/plugins/plugin-brain/src/ConversationRun.ts:76

## Issues

# WARN 30a94ac7-1 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:54`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 54-60 (`const getEdgeClient = () =>`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/prompt-cache.manual.test.ts:61`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 61-66 (`const edgeHttpClient = (service: 'protocol' | 'vertex') =>`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-3 flat-layer-composition `packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:41`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 41-52 (`const recordingEdge = (requests: AiProtocol.GenerateRequest[], call: ToolCall...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-code-mode/src/prompt-prefix.test.ts:65`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 65-76 (`const events = (index: number, request: AiProtocol.GenerateRequest, call: Too...`, location confidence 0.42). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-5 error-messages-carry-context `packages/core/compute/ai/src/AiPreprocessor.ts:315`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 315-338 (`const unwrapFileBase64Data = (url: string): Effect.Effect<string, PromptPrepr...`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/AiPreprocessor.ts:357`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 357-382 (`data: bufferToArray(Buffer.from(imageBlock.source.data, 'base64')),`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 30a94ac7-7 no-casts `packages/core/compute/ai/src/AiPreprocessor.ts:765`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 765-789 (`break;`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-8 telemetry-raw-and-opt-in `packages/core/compute/ai/src/AiUsage.ts:77`

System One judges this a likely violation of `telemetry-raw-and-opt-in` (Telemetry sends raw measurements, keys come from build secrets, and dev builds stay silent), p=0.86. The likeliest place is lines 77-84 (`export const cost = (tokens: Tokens, pricing: Model.Pricing): number =>`, location confidence 0.85). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-9 no-try-catch-in-effect-code `packages/core/compute/ai/src/AiUsage.ts:100`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 100-110 (`const json = (value: unknown): unknown => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-10 flat-layer-composition `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:142`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 142-165 (`const captureRequestBody = (`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:142`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 142-165 (`const captureRequestBody = (`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 30a94ac7-12 no-casts `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.test.ts:806`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 806-832 (`let body!: WireRequestBody;`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-13 no-try-catch-in-effect-code `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:56`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 56-80 (`const unknownError = (method: string, detail: string, cause?: unknown) =>`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 30a94ac7-14 no-casts `packages/core/compute/ai/src/resolvers/ChatCompletionsAdapter.ts:527`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 527-552 (`type: 'function',`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-15 import-as-namespace-is-all-or-nothing `packages/core/compute/assistant-evals/src/Transcript.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-12 (`import { createHash } from 'node:crypto';`, location confidence 0.64). Judged with added `importers` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-16 no-try-catch-in-effect-code `packages/core/compute/assistant-evals/src/Transcript.ts:56`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 56-63 (`const tryParse = (value: string): unknown => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-17 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-18 event-handler-naming-convention `packages/core/compute/assistant/src/request/AiRequest.ts:103`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.82. The likeliest place is lines 103-126 (`export type Options = {`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 30a94ac7-19 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:438`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 438-461 (`AiParser.parseResponse({`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-20 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:510`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 510-533 (`if (toolCalls.length === 0) {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-21 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:624`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 624-647 (`const enrichToolCallBlock = (`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-22 flat-layer-composition `packages/core/compute/compute/src/AiMetering.test.ts:41`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 41-50 (`const setup = () => {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-23 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/AiMetering.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 13-19 (`import * as Trace from './Trace.ts';`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-24 schema-points-by-ref-not-id `packages/core/compute/compute/src/Trace.ts:169`

System One judges this a likely violation of `schema-points-by-ref-not-id` (A schema field that points at another object is a Ref, not its id), p=0.82. The likeliest place is lines 169-189 (`toolCallId: Schema.optional(Schema.String),`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-25 structured-logging-not-console `packages/core/compute/compute/src/Trace.ts:455`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 455-478 (`export const mergeSinks = (sinks: readonly Sink[]): Sink => {`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-26 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Trace.ts:479`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 479-499 (`export const testTraceService = (`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-27 no-sleep-in-test `packages/plugins/plugin-brain/src/ConversationRoutine.test.ts:204`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 204-215 (`yield* ConversationRoutine.enable(channel, { remote: true });`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 30a94ac7-28 store-events-not-projections `packages/plugins/plugin-brain/src/ConversationRun.ts:76`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.80. The likeliest place is lines 76-87 (`export const merge = (previous: Pipeline.State | undefined, run: Run): Pipeli...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `d0dc18137c5868da6c12524ffbd39679269b978e`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 28 violations written to fragments, 257 uncertain, 878 clean, 0 unanswered
- left for an agentic reviewer: 100 batch(es)

```text
requests: 473 (152 verdicts re-asked with context the model requested)
estimated input tokens: 5117329
billed input tokens: 4900991 (cost $0.2058)
measured chars per token: 3.13
```
