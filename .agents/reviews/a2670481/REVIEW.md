---
branch: dm/zealous-hopper-xm4bhh
commit: a2670481c9591f049fd279c02185f5d62907a0e9
base: 56b78ea9959d6b262dfaa74179d31097e275c519
mode: fast
createdAt: 2026-12-04T12:55:35.266Z
isFinalized: true
groups: 278
rules: [atom-lifetime-bound-to-owner, bounded-live-state, code-not-in-strings, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, namespace-export-with-internal-hiding, no-casts, no-try-catch-in-effect-code, one-test-suite-per-module, options-object-with-defaults, store-events-not-projections, test-real-scenario-not-narrower-proxy, use-context-scoped-cancellation]
reviewId: a2670481
---

_2 error(s), 30 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- a2670481-1 - resolved - log-fire-and-forget-rejections - packages/core/compute/compute-runtime/src/node-machine.ts:54
- a2670481-2 - ignored:intentional - test-real-scenario-not-narrower-proxy - packages/core/compute/compute-runtime/src/tauri-machine.test.ts:18
- a2670481-3 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/tauri-machine.ts:192
- a2670481-4 - resolved - log-fire-and-forget-rejections - packages/core/compute/compute-runtime/src/tauri-machine.ts:228
- a2670481-5 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- a2670481-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:386
- a2670481-7 - ignored:intentional - flat-layer-composition - packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:404
- a2670481-8 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-claude/src/process/ClaudeCodeProcess.test.ts:78
- a2670481-9 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:29
- a2670481-10 - ignored:intentional - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:91
- a2670481-11 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-dev-shell/src/types/DevShellOperation.ts:1
- a2670481-12 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-sandbox/src/capabilities/local-launcher.ts:104
- a2670481-13 - ignored:pre-existing - store-events-not-projections - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:305
- a2670481-14 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:449
- a2670481-15 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:473
- a2670481-16 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:521
- a2670481-17 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-sandbox/src/local/server.ts:136
- a2670481-18 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-sandbox/src/local/server.ts:341
- a2670481-19 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-sandbox/src/services/layer.ts:100
- a2670481-20 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-sandbox/src/services/sandbox-machine.ts:13
- a2670481-21 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-sandbox/src/services/sandbox-provider.ts:156
- a2670481-22 - ignored:false-positive - options-object-with-defaults - packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:84
- a2670481-23 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:435
- a2670481-24 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-sandbox/src/skills/functions/download-file.ts:25
- a2670481-25 - ignored:pre-existing - bounded-live-state - packages/plugins/plugin-sandbox/src/skills/functions/download-file.ts:37
- a2670481-26 - ignored:intentional - code-not-in-strings - packages/plugins/plugin-sandbox/src/vite-plugin/sandbox-vite-plugin.ts:30
- a2670481-27 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/app-framework/src/common/capabilities.ts:363
- a2670481-28 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:140
- a2670481-29 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:260
- a2670481-30 - ignored:pre-existing - flat-layer-composition - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:320
- a2670481-31 - ignored:pre-existing - no-casts - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:356
- a2670481-32 - ignored:pre-existing - effect-requirement-type-not-erased - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:356

## Issues

# WARN a2670481-1 log-fire-and-forget-rejections `packages/core/compute/compute-runtime/src/node-machine.ts:54`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.85. The likeliest place is lines 54-65 (`const started = Date.now();`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

Resolved: the stdin write and close rejections are now logged.

# WARN a2670481-2 test-real-scenario-not-narrower-proxy `packages/core/compute/compute-runtime/src/tauri-machine.test.ts:18`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.86. The likeliest place is lines 18-29 (`const createCommand: TauriMachine.CreateCommand = async (script, { cwd, env }...`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the test does not claim end-to-end coverage; it drives the machine through a fake shell plugin backed by real bash, and says so.

# WARN a2670481-3 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/tauri-machine.ts:192`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 192-203 (`const start = (`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

Resolved: `start` is an `Effect.fn`.

# WARN a2670481-4 log-fire-and-forget-rejections `packages/core/compute/compute-runtime/src/tauri-machine.ts:228`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.87. The likeliest place is lines 228-237 (`exited: Deferred.await(exited),`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

Resolved: a failed kill is logged.

# WARN a2670481-5 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.82. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.96). Judged with added `imports, public-api, siblings` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-6 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:386`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 386-397 (`const operationRecord = (handler: Operation.WithHandler<Operation.Definition....`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-7 flat-layer-composition `packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:404`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 404-417 (`const withCapabilities = (`, location confidence 0.98). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

Ignored: two independent provisions on one handler effect, with no nested `Layer.provide`; there is no layer graph to flatten.

# WARN a2670481-8 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-claude/src/process/ClaudeCodeProcess.test.ts:78`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 78-89 (`describe('ClaudeCodeProcess', () => {`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-9 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:29`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.83. The likeliest place is lines 29-40 (`describe('dev shell operations', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-10 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:91`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 91-99 (`const isText = (bytes: Uint8Array): boolean => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

Ignored: `isText` is a plain synchronous helper, not Effect code; `TextDecoder` reports invalid UTF-8 only by throwing.

# WARN a2670481-11 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-dev-shell/src/types/DevShellOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

Ignored: false positive; the module keeps its `@import-as-namespace` directive, filename and namespace re-export, and the added line is an ordinary namespace import.

