---
branch: HEAD
commit: c3e06dd2f69229a80b5379d0fbc93ec956e46e0a
base: 05283c4caad89751d7582a69a0eace8320c90e34
mode: fast
createdAt: 2026-12-30T15:57:15.808Z
isFinalized: true
groups: 289
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, bounded-live-state, call-effect-api-not-promise-bridge, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, jsdoc-every-exported-api, log-fire-and-forget-rejections, mutate-echo-arrays-with-splice, no-env-vars-in-low-level-modules, no-trivial-wrappers-over-official-apis, no-unused-new-api, one-test-suite-per-module, operations-resolve-database-from-service, options-object-with-defaults, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, story-for-new-ui-component, test-real-scenario-not-narrower-proxy]
reviewId: c3e06dd2
---

_1 error(s), 29 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- c3e06dd2-1 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206
- c3e06dd2-2 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- c3e06dd2-3 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1313
- c3e06dd2-4 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:28
- c3e06dd2-5 - ignored:false-positive - no-trivial-wrappers-over-official-apis - packages/core/compute/compute/src/Agent.test.ts:114
- c3e06dd2-6 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/compute/compute/src/Agent.ts:246
- c3e06dd2-7 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Agent.ts:416
- c3e06dd2-8 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:1057
- c3e06dd2-9 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:71
- c3e06dd2-10 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1
- c3e06dd2-11 - ignored:pre-existing - options-object-with-defaults - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60
- c3e06dd2-12 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-claude/src/agents/AcpAgent.test.ts:143
- c3e06dd2-13 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83
- c3e06dd2-14 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93
- c3e06dd2-15 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:165
- c3e06dd2-16 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:318
- c3e06dd2-17 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:383
- c3e06dd2-18 - ignored:false-positive - bounded-live-state - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:27
- c3e06dd2-19 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- c3e06dd2-20 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- c3e06dd2-21 - ignored:pre-existing - no-env-vars-in-low-level-modules - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135
- c3e06dd2-22 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:93
- c3e06dd2-23 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-coding/src/components/SessionProperties/SessionProperties.tsx:1
- c3e06dd2-24 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-coding/src/containers/index.ts:1
- c3e06dd2-25 - ignored:false-positive - story-for-new-ui-component - packages/plugins/plugin-coding/src/containers/SessionProperties/SessionProperties.tsx:25
- c3e06dd2-26 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-coding/src/index.ts:1
- c3e06dd2-27 - ignored:false-positive - jsdoc-every-exported-api - packages/plugins/plugin-coding/src/types/CodingCapabilities.ts:20
- c3e06dd2-28 - ignored:intentional - setter-must-not-own-transaction - packages/plugins/plugin-coding/src/Workspace.ts:45
- c3e06dd2-29 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:42
- c3e06dd2-30 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:234

## Issues

# WARN c3e06dd2-1 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 206-224 (`const delegationHarness: DelegationHarness = { pending: [], completed: [] };`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-2 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 330-348 (`const ScriptedTestLayer = (`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-3 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1313`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 1313-1324 (`const researchService = yield* ServiceBroker.resolve(ResearchService.Research...`, location confidence 0.51). Judged with added `imports, test` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-4 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:28`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 28-39 (`export const prepareSessionDelegation = (`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-5 no-trivial-wrappers-over-official-apis `packages/core/compute/compute/src/Agent.test.ts:114`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.81. The likeliest place is lines 114-125 (`set(project, ColorAnnotation, 'red');`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-6 mutate-echo-arrays-with-splice `packages/core/compute/compute/src/Agent.ts:246`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.92. The likeliest place is lines 246-270 (`});`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-7 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Agent.ts:416`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 416-432 (`export const loadTasks = (session: Session): Effect.Effect<Task.Task[], never...`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-8 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:1057`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 1057-1077 (`decision D-4: Enter in the `@` menu picks the row on screen and drops the sea...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-9 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:71`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.94. The likeliest place is lines 71-82 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-10 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-20 (`import { execFile } from 'node:child_process';`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-11 options-object-with-defaults `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.80. The likeliest place is lines 60-71 (`export const ensure = async (`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-12 per-test-mutable-fixtures `packages/plugins/plugin-claude/src/agents/AcpAgent.test.ts:143`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.80. The likeliest place is lines 143-154 (`describe('AcpAgent', () => {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-13 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 83-94 (`static make = (options: { idleTimeout?: Duration.Input } = {}): Effect.Effect...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-14 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 93-104 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-15 operations-resolve-database-from-service `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:165`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.80. The likeliest place is lines 165-176 (`database: (id) => client.spaces.get(id)?.db,`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:318`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 318-329 (`const sweepWorktrees = ({`, location confidence 0.13). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-17 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:383`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.90. The likeliest place is lines 383-394 (`const probe = (`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c3e06dd2-18 bounded-live-state `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:27`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.82. The likeliest place is lines 27-38 (`protocolVersion: acp.PROTOCOL_VERSION,`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-19 log-fire-and-forget-rejections `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 99-110 (`void client`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-20 error-messages-carry-context `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.88. The likeliest place is lines 99-110 (`void client`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-21 no-env-vars-in-low-level-modules `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135`

System One judges this a likely violation of `no-env-vars-in-low-level-modules` (A low-level module reads its config from constructor params, never the environment), p=0.82. The likeliest place is lines 135-145 (`const echoed = text.startsWith('env:') ? (process.env[text.slice('env:'.lengt...`, location confidence 1.00). Judged with added `importers, package` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-22 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:93`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.87. The likeliest place is lines 93-100 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-23 barrel-imports-not-internal-paths `packages/plugins/plugin-coding/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.82. The likeliest place is lines 1-16 (`import * as Schema from 'effect/Schema';`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-24 no-unused-new-api `packages/plugins/plugin-coding/src/containers/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.84. The likeliest place is lines 1-9 (`import { lazy } from 'react';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-25 story-for-new-ui-component `packages/plugins/plugin-coding/src/containers/SessionProperties/SessionProperties.tsx:25`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.91. The likeliest place is lines 25-36 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-26 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-coding/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 1-9 (`export * as CodingPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-27 jsdoc-every-exported-api `packages/plugins/plugin-coding/src/types/CodingCapabilities.ts:20`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.84. The likeliest place is lines 20-30 (`export type LocalFolders = {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-28 setter-must-not-own-transaction `packages/plugins/plugin-coding/src/Workspace.ts:45`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.87. The likeliest place is lines 45-56 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-29 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:42`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.80. The likeliest place is lines 42-53 (`describe('dev shell operations', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c3e06dd2-30 flat-layer-composition `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:234`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 234-245 (`const { handler } = yield* OperationHandlerSet.getHandler(DevShellOperationHa...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `05283c4caad89751d7582a69a0eace8320c90e34`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 30 violations written to fragments, 577 uncertain, 1754 clean, 0 unanswered
- left for an agentic reviewer: 125 batch(es)

```text
requests: 1018 (367 verdicts re-asked with context the model requested)
estimated input tokens: 8212635
billed input tokens: 7702894 (cost $0.3235)
measured chars per token: 3.20
```
