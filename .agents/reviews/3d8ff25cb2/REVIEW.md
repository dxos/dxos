---
branch: HEAD
commit: 3d8ff25cb231187c5ebf882df0782bf3f4a16406
base: a21812308bc08f4a8d53c4c102368aeabd795241
mode: fast
createdAt: 2026-12-01T10:45:03.527Z
isFinalized: true
groups: 96
rules: [barrel-imports-not-internal-paths, canonical-api-surface, effect-fn-not-hand-wrapped-gen, flat-layer-composition, no-casts, no-try-catch-in-effect-code]
reviewId: 3d8ff25cb2
---

_1 error(s), 8 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 3d8ff25cb2-1 - ignored - barrel-imports-not-internal-paths - packages/core/compute/compute-runtime/src/protocol.ts:1
- 3d8ff25cb2-2 - ignored - canonical-api-surface - packages/core/compute/compute-runtime/src/protocol.ts:13
- 3d8ff25cb2-3 - ignored - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/protocol.ts:169
- 3d8ff25cb2-4 - ignored - no-casts - packages/core/compute/compute-runtime/src/protocol.ts:181
- 3d8ff25cb2-5 - ignored - flat-layer-composition - packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46
- 3d8ff25cb2-6 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46
- 3d8ff25cb2-7 - ignored - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/HostServices.ts:254
- 3d8ff25cb2-8 - ignored - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:385
- 3d8ff25cb2-9 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:456

## Issues

# WARN 3d8ff25cb2-1 barrel-imports-not-internal-paths `packages/core/compute/compute-runtime/src/protocol.ts:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.83. The likeliest place is lines 1-12 (`import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';`, location confidence 0.60). Judged with added `imports, public-api` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d8ff25cb2-2 canonical-api-surface `packages/core/compute/compute-runtime/src/protocol.ts:13`

System One judges this a likely violation of `canonical-api-surface` (Import the canonical public export, never an internal path), p=0.86. The likeliest place is lines 13-24 (`import { AiModelResolver, AiService, OpaqueToolkit } from '@dxos/ai';`, location confidence 0.40). Judged with added `imports, public-api, similar` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d8ff25cb2-3 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/protocol.ts:169`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 169-180 (`onExcessProperty: 'error',`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 3d8ff25cb2-4 no-casts `packages/core/compute/compute-runtime/src/protocol.ts:181`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 181-192 (`const returned: any = await func.handler(dataWithDecodedRefs);`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d8ff25cb2-5 flat-layer-composition `packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 46-57 (`const serve = (body: string, contentType: string | null) =>`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d8ff25cb2-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 46-57 (`const serve = (body: string, contentType: string | null) =>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d8ff25cb2-7 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/HostServices.ts:254`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 254-265 (`return undefined;`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d8ff25cb2-8 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:385`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 385-398 (`const operationRecord = (handler: Operation.WithHandler<Operation.Definition....`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d8ff25cb2-9 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:456`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 456-467 (`const execute = <T>(`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a21812308bc08f4a8d53c4c102368aeabd795241`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 334 uncertain, 281 clean, 0 unanswered
- left for an agentic reviewer: 80 batch(es)

```text
requests: 372 (207 verdicts re-asked with context the model requested)
estimated input tokens: 3064517
billed input tokens: 2945745 (cost $0.1237)
measured chars per token: 3.12
```
