---
branch: dm/stoic-meitner-ts15dn
commit: b8495f42efb5707fd41ded1919b206c8ec4e32e8
base: 5495bdcfc91ae0738971ae849d3454c15776ce14
mode: fast
createdAt: 2026-12-24T13:26:46.753Z
isFinalized: true
groups: 196
rules: [code-not-in-strings, deprecated-tag-must-be-accurate, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, flat-layer-composition, keep-parallel-apis-structurally-aligned, log-fire-and-forget-rejections, namespace-export-with-internal-hiding, no-casts, no-env-vars-in-low-level-modules, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code, test-real-scenario-not-narrower-proxy]
reviewId: b8495f42
---

_4 error(s), 18 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b8495f42-1 - ignored:false-positive - no-try-catch-in-effect-code - packages/apps/composer-app/src/util/offer-client-services.ts:30
- b8495f42-2 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/mesh/websocket-rpc/src/index.ts:1
- b8495f42-3 - ignored:pre-existing - flat-layer-composition - packages/devtools/cli/src/bin.ts:243
- b8495f42-4 - ignored:pre-existing - no-casts - packages/devtools/cli/src/bin.ts:291
- b8495f42-5 - ignored:pre-existing - effect-requirement-type-not-erased - packages/devtools/cli/src/bin.ts:291
- b8495f42-6 - ignored:intentional - code-not-in-strings - packages/devtools/cli/src/commands/eval.test.ts:42
- b8495f42-7 - ignored:pre-existing - no-casts - packages/devtools/cli/src/commands/reset.ts:28
- b8495f42-8 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/devtools/cli/src/commands/reset.ts:77
- b8495f42-9 - resolved - effect-fn-not-hand-wrapped-gen - packages/devtools/cli/src/host.ts:50
- b8495f42-10 - ignored:false-positive - no-mixed-promise-effect-lifecycle - packages/devtools/cli/src/host.ts:62
- b8495f42-11 - ignored:false-positive - no-env-vars-in-low-level-modules - packages/e2e/cli-e2e/src/dx.ts:20
- b8495f42-12 - ignored:intentional - code-not-in-strings - packages/e2e/cli-e2e/src/playwright/dx-host.spec.ts:73
- b8495f42-13 - ignored:pre-existing - no-casts - packages/plugins/plugin-client/src/commands/profile/import.ts:59
- b8495f42-14 - ignored:pre-existing - deprecated-tag-must-be-accurate - packages/sdk/client-protocol/src/config.ts:9
- b8495f42-15 - ignored:pre-existing - no-casts - packages/sdk/client-protocol/src/service-rpc.ts:282
- b8495f42-16 - ignored:false-positive - no-try-catch-in-effect-code - packages/sdk/client/src/services/socket.ts:52
- b8495f42-17 - ignored:false-positive - no-try-catch-in-effect-code - packages/sdk/host-bridge/src/address.ts:21
- b8495f42-18 - ignored:intentional - keep-parallel-apis-structurally-aligned - packages/sdk/host-bridge/src/app/dev-server.ts:23
- b8495f42-19 - ignored:false-positive - log-fire-and-forget-rejections - packages/sdk/host-bridge/src/app/tauri.ts:29
- b8495f42-20 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/sdk/host-bridge/src/bridge.test.ts:165
- b8495f42-21 - ignored:false-positive - error-messages-carry-context - packages/sdk/host-bridge/src/bridge.test.ts:189
- b8495f42-22 - resolved - namespace-export-with-internal-hiding - packages/sdk/host-bridge/src/index.ts:1

## Issues

# WARN b8495f42-1 no-try-catch-in-effect-code `packages/apps/composer-app/src/util/offer-client-services.ts:30`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 30-41 (`const { registerDevServerHost, registerTauriHost } = await import('@dxos/host...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-2 namespace-export-with-internal-hiding `packages/core/mesh/websocket-rpc/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.94. The likeliest place is lines 1-9 (`export * from './client.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-3 flat-layer-composition `packages/devtools/cli/src/bin.ts:243`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 243-254 (`Effect.gen(function* () {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b8495f42-4 no-casts `packages/devtools/cli/src/bin.ts:291`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 291-302 (`) as Effect.Effect<void, unknown>;`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-5 effect-requirement-type-not-erased `packages/devtools/cli/src/bin.ts:291`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.82. The likeliest place is lines 291-302 (`) as Effect.Effect<void, unknown>;`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-6 code-not-in-strings `packages/devtools/cli/src/commands/eval.test.ts:42`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.89. The likeliest place is lines 42-53 (`await flush();`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b8495f42-7 no-casts `packages/devtools/cli/src/commands/reset.ts:28`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.80. The likeliest place is lines 28-42 (`const removeIfExists = async (dir: string): Promise<boolean> => {`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-8 effect-fn-not-hand-wrapped-gen `packages/devtools/cli/src/commands/reset.ts:77`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 77-88 (`export const reset = Command.make(`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-9 effect-fn-not-hand-wrapped-gen `packages/devtools/cli/src/host.ts:50`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 50-61 (`export const openHost = (value: string, localConfig: Config): Effect.Effect<H...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-10 no-mixed-promise-effect-lifecycle `packages/devtools/cli/src/host.ts:62`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 62-73 (`});`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-11 no-env-vars-in-low-level-modules `packages/e2e/cli-e2e/src/dx.ts:20`

