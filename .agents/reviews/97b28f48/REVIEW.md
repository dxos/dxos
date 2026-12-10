---
branch: dm/admiring-carson-rawpgs
commit: 97b28f48a4d1486fb46f577a9357a9f2cf4bfb77
base: b5c262216e3ebdb910990d43f0b3e583f5285da5
mode: fast
createdAt: 2026-12-08T19:48:02.383Z
isFinalized: true
groups: 100
rules: [error-messages-carry-context, errors-extend-base-error, flat-layer-composition, no-casts, no-mixed-promise-effect-lifecycle, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures]
reviewId: 97b28f48
---

_2 error(s), 8 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 97b28f48-1 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/queue-scripted.test.ts:338
- 97b28f48-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:197
- 97b28f48-3 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:431
- 97b28f48-4 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:503
- 97b28f48-5 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:615
- 97b28f48-6 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 97b28f48-7 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:165
- 97b28f48-8 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:189
- 97b28f48-9 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:55
- 97b28f48-10 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:122

## Issues

# WARN 97b28f48-1 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/queue-scripted.test.ts:338`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.80. The likeliest place is lines 338-349 (`gateStarted = yield* Deferred.make<void>();`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97b28f48-2 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:197`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 197-215 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 97b28f48-3 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:431`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 431-442 (`parseReasoningTags: true,`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97b28f48-4 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:503`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 503-514 (`return { messages, done: true, finishReason };`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97b28f48-5 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:615`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 615-626 (`let operationOpt: Option.Option<Operation.Definition.Any>;`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 97b28f48-6 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97b28f48-7 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:165`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.89. The likeliest place is lines 165-176 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97b28f48-8 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:189`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 189-200 (`Layer.provide(Operation.withInvocationOptions({ conversation: Obj.getURI(this...`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97b28f48-9 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:55`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.81. The likeliest place is lines 55-60 (`const makeGate = Effect.gen(function* () {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97b28f48-10 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:122`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 122-133 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `b5c262216e3ebdb910990d43f0b3e583f5285da5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 276 uncertain, 112 clean, 0 unanswered
- left for an agentic reviewer: 86 batch(es)

```text
requests: 285 (172 verdicts re-asked with context the model requested)
estimated input tokens: 3857524
billed input tokens: 3661735 (cost $0.1538)
measured chars per token: 3.16
```
