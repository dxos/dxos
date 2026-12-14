---
branch: dm/cool-volta-kklvc2
commit: 9e5679dd91f971f727e728da3f31a95d972ed2e6
base: ed258ce4f638b559c49a9bbec1c477fc7432d62d
mode: fast
createdAt: 2026-12-14T11:57:39.375Z
isFinalized: true
groups: 103
rules: [flat-layer-composition, import-as-namespace-is-all-or-nothing, namespace-export-with-internal-hiding, no-casts]
reviewId: 9e5679dd
---

_1 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 9e5679dd-1 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/ai/src/index.ts:1
- 9e5679dd-2 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/ai/src/index.ts:13
- 9e5679dd-3 - resolved - flat-layer-composition - packages/core/compute/ai/src/protocol/AiProtocolClient.test.ts:180
- 9e5679dd-4 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/ai/src/protocol/index.ts:1
- 9e5679dd-5 - ignored:pre-existing - no-casts - packages/core/mesh/edge-client/src/edge-http-client.ts:718
- 9e5679dd-6 - ignored:pre-existing - flat-layer-composition - packages/core/mesh/edge-client/src/edge-http-client.ts:1102

## Issues

# WARN 9e5679dd-1 import-as-namespace-is-all-or-nothing `packages/core/compute/ai/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-12 (`export * as AiModelResolver from './AiModelResolver.ts';`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9e5679dd-2 namespace-export-with-internal-hiding `packages/core/compute/ai/src/index.ts:13`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.92. The likeliest place is lines 13-24 (`export * as Model from './Model.ts';`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9e5679dd-3 flat-layer-composition `packages/core/compute/ai/src/protocol/AiProtocolClient.test.ts:180`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 180-191 (`Layer.provide(`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9e5679dd-4 import-as-namespace-is-all-or-nothing `packages/core/compute/ai/src/protocol/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.90. The likeliest place is lines 1-8 (`export * as AiProtocol from './AiProtocol.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9e5679dd-5 no-casts `packages/core/mesh/edge-client/src/edge-http-client.ts:718`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 718-741 (`public async uploadFunction(`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9e5679dd-6 flat-layer-composition `packages/core/mesh/edge-client/src/edge-http-client.ts:1102`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 1102-1125 (`this._authHeader = await this._handleUnauthorized(response);`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `ed258ce4f638b559c49a9bbec1c477fc7432d62d`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 165 uncertain, 178 clean, 0 unanswered
- left for an agentic reviewer: 78 batch(es)

```text
requests: 186 (84 verdicts re-asked with context the model requested)
estimated input tokens: 1808824
billed input tokens: 1809923 (cost $0.0760)
measured chars per token: 3.00
```
