---
branch: HEAD
commit: 4529879afcba3883bcd2030eb9fbe5b984531326
base: d4c68e0927853f06cbd278c4cd5fb8f5d8e81bc6
mode: fast
createdAt: 2026-12-28T01:21:42.251Z
isFinalized: true
groups: 168
rules: [attribute-every-decision, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, reactive-state-via-atom-bridge]
reviewId: 4529879a
---

_2 error(s), 10 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 4529879a-1 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/ai/src/AiParser.test.ts:785
- 4529879a-2 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiParser.ts:148
- 4529879a-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/AiParser.ts:661
- 4529879a-4 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- 4529879a-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:13
- 4529879a-6 - ignored:pre-existing - no-casts - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:96
- 4529879a-7 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:239
- 4529879a-8 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:183
- 4529879a-9 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/ui/react-ui-assistant/src/index.ts:1
- 4529879a-10 - ignored:false-positive - namespace-brand-key-prefixing - packages/ui/react-ui-assistant/src/renderer.ts:121
- 4529879a-11 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-assistant/src/types.ts:220
- 4529879a-12 - ignored:pre-existing - no-module-level-object-caches - packages/ui/react-ui-feed/src/components/Block/extensions.ts:70

## Issues

# WARN 4529879a-1 per-test-mutable-fixtures `packages/core/compute/ai/src/AiParser.test.ts:785`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 785-799 (`},`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 4529879a-2 no-casts `packages/core/compute/ai/src/AiParser.ts:148`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.83. The likeliest place is lines 148-171 (`const transformer = new StreamTransform(MODEL_TAG_GRAMMAR);`, location confidence 0.12). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-3 no-try-catch-in-effect-code `packages/core/compute/ai/src/AiParser.ts:661`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 661-678 (`let data: Record<string, unknown> | undefined;`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-4 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 985-1006 (`````, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-5 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:13`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 13-22 (`import { arrangeLanes, laneHues } from './lanes.ts';`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 4529879a-6 no-casts `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:96`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 96-119 (`model.patch(reply.id, { ...reply, blocks } as Message.Message);`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-7 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:239`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 239-265 (`[model, count],`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-8 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:183`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.85. The likeliest place is lines 183-194 (`const [streaming, setStreaming] = useState(!!model.streamingId);`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-9 namespace-export-with-internal-hiding `packages/ui/react-ui-assistant/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.96. The likeliest place is lines 1-12 (`export * from './components/index.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-10 namespace-brand-key-prefixing `packages/ui/react-ui-assistant/src/renderer.ts:121`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.81. The likeliest place is lines 121-132 (`if (block._tag === 'toolCall' || block._tag === 'toolResult') {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-11 no-try-catch-in-effect-code `packages/ui/react-ui-assistant/src/types.ts:220`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 220-230 (`export const parseLaneCards = (text: string | null | undefined): readonly Lan...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4529879a-12 no-module-level-object-caches `packages/ui/react-ui-feed/src/components/Block/extensions.ts:70`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.87. The likeliest place is lines 70-83 (`? [`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `d4c68e0927853f06cbd278c4cd5fb8f5d8e81bc6`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 12 violations written to fragments, 387 uncertain, 367 clean, 0 unanswered
- left for an agentic reviewer: 105 batch(es)

```text
requests: 432 (230 verdicts re-asked with context the model requested)
estimated input tokens: 4320182
billed input tokens: 4222069 (cost $0.1773)
measured chars per token: 3.07
```
