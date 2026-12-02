---
branch: claude/composer-coding-lz1sx2
commit: 3d6dd17909c5be570728ef1fbde7f606a9d2570f
base: 94efc6d7a3614af29c16258991365495583e50ba
mode: fast
createdAt: 2026-12-02T13:09:59.313Z
isFinalized: true
groups: 216
rules: [atom-lifetime-bound-to-owner, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, log-fire-and-forget-rejections, namespace-brand-key-prefixing, no-mixed-promise-effect-lifecycle, no-sleep-in-test, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, operations-resolve-database-from-service, retries-via-schedule-with-evidence, setter-must-not-own-transaction, test-asserts-real-behavior, test-real-scenario-not-narrower-proxy]
reviewId: 3d6dd17909
---

_0 error(s), 32 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 3d6dd17909-1 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/claude-code/AcpAgent.test.ts:89
- 3d6dd17909-2 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/claude-code/AcpAgent.ts:80
- 3d6dd17909-3 - ignored - import-as-namespace-is-all-or-nothing - packages/core/compute/agent-runtime/src/claude-code/AcpSession.ts:1
- 3d6dd17909-4 - ignored - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-runtime/src/claude-code/AcpSession.ts:35
- 3d6dd17909-5 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/claude-code/AcpSession.ts:59
- 3d6dd17909-6 - ignored - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/claude-code/ClaudeCodeProcess.test.ts:13
- 3d6dd17909-7 - ignored - import-as-namespace-is-all-or-nothing - packages/core/compute/agent-runtime/src/claude-code/index.ts:1
- 3d6dd17909-8 - ignored - namespace-brand-key-prefixing - packages/core/compute/agent-runtime/src/claude-code/Projection.ts:1
- 3d6dd17909-9 - ignored - log-fire-and-forget-rejections - packages/core/compute/agent-runtime/src/testing/fake-agent.ts:99
- 3d6dd17909-10 - ignored - error-messages-carry-context - packages/core/compute/agent-runtime/src/testing/fake-agent.ts:99
- 3d6dd17909-11 - ignored - no-sleep-in-test - packages/plugins/plugin-claude/src/agents/claude-code.e2e.test.ts:86
- 3d6dd17909-12 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/claude-tenant.e2e.test.ts:100
- 3d6dd17909-13 - ignored - no-sleep-in-test - packages/plugins/plugin-claude/src/agents/claude-tenant.e2e.test.ts:128
- 3d6dd17909-14 - ignored - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:86
- 3d6dd17909-15 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:158
- 3d6dd17909-16 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:291
- 3d6dd17909-17 - ignored - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:356
- 3d6dd17909-18 - ignored - no-sleep-in-test - packages/plugins/plugin-claude/src/agents/EdgeAgent.test.ts:336
- 3d6dd17909-19 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/EdgeAgent.ts:217
- 3d6dd17909-20 - ignored - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-claude/src/agents/HelperClient.ts:22
- 3d6dd17909-21 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/agents/McpProxy.ts:1
- 3d6dd17909-22 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/McpProxy.ts:94
- 3d6dd17909-23 - ignored - test-asserts-real-behavior - packages/plugins/plugin-claude/src/agents/Protocol.test.ts:11
- 3d6dd17909-24 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/agents/Workspace.ts:1
- 3d6dd17909-25 - ignored - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:58
- 3d6dd17909-26 - ignored - log-fire-and-forget-rejections - packages/plugins/plugin-claude/src/capabilities/agent-launcher.ts:110
- 3d6dd17909-27 - ignored - no-try-catch-in-effect-code - packages/plugins/plugin-claude/src/capabilities/agent-launcher.ts:128
- 3d6dd17909-28 - ignored - no-trivial-wrappers-over-official-apis - packages/plugins/plugin-claude/src/capabilities/claude-code-edge-agent.test.ts:13
- 3d6dd17909-29 - ignored - flat-layer-composition - packages/plugins/plugin-claude/src/e2e/ClaudeCode.e2e.test.ts:200
- 3d6dd17909-30 - ignored - flat-layer-composition - packages/plugins/plugin-claude/src/e2e/ClaudeCodeEdge.e2e.test.ts:142
- 3d6dd17909-31 - ignored - namespace-brand-key-prefixing - packages/plugins/plugin-claude/src/errors.ts:8
- 3d6dd17909-32 - ignored - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-dev-shell/src/vite-plugin/agent-host.test.ts:97

## Issues

