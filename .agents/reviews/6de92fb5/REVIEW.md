---
branch: dm/upbeat-ptolemy-lvqaf5
commit: 6de92fb518f38e049239c7555ff81faf81520441
base: 1b4efd0e1ba9d3f0501e9b0b3840d78b58359860
mode: fast
createdAt: 2026-12-16T11:45:01.438Z
isFinalized: true
groups: 87
rules: [bounded-live-state, declare-optional-services-with-noop-layers, flat-layer-composition, namespace-brand-key-prefixing, no-try-catch-in-effect-code]
reviewId: 6de92fb5
---

_1 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 6de92fb5-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196
- 6de92fb5-2 - ignored:pre-existing - bounded-live-state - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:455
- 6de92fb5-3 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/ai.ts:22
- 6de92fb5-4 - ignored:intentional - flat-layer-composition - packages/core/compute/compute-runtime/src/edge-services/ai.ts:37
- 6de92fb5-5 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:60
- 6de92fb5-6 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/constants.ts:24

## Issues

# WARN 6de92fb5-1 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 196-214 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6de92fb5-2 bounded-live-state `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:455`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.81. The likeliest place is lines 455-478 (`const handle = yield* Process.spawn(`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6de92fb5-3 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/ai.ts:22`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.90. The likeliest place is lines 22-36 (`export const ai = Service.provide(AiService.AiService, {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6de92fb5-4 flat-layer-composition `packages/core/compute/compute-runtime/src/edge-services/ai.ts:37`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 37-48 (`const InternalAiServiceLayer = (functionsAiService: EdgeFunctionEnv.Functions...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6de92fb5-5 flat-layer-composition `packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:60`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.89. The likeliest place is lines 60-71 (`const anthropicClient = AnthropicClient.layer({ apiUrl: EDGE_SENTINEL_URL })....`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6de92fb5-6 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/constants.ts:24`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.80. The likeliest place is lines 24-27 (`export const BROWSER_MCP_KEY = 'org.dxos.mcp.browser';`, location confidence 0.64). Judged with added `package` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1b4efd0e1ba9d3f0501e9b0b3840d78b58359860`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 170 uncertain, 143 clean, 0 unanswered
- left for an agentic reviewer: 70 batch(es)

```text
requests: 221 (97 verdicts re-asked with context the model requested)
estimated input tokens: 2364674
billed input tokens: 2188423 (cost $0.0919)
measured chars per token: 3.24
```
