---
branch: dm/wonderful-ptolemy-w2ridq
commit: 94539c5809210891dbbab130c7b13eebf657f5a8
base: d57c4d202a5f26925fd5d7bb84c0cc52d5246c8c
mode: fast
createdAt: 2026-12-25T17:58:29.542Z
isFinalized: true
groups: 92
rules: [code-not-in-strings, declare-optional-services-with-noop-layers, flat-layer-composition, namespace-export-with-internal-hiding, no-casts, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code]
reviewId: 94539c58
---

_1 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 94539c58-1 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/agent-code-mode/src/producer.ts:127
- 94539c58-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:151
- 94539c58-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:488
- 94539c58-4 - ignored:pre-existing - no-casts - packages/core/compute/agent-code-mode/src/WorkerSandbox.ts:600
- 94539c58-5 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:129
- 94539c58-6 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:287
- 94539c58-7 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.ts:136
- 94539c58-8 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1

## Issues

# WARN 94539c58-1 declare-optional-services-with-noop-layers `packages/core/compute/agent-code-mode/src/producer.ts:127`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 127-138 (`const sandbox =`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 94539c58-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:151`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 151-162 (`const runtime = Context.add(services, Process.ManagerService, manager);`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 94539c58-3 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:488`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 488-500 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 94539c58-4 no-casts `packages/core/compute/agent-code-mode/src/WorkerSandbox.ts:600`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.91. The likeliest place is lines 600-609 (`const toMessagePort = (port: WorkerThreads.MessagePort): MessagePort => port ...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 94539c58-5 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:129`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 129-140 (`const hostOperations = (`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 94539c58-6 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:287`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.84. The likeliest place is lines 287-298 (`const output = await run(``, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 94539c58-7 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.ts:136`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.95. The likeliest place is lines 136-147 (`const program = ({ code, names }: SandboxInit): string =>`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 94539c58-8 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.80. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.98). Judged with added `imports, public-api, siblings` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `d57c4d202a5f26925fd5d7bb84c0cc52d5246c8c`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 269 uncertain, 231 clean, 0 unanswered
- left for an agentic reviewer: 74 batch(es)

```text
requests: 309 (147 verdicts re-asked with context the model requested)
estimated input tokens: 2856001
billed input tokens: 2691256 (cost $0.1130)
measured chars per token: 3.18
```
