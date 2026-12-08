---
branch: dm/admiring-carson-rawpgs
commit: 92882931cde58e704941e70196d5501b6b565fad
base: b5c262216e3ebdb910990d43f0b3e583f5285da5
mode: fast
createdAt: 2026-12-08T19:18:45.300Z
isFinalized: true
groups: 100
rules: [design-tokens-not-raw-spacing-sizing, error-messages-carry-context, errors-extend-base-error, flat-layer-composition, no-casts, no-mixed-promise-effect-lifecycle, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures]
reviewId: 92882931
---

_2 error(s), 10 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 92882931-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/queue-scripted.test.ts:76
- 92882931-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/queue-scripted.test.ts:338
- 92882931-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:197
- 92882931-4 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:431
- 92882931-5 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:503
- 92882931-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:615
- 92882931-7 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 92882931-8 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:165
- 92882931-9 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:189
- 92882931-10 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:55
- 92882931-11 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:122
- 92882931-12 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:437

## Issues

# WARN 92882931-1 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/queue-scripted.test.ts:76`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 76-82 (`const replyLayer = () =>`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-2 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/queue-scripted.test.ts:338`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.82. The likeliest place is lines 338-349 (`gateStarted = yield* Deferred.make<void>();`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-3 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:197`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 197-215 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 92882931-4 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:431`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 431-442 (`parseReasoningTags: true,`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-5 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:503`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 503-514 (`return { messages, done: true, finishReason };`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-6 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:615`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 615-626 (`let operationOpt: Option.Option<Operation.Definition.Any>;`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 92882931-7 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-8 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:165`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.89. The likeliest place is lines 165-176 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-9 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:189`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 189-200 (`Layer.provide(Operation.withInvocationOptions({ conversation: Obj.getURI(this...`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-10 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:55`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.84. The likeliest place is lines 55-60 (`const makeGate = Effect.gen(function* () {`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-11 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:122`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 122-133 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 92882931-12 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:437`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.82. The likeliest place is lines 437-448 (`className={mx(`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `b5c262216e3ebdb910990d43f0b3e583f5285da5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 12 violations written to fragments, 279 uncertain, 107 clean, 0 unanswered
- left for an agentic reviewer: 86 batch(es)

```text
requests: 284 (175 verdicts re-asked with context the model requested)
estimated input tokens: 3813009
billed input tokens: 3625048 (cost $0.1523)
measured chars per token: 3.16
```