# WARN a2670481-12 log-fire-and-forget-rejections `packages/plugins/plugin-sandbox/src/capabilities/local-launcher.ts:104`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.88. The likeliest place is lines 104-114 (`stopping = true;`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-13 store-events-not-projections `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:305`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.84. The likeliest place is lines 305-328 (`#ensureRecord(`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

Ignored: this PR changed these lines only by renaming the error type (`SandboxError` to `MachineError`); the logic flagged is pre-existing.

# WARN a2670481-14 code-not-in-strings `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:449`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.84. The likeliest place is lines 449-472 (`#runScript(`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

Ignored: this PR changed these lines only by renaming the error type (`SandboxError` to `MachineError`); the logic flagged is pre-existing.

# WARN a2670481-15 log-fire-and-forget-rejections `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:473`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.82. The likeliest place is lines 473-496 (`entry.manager.cleanupAfterCommand();`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

Ignored: this PR changed these lines only by renaming the error type (`SandboxError` to `MachineError`); the logic flagged is pre-existing.

# WARN a2670481-16 use-context-scoped-cancellation `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:521`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.83. The likeliest place is lines 521-544 (`}`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

Ignored: this PR changed these lines only by renaming the error type (`SandboxError` to `MachineError`); the logic flagged is pre-existing.

# WARN a2670481-17 no-try-catch-in-effect-code `packages/plugins/plugin-sandbox/src/local/server.ts:136`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 136-147 (`} catch (error) {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-18 error-messages-carry-context `packages/plugins/plugin-sandbox/src/local/server.ts:341`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 341-345 (`throw new Error('request body must be a JSON object');`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-19 error-messages-carry-context `packages/plugins/plugin-sandbox/src/services/layer.ts:100`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.87. The likeliest place is lines 100-113 (`const edgeContext = (capabilities: CapabilityManager.CapabilityManager) => ()...`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

Ignored: moved verbatim from the removed `SandboxService` layer; the message names what is missing, and there is no identifier to add.

# WARN a2670481-20 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-sandbox/src/services/sandbox-machine.ts:13`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.90. The likeliest place is lines 13-24 (`export const sandboxMachine = (sandbox: Ref.Ref<Sandbox.Sandbox>) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

Resolved: `sandboxMachine` is an `Effect.fn`.

# WARN a2670481-21 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-sandbox/src/services/sandbox-provider.ts:156`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 156-167 (`const fromJob = (job: SandboxBackend.Job, from?: MachineService.OutputOffsets...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

Resolved: `fromJob` is an `Effect.fn`.

# WARN a2670481-22 options-object-with-defaults `packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:84`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.86. The likeliest place is lines 84-102 (`export type ExposePortOptions = MachineService.ExposePortOptions;`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

Ignored: false positive; the flagged lines are a type alias and timeout constants, not a function with positional config.

# WARN a2670481-23 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:435`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 435-446 (`const execute = <T>(`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-24 inline-obj-parent `packages/plugins/plugin-sandbox/src/skills/functions/download-file.ts:25`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.86. The likeliest place is lines 25-36 (`const blob = yield* Blob.fromBytes(bytes, { type });`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# ERROR a2670481-25 bounded-live-state `packages/plugins/plugin-sandbox/src/skills/functions/download-file.ts:37`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.84. The likeliest place is lines 37-43 (`yield* DefaultParent.add({ object: fileObj });`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-26 code-not-in-strings `packages/plugins/plugin-sandbox/src/vite-plugin/sandbox-vite-plugin.ts:30`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.92. The likeliest place is lines 30-41 (`const { runSidecar } = await import(process.env.DX_SANDBOX_HELPER_MODULE);`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the two-line loader runs the helper in a fresh Node process, as plugin-dev-shell's agent host does; the helper's code lives in `local/sidecar.ts`, not in the string.

# WARN a2670481-27 effect-fn-not-hand-wrapped-gen `packages/sdk/app-framework/src/common/capabilities.ts:363`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.91. The likeliest place is lines 363-374 (`export const getAtomValue = <T>(`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-28 atom-lifetime-bound-to-owner `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:140`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.89. The likeliest place is lines 140-151 (`export const fromStack = (`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-29 no-try-catch-in-effect-code `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:260`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 260-271 (`} catch {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-30 flat-layer-composition `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:320`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 320-331 (`Layer.mergeAll(`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# ERROR a2670481-31 no-casts `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:356`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 356-367 (`Effect.flatMap(ProcessManager.ProcessManagerService, Effect.succeed) as Effec...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

# WARN a2670481-32 effect-requirement-type-not-erased `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:356`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.88. The likeliest place is lines 356-367 (`Effect.flatMap(ProcessManager.ProcessManagerService, Effect.succeed) as Effec...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

Ignored: the flagged lines are not part of this PR's change (pre-existing code in a touched file).

## Appendix

### System One pass

- model: jev-latest
- base for context: `56b78ea9959d6b262dfaa74179d31097e275c519`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 32 violations written to fragments, 435 uncertain, 2197 clean, 0 unanswered
- left for an agentic reviewer: 102 batch(es)

```text
requests: 1093 (289 verdicts re-asked with context the model requested)
estimated input tokens: 7612282
billed input tokens: 7010048 (cost $0.2944)
measured chars per token: 3.26
```