# WARN 3d6dd17909-1 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/claude-code/AcpAgent.test.ts:89`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 89-100 (`const awaitEvents = <A>(feed: Feed.Feed, find: (events: readonly Trajectory.E...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/claude-code/AcpAgent.ts:80`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 80-91 (`static make = (options: { idleTimeout?: Duration.Input } = {}): Effect.Effect...`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-3 import-as-namespace-is-all-or-nothing `packages/core/compute/agent-runtime/src/claude-code/AcpSession.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-15 (`import * as acp from '@agentclientprotocol/sdk';`, location confidence 0.59). Judged with added `public-api` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-4 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-runtime/src/claude-code/AcpSession.ts:35`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.89. The likeliest place is lines 35-51 (`export type Session = {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/claude-code/AcpSession.ts:59`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 59-70 (`export const open = ({`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-6 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/claude-code/ClaudeCodeProcess.test.ts:13`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 13-34 (`import { AgentService, type SessionProcessDefinition } from '@dxos/agent-runt...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-7 import-as-namespace-is-all-or-nothing `packages/core/compute/agent-runtime/src/claude-code/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-12 (`export * as AcpAgent from './AcpAgent.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-8 namespace-brand-key-prefixing `packages/core/compute/agent-runtime/src/claude-code/Projection.ts:1`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.85. The likeliest place is lines 1-17 (`import type * as acp from '@agentclientprotocol/sdk';`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-9 log-fire-and-forget-rejections `packages/core/compute/agent-runtime/src/testing/fake-agent.ts:99`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.96. The likeliest place is lines 99-110 (`sessionId,`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-10 error-messages-carry-context `packages/core/compute/agent-runtime/src/testing/fake-agent.ts:99`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.89. The likeliest place is lines 99-110 (`sessionId,`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-11 no-sleep-in-test `packages/plugins/plugin-claude/src/agents/claude-code.e2e.test.ts:86`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 86-97 (`const findRequest = (feed: Feed.Feed) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-12 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/claude-tenant.e2e.test.ts:100`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 100-111 (`const approveRequests = (sessions: AcpAgent.Sessions, chat: Agent.Session, fe...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-13 no-sleep-in-test `packages/plugins/plugin-claude/src/agents/claude-tenant.e2e.test.ts:128`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 128-139 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-14 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:86`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 86-97 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-15 operations-resolve-database-from-service `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:158`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.82. The likeliest place is lines 158-169 (`database: (id) => client.spaces.get(id)?.db,`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:291`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 291-302 (`const sweepWorktrees = ({`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-17 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:356`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.88. The likeliest place is lines 356-367 (`const probe = (`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-18 no-sleep-in-test `packages/plugins/plugin-claude/src/agents/EdgeAgent.test.ts:336`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 336-347 (`return { source: key.source, id: key.id };`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-19 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/EdgeAgent.ts:217`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 217-228 (`const append = (messages: Message.Message[]) =>`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-20 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-claude/src/agents/HelperClient.ts:22`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.83. The likeliest place is lines 22-29 (`export type HelperClient = {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-21 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/agents/McpProxy.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-12 (`import type * as acp from '@agentclientprotocol/sdk';`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-22 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/McpProxy.ts:94`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.90. The likeliest place is lines 94-105 (`offer(chat: string, servers: readonly AcpAgent.McpConnection[], token?: strin...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-23 test-asserts-real-behavior `packages/plugins/plugin-claude/src/agents/Protocol.test.ts:11`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.90. The likeliest place is lines 11-18 (`describe('Protocol', () => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-24 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/agents/Workspace.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-16 (`import { AGENT_KEY_PREFIX } from '@dxos/agent-runtime/claude-code';`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-25 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:58`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.85. The likeliest place is lines 58-65 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-26 log-fire-and-forget-rejections `packages/plugins/plugin-claude/src/capabilities/agent-launcher.ts:110`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.82. The likeliest place is lines 110-121 (`throw error;`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-27 no-try-catch-in-effect-code `packages/plugins/plugin-claude/src/capabilities/agent-launcher.ts:128`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 128-140 (`export const parseReadyLine = (line: string): number => {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-28 no-trivial-wrappers-over-official-apis `packages/plugins/plugin-claude/src/capabilities/claude-code-edge-agent.test.ts:13`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.82. The likeliest place is lines 13-21 (`import { AccessToken } from '@dxos/link';`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-29 flat-layer-composition `packages/plugins/plugin-claude/src/e2e/ClaudeCode.e2e.test.ts:200`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 200-211 (`TestHelpers.provideTestContext,`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-30 flat-layer-composition `packages/plugins/plugin-claude/src/e2e/ClaudeCodeEdge.e2e.test.ts:142`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 142-153 (`Effect.provide(TestLayer),`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-31 namespace-brand-key-prefixing `packages/plugins/plugin-claude/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 8-18 (`export class ClaudeAgentApiError extends BaseError.extend('ClaudeAgentApiErro...`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3d6dd17909-32 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-dev-shell/src/vite-plugin/agent-host.test.ts:97`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 97-108 (`['assistant', 'echo: hello from the page'],`, location confidence 0.54). Judged with added `imports, test` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `94efc6d7a3614af29c16258991365495583e50ba`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 32 violations written to fragments, 445 uncertain, 1519 clean, 0 unanswered
- left for an agentic reviewer: 93 batch(es)

```text
requests: 834 (271 verdicts re-asked with context the model requested)
estimated input tokens: 6144768
billed input tokens: 5703063 (cost $0.2395)
measured chars per token: 3.23
```
