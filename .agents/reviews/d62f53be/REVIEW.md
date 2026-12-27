---
branch: dm/wonderful-ptolemy-w2ridq
commit: d62f53be7d24a1a9a47f4e88a689af467e33d7c1
base: 5dab0a260e8e6326b7897d04f71f8aaedcfa070f
mode: fast
createdAt: 2026-12-14T19:51:24.429Z
isFinalized: true
groups: 174
rules: [attribute-every-decision, declare-optional-services-with-noop-layers, flat-layer-composition, import-as-namespace-is-all-or-nothing, namespace-export-with-internal-hiding, workerd-variant-imports-conditioned-barrel]
reviewId: d62f53be
---

_0 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d62f53be-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/plugin-host-cloudflare/src/HostServices.ts:511
- d62f53be-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:137
- d62f53be-3 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/CallsWire.ts:1
- d62f53be-4 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/plugins/plugin-calls/src/index.ts:1
- d62f53be-5 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-compute-samples/PLUGIN.mdl:73
- d62f53be-6 - resolved - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-compute-samples/src/AgentDemo.ts:1
- d62f53be-7 - resolved - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-compute-samples/src/index.ts:1
- d62f53be-8 - resolved - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-compute-samples/src/Mandelbrot.ts:1
- d62f53be-9 - ignored:false-positive - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-meeting/dx.config.ts:118

## Issues

# WARN d62f53be-1 declare-optional-services-with-noop-layers `packages/core/compute/plugin-host-cloudflare/src/HostServices.ts:511`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.85. The likeliest place is lines 511-522 (`([database, environment]) =>`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-2 flat-layer-composition `packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:137`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 137-148 (`}),`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-3 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/CallsWire.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.92. The likeliest place is lines 1-8 (`export { KEY, make, makeBackend } from './calls/calls-wire.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-4 namespace-export-with-internal-hiding `packages/plugins/plugin-calls/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.82. The likeliest place is lines 1-14 (`export * as CallsPlugin from '#meta';`, location confidence 1.00). Judged with added `imports, public-api, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-5 attribute-every-decision `packages/plugins/plugin-compute-samples/PLUGIN.mdl:73`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 73-80 (`date: 2026-12-14`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-6 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-compute-samples/src/AgentDemo.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-8 (`export * from './processes/agent-demo.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-7 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-compute-samples/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-8 (`export * as AgentDemo from './AgentDemo.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-8 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-compute-samples/src/Mandelbrot.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-8 (`export * from './processes/mandelbrot.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d62f53be-9 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-meeting/dx.config.ts:118`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.83. The likeliest place is lines 118-127 (`roles: [AppSurface.Article],`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5dab0a260e8e6326b7897d04f71f8aaedcfa070f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 224 uncertain, 1008 clean, 0 unanswered
- left for an agentic reviewer: 92 batch(es)

```text
requests: 527 (120 verdicts re-asked with context the model requested)
estimated input tokens: 3002195
billed input tokens: 2800272 (cost $0.1176)
measured chars per token: 3.22
```
