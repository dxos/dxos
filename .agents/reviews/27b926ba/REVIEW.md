---
branch: dm/cool-volta-kklvc2
commit: 27b926baf326adf987acf1bb69027a2d10f379b2
base: 1b4efd0e1ba9d3f0501e9b0b3840d78b58359860
mode: fast
createdAt: 2026-12-16T13:58:01.547Z
isFinalized: true
groups: 115
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, declare-optional-services-with-noop-layers, errors-extend-base-error, flat-layer-composition, no-casts, no-try-catch-in-effect-code, prefer-branded-types-over-raw-primitives]
reviewId: 27b926ba
---

_2 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 27b926ba-1 - ignored:pre-existing - prefer-branded-types-over-raw-primitives - packages/core/compute/ai/src/Model.ts:360
- 27b926ba-2 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/ai.ts:21
- 27b926ba-3 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:795
- 27b926ba-4 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:24
- 27b926ba-5 - ignored:false-positive - no-casts - packages/plugins/plugin-assistant/src/chat-model/chat-model.node.test.ts:30
- 27b926ba-6 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:167
- 27b926ba-7 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:371
- 27b926ba-8 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:635

## Issues

# WARN 27b926ba-1 prefer-branded-types-over-raw-primitives `packages/core/compute/ai/src/Model.ts:360`

System One judges this a likely violation of `prefer-branded-types-over-raw-primitives` (Type a domain value with its existing branded type, not a raw string), p=0.80. The likeliest place is lines 360-363 (`export interface Registry {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 27b926ba-2 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/ai.ts:21`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.91. The likeliest place is lines 21-32 (`export const ai = Service.provide(AiService.AiService, {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 27b926ba-3 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:795`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 795-811 (`date: 2026-10-21`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 27b926ba-4 flat-layer-composition `packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:24`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 24-35 (`const edgeModelResolver = Capability.makeModule(`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 27b926ba-5 no-casts `packages/plugins/plugin-assistant/src/chat-model/chat-model.node.test.ts:30`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 30-41 (`describe('ChatModel', () => {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 27b926ba-6 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:167`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 167-181 (`export class AiUsageQuotaError extends Error {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 27b926ba-7 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:371`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.92. The likeliest place is lines 371-394 (`public readonly active = Atom.make(false);`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 27b926ba-8 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:635`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 635-658 (`} catch (err) {`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1b4efd0e1ba9d3f0501e9b0b3840d78b58359860`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 194 uncertain, 178 clean, 0 unanswered
- left for an agentic reviewer: 94 batch(es)

```text
requests: 208 (105 verdicts re-asked with context the model requested)
estimated input tokens: 2098720
billed input tokens: 2063815 (cost $0.0867)
measured chars per token: 3.05
```
