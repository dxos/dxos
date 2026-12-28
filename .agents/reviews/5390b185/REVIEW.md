---
branch: HEAD
commit: 5390b185f2b8f4edcdf6b91157c30428ee62b52d
base: 9c966a97008fc1889844f4a02134a3b19ab8b4e4
mode: fast
createdAt: 2026-12-28T01:51:07.044Z
isFinalized: true
groups: 165
rules: [attribute-every-decision, code-not-in-strings, effect-fn-not-hand-wrapped-gen, log-fire-and-forget-rejections, no-sleep-in-test, no-try-catch-in-effect-code, options-object-with-defaults, store-events-not-projections, usage-shapes-the-api, use-context-scoped-cancellation]
reviewId: 5390b185
---

_0 error(s), 15 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 5390b185-1 - ignored:pre-existing - usage-shapes-the-api - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141
- 5390b185-2 - ignored:pre-existing - attribute-every-decision - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297
- 5390b185-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:119
- 5390b185-4 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21
- 5390b185-5 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67
- 5390b185-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22
- 5390b185-7 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77
- 5390b185-8 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.test.ts:227
- 5390b185-9 - ignored:pre-existing - store-events-not-projections - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:306
- 5390b185-10 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:450
- 5390b185-11 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:474
- 5390b185-12 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:522
- 5390b185-13 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-sandbox/src/local/server.ts:137
- 5390b185-14 - ignored:pre-existing - options-object-with-defaults - packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:85
- 5390b185-15 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:436

## Issues

# WARN 5390b185-1 usage-shapes-the-api `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.82. The likeliest place is lines 141-152 (`exec(request: ExecRequest) → ExecResult                                  # [F...`, location confidence 0.15). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-2 attribute-every-decision `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.89. The likeliest place is lines 297-308 (`````, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-3 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:119`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 119-127 (`const isText = (bytes: Uint8Array): boolean => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-4 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 21-29 (`const APPLY_EDITS_PROGRAM = `//`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-5 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 67-70 (`const RUNNER_PROGRAM = ``, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-6 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 22-33 (`export const resolveWithin = (root: string, requested?: string): string => {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-7 no-sleep-in-test `packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.88. The likeliest place is lines 77-88 (`test('kills a script that outruns its timeout, and the group it spawned', asy...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-8 no-sleep-in-test `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.test.ts:227`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.83. The likeliest place is lines 227-238 (`yield* Effect.sleep('6 seconds');`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-9 store-events-not-projections `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:306`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.82. The likeliest place is lines 306-329 (`#ensureRecord(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-10 code-not-in-strings `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:450`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.88. The likeliest place is lines 450-473 (`#runScript(`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-11 log-fire-and-forget-rejections `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:474`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.84. The likeliest place is lines 474-497 (`entry.manager.cleanupAfterCommand();`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-12 use-context-scoped-cancellation `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:522`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 522-545 (`}`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-13 no-try-catch-in-effect-code `packages/plugins/plugin-sandbox/src/local/server.ts:137`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 137-148 (`} catch (error) {`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-14 options-object-with-defaults `packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:85`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.84. The likeliest place is lines 85-103 (`export type ExposePortOptions = MachineService.ExposePortOptions;`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5390b185-15 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:436`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 436-447 (`const execute = <T>(`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `9c966a97008fc1889844f4a02134a3b19ab8b4e4`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 15 violations written to fragments, 301 uncertain, 905 clean, 0 unanswered
- left for an agentic reviewer: 91 batch(es)

```text
requests: 506 (143 verdicts re-asked with context the model requested)
estimated input tokens: 3962738
billed input tokens: 3746719 (cost $0.1574)
measured chars per token: 3.17
```
