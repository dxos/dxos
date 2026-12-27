---
branch: dm/friendly-davinci-e8ferm
commit: bc67ed7c81883aa264d0ca636767bff77c6cae58
base: a1a3da6a46bbf44af666424fe158279907181805
mode: fast
createdAt: 2026-12-10T12:06:20.148Z
isFinalized: true
groups: 147
rules: [atom-lifetime-bound-to-owner, barrel-imports-not-internal-paths, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, flat-layer-composition, import-as-namespace-is-all-or-nothing, namespace-export-with-internal-hiding, no-casts, no-try-catch-in-effect-code, operations-resolve-database-from-service, use-context-scoped-cancellation]
reviewId: bc67ed7c
---

_2 error(s), 20 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- bc67ed7c-1 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/access-token-resolver.ts:19
- bc67ed7c-2 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/ai.ts:21
- bc67ed7c-3 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/database.ts:15
- bc67ed7c-4 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/hypergraph.ts:18
- bc67ed7c-5 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/operation.ts:20
- bc67ed7c-6 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/registry.ts:19
- bc67ed7c-7 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/trace.ts:17
- bc67ed7c-8 - ignored:pre-existing - operations-resolve-database-from-service - packages/core/compute/compute-runtime/src/edge-services/working-set.ts:13
- bc67ed7c-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/edge-services/working-set.ts:25
- bc67ed7c-10 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute-runtime/src/index.ts:1
- bc67ed7c-11 - ignored:intentional - namespace-export-with-internal-hiding - packages/core/compute/compute-runtime/src/index.ts:13
- bc67ed7c-12 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/protocol.test.ts:402
- bc67ed7c-13 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/protocol.test.ts:553
- bc67ed7c-14 - ignored:false-positive - barrel-imports-not-internal-paths - packages/core/compute/compute-runtime/src/protocol.ts:1
- bc67ed7c-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/protocol.ts:160
- bc67ed7c-16 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/protocol.ts:172
- bc67ed7c-17 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:65
- bc67ed7c-18 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:423
- bc67ed7c-19 - ignored:pre-existing - flat-layer-composition - packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:828
- bc67ed7c-20 - ignored:pre-existing - use-context-scoped-cancellation - packages/core/compute/plugin-host-cloudflare/src/RequestContext.ts:119
- bc67ed7c-21 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:22
- bc67ed7c-22 - ignored:pre-existing - use-context-scoped-cancellation - packages/core/compute/plugin-host-cloudflare/src/testing/TestPlugin.ts:113

## Issues

# WARN bc67ed7c-1 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/access-token-resolver.ts:19`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.89. The likeliest place is lines 19-33 (`export const accessTokenResolver = Service.provide(Credential.AccessTokenReso...`, location confidence 1.00). Judged with added `importers, imports` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-2 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/ai.ts:21`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.91. The likeliest place is lines 21-32 (`export const ai = Service.provide(AiService.AiService, {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-3 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/database.ts:15`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.90. The likeliest place is lines 15-24 (`export const database = Service.provide(Database.Service, {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-4 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/hypergraph.ts:18`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.88. The likeliest place is lines 18-32 (`export const hypergraph = Service.provide(Hypergraph.Service, {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-5 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/operation.ts:20`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 20-31 (`export const operation = Service.provide(Operation.Service, {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-6 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/registry.ts:19`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.89. The likeliest place is lines 19-33 (`export const registry = Service.provide(Registry.Service, {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-7 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/trace.ts:17`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.91. The likeliest place is lines 17-30 (`export const trace = Service.provide(Trace.TraceService, {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-8 operations-resolve-database-from-service `packages/core/compute/compute-runtime/src/edge-services/working-set.ts:13`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.84. The likeliest place is lines 13-24 (`export const handOffWorkingSet = async <T>(`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-9 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/edge-services/working-set.ts:25`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 25-32 (`} finally {`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-10 import-as-namespace-is-all-or-nothing `packages/core/compute/compute-runtime/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.86. The likeliest place is lines 1-12 (`export * as EdgeServices from './edge-services/EdgeServices.ts';`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-11 namespace-export-with-internal-hiding `packages/core/compute/compute-runtime/src/index.ts:13`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.82. The likeliest place is lines 13-24 (`export * from './protocol.ts';`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# ERROR bc67ed7c-12 no-casts `packages/core/compute/compute-runtime/src/protocol.test.ts:402`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.87. The likeliest place is lines 402-425 (`test('decodes an encoded reference for an optional NULLABLE ref field', async...`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-13 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/protocol.test.ts:553`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 553-576 (`return { titles: notes.map((note) => note.title).sort() };`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-14 barrel-imports-not-internal-paths `packages/core/compute/compute-runtime/src/protocol.ts:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.82. The likeliest place is lines 1-12 (`import * as Cause from 'effect/Cause';`, location confidence 0.37). Judged with added `imports, public-api` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-15 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/protocol.ts:160`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 160-171 (`onExcessProperty: 'error',`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# ERROR bc67ed7c-16 no-casts `packages/core/compute/compute-runtime/src/protocol.ts:172`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 172-183 (`const returned: any = await func.handler(dataWithDecodedRefs);`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-17 atom-lifetime-bound-to-owner `packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:65`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.81. The likeliest place is lines 65-76 (`const registry = Registry.make();`, location confidence 0.92). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-18 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:423`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 423-434 (`const operationRecord = (handler: Operation.WithHandler<Operation.Definition....`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-19 flat-layer-composition `packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:828`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 828-848 (`const EchoServerLayer = Layer.mergeAll(`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-20 use-context-scoped-cancellation `packages/core/compute/plugin-host-cloudflare/src/RequestContext.ts:119`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 119-130 (`});`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-21 declare-optional-services-with-noop-layers `packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:22`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.94. The likeliest place is lines 22-33 (`export const agent = Service.provide(Agent.Service, {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN bc67ed7c-22 use-context-scoped-cancellation `packages/core/compute/plugin-host-cloudflare/src/testing/TestPlugin.ts:113`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 113-124 (`const InspectHandler = Inspect.pipe(`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a1a3da6a46bbf44af666424fe158279907181805`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 22 violations written to fragments, 218 uncertain, 928 clean, 0 unanswered
- left for an agentic reviewer: 75 batch(es)

```text
requests: 473 (130 verdicts re-asked with context the model requested)
estimated input tokens: 4028171
billed input tokens: 3744325 (cost $0.1573)
measured chars per token: 3.23
```
