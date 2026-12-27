---
branch: dm/upbeat-ptolemy-lvqaf5
commit: 50011a6ebaea760de3e254e66811e2941819afb4
base: 1b4efd0e1ba9d3f0501e9b0b3840d78b58359860
mode: fast
createdAt: 2026-12-16T13:10:33.258Z
isFinalized: true
groups: 87
rules: [bounded-live-state, declare-optional-services-with-noop-layers, flat-layer-composition, namespace-brand-key-prefixing, no-try-catch-in-effect-code]
reviewId: 50011a6e
---

_1 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 50011a6e-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196
- 50011a6e-2 - ignored:pre-existing - bounded-live-state - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:455
- 50011a6e-3 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/ai.ts:22
- 50011a6e-4 - ignored:intentional - flat-layer-composition - packages/core/compute/compute-runtime/src/edge-services/ai.ts:37
- 50011a6e-5 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/constants.ts:24

## Issues

# WARN 50011a6e-1 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 196-214 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 50011a6e-2 bounded-live-state `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:455`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 455-478 (`const handle = yield* Process.spawn(`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 50011a6e-3 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/ai.ts:22`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.89. The likeliest place is lines 22-36 (`export const ai = Service.provide(AiService.AiService, {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 50011a6e-4 flat-layer-composition `packages/core/compute/compute-runtime/src/edge-services/ai.ts:37`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 37-48 (`const InternalAiServiceLayer = (functionsAiService: EdgeFunctionEnv.Functions...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 50011a6e-5 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/constants.ts:24`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.80. The likeliest place is lines 24-27 (`export const BROWSER_MCP_KEY = 'org.dxos.mcp.browser';`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1b4efd0e1ba9d3f0501e9b0b3840d78b58359860`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 147 uncertain, 124 clean, 0 unanswered
- left for an agentic reviewer: 71 batch(es)

```text
requests: 191 (78 verdicts re-asked with context the model requested)
estimated input tokens: 2210329
billed input tokens: 2042398 (cost $0.0858)
measured chars per token: 3.25
```