System One judges this a likely violation of `no-env-vars-in-low-level-modules` (A low-level module reads its config from constructor params, never the environment), p=0.82. The likeliest place is lines 20-31 (`export const runDx = (args: string[], { host, home }: DxOptions): Promise<DxR...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-12 code-not-in-strings `packages/e2e/cli-e2e/src/playwright/dx-host.spec.ts:73`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.95. The likeliest place is lines 73-87 (`const Document = yield* Database.resolve('dxn:org.dxos.type.document');`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b8495f42-13 no-casts `packages/plugins/plugin-client/src/commands/profile/import.ts:59`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 59-70 (`dataRoot: fullPath,`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-14 deprecated-tag-must-be-accurate `packages/sdk/client-protocol/src/config.ts:9`

System One judges this a likely violation of `deprecated-tag-must-be-accurate` (`@deprecated` needs a named replacement; a transitional API needs the tag), p=0.84. The likeliest place is lines 9-17 (`export const DEFAULT_SHELL_CHANNEL = 'dxos:shell';`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b8495f42-15 no-casts `packages/sdk/client-protocol/src/service-rpc.ts:282`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 282-294 (`export const makeClientServicesRpcFromRouter: Effect.Effect<`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-16 no-try-catch-in-effect-code `packages/sdk/client/src/services/socket.ts:52`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 52-63 (`await Promise.race([opened.then(() => proxy.open()), lost]);`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-17 no-try-catch-in-effect-code `packages/sdk/host-bridge/src/address.ts:21`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 21-35 (`const webSocketAddress = (value: string): HostAddress => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-18 keep-parallel-apis-structurally-aligned `packages/sdk/host-bridge/src/app/dev-server.ts:23`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.80. The likeliest place is lines 23-34 (`export const registerDevServerHost = ({`, location confidence 0.63). Judged with added `siblings, similar` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-19 log-fire-and-forget-rejections `packages/sdk/host-bridge/src/app/tauri.ts:29`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.89. The likeliest place is lines 29-40 (`export const registerTauriHost = async ({ services, core }: RegisterTauriHost...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-20 test-real-scenario-not-narrower-proxy `packages/sdk/host-bridge/src/bridge.test.ts:165`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 165-176 (`const startShell = async () => {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-21 error-messages-carry-context `packages/sdk/host-bridge/src/bridge.test.ts:189`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 189-200 (`const invoke = async (command: string, args?: any, options?: { headers: Recor...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8495f42-22 namespace-export-with-internal-hiding `packages/sdk/host-bridge/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.95. The likeliest place is lines 1-8 (`export * from './address.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Why findings were dismissed

- b8495f42-1: plain async code at the browser boundary, with no Effect in it.
- b8495f42-6: `dx eval` takes its program as a string argument, which is what the test covers.
- b8495f42-10: `ClientServicesProvider` is a Promise interface; `openHost` wraps it at that boundary.
- b8495f42-11: end-to-end harness that builds the environment of a child process.
- b8495f42-12: `dx eval` takes its program as a string argument, which is what the test covers.
- b8495f42-16: Promise-based class; the catch closes the socket and rethrows.
- b8495f42-17: synchronous parser; rethrows as a typed error with the value in it.
- b8495f42-18: the page can withdraw from a dev server, while the shell listens for as long as its window lives and is set up by an async call.
- b8495f42-19: the chained copy swallows only so that the next send runs; the same rejection reaches the caller through `await sent`.
- b8495f42-20: covers the page side only; `dx_host.rs` has its own tests over a real socket.
- b8495f42-21: a stand-in shell inside the test, not shipped code.

The `pre-existing` findings point at lines this branch does not change.

### System One pass

- model: jev-latest
- base for context: `5495bdcfc91ae0738971ae849d3454c15776ce14`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 22 violations written to fragments, 230 uncertain, 1303 clean, 0 unanswered
- left for an agentic reviewer: 80 batch(es)

```text
requests: 662 (139 verdicts re-asked with context the model requested)
estimated input tokens: 3695873
billed input tokens: 3466343 (cost $0.1456)
measured chars per token: 3.20
```
