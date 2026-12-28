---
branch: HEAD
commit: 7ad44508e5ef77118aded0cfade1caa51f290e89
base: d4c68e0927853f06cbd278c4cd5fb8f5d8e81bc6
mode: fast
createdAt: 2026-12-28T00:43:46.290Z
isFinalized: true
groups: 168
rules: [attribute-every-decision, named-variants-not-undefined, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures, reactive-state-via-atom-bridge]
reviewId: 7ad44508
---

_3 error(s), 11 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 7ad44508-1 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiParser.test.ts:593
- 7ad44508-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/ai/src/AiParser.test.ts:785
- 7ad44508-3 - ignored:pre-existing - no-casts - packages/core/compute/ai/src/AiParser.ts:148
- 7ad44508-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/AiParser.ts:661
- 7ad44508-5 - resolved - named-variants-not-undefined - packages/core/compute/ai/src/parser/transform.ts:297
- 7ad44508-6 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- 7ad44508-7 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:52
- 7ad44508-8 - ignored:pre-existing - no-casts - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:96
- 7ad44508-9 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:239
- 7ad44508-10 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:183
- 7ad44508-11 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/ui/react-ui-assistant/src/index.ts:1
- 7ad44508-12 - ignored:false-positive - namespace-brand-key-prefixing - packages/ui/react-ui-assistant/src/renderer.ts:121
- 7ad44508-13 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-assistant/src/types.ts:220
- 7ad44508-14 - ignored:pre-existing - no-module-level-object-caches - packages/ui/react-ui-feed/src/components/Block/extensions.ts:70

## Issues

# ERROR 7ad44508-1 no-casts `packages/core/compute/ai/src/AiParser.test.ts:593`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 593-616 (`const onBlock = vi.fn((_block: ContentBlock.Any) => Effect.void);`, location confidence 0.22). Judged with added `test` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-2 per-test-mutable-fixtures `packages/core/compute/ai/src/AiParser.test.ts:785`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 785-799 (`},`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 7ad44508-3 no-casts `packages/core/compute/ai/src/AiParser.ts:148`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 148-171 (`const transformer = new StreamTransform(MODEL_TAG_GRAMMAR);`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-4 no-try-catch-in-effect-code `packages/core/compute/ai/src/AiParser.ts:661`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 661-678 (`let data: Record<string, unknown> | undefined;`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-5 named-variants-not-undefined `packages/core/compute/ai/src/parser/transform.ts:297`

System One judges this a likely violation of `named-variants-not-undefined` (Name every case of a decision result; don't let undefined or a boolean stand for one), p=0.80. The likeliest place is lines 297-308 (`const isInCode = (`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-6 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 985-1006 (`````, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-7 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:52`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 52-63 (`describe('arrangeLanes', () => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 7ad44508-8 no-casts `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:96`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 96-119 (`model.patch(reply.id, { ...reply, blocks } as Message.Message);`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-9 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:239`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 239-265 (`[model, count],`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-10 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:183`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.86. The likeliest place is lines 183-194 (`const [streaming, setStreaming] = useState(!!model.streamingId);`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-11 namespace-export-with-internal-hiding `packages/ui/react-ui-assistant/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.96. The likeliest place is lines 1-12 (`export * from './components/index.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-12 namespace-brand-key-prefixing `packages/ui/react-ui-assistant/src/renderer.ts:121`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 121-132 (`if (block._tag === 'toolCall' || block._tag === 'toolResult') {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-13 no-try-catch-in-effect-code `packages/ui/react-ui-assistant/src/types.ts:220`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 220-230 (`export const parseLaneCards = (text: string | null | undefined): readonly Lan...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7ad44508-14 no-module-level-object-caches `packages/ui/react-ui-feed/src/components/Block/extensions.ts:70`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.87. The likeliest place is lines 70-83 (`? [`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `d4c68e0927853f06cbd278c4cd5fb8f5d8e81bc6`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 14 violations written to fragments, 388 uncertain, 364 clean, 0 unanswered
- left for an agentic reviewer: 105 batch(es)

```text
requests: 440 (235 verdicts re-asked with context the model requested)
estimated input tokens: 4466174
billed input tokens: 4361015 (cost $0.1832)
measured chars per token: 3.07
```
