---
branch: HEAD
commit: e48fa3a942fe4a734200d8bb82b03b0f56a84057
base: 4fc364cc73d2ece976d089db65ceff2be1c97b99
mode: fast
createdAt: 2026-12-28T02:20:06.612Z
isFinalized: true
groups: 305
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, bounded-live-state, call-effect-api-not-promise-bridge, check-the-platform-first, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, jsdoc-every-exported-api, log-fire-and-forget-rejections, mutate-echo-arrays-with-splice, namespace-brand-key-prefixing, no-env-vars-in-low-level-modules, no-unused-new-api, one-name-one-export-per-concept, one-test-suite-per-module, operations-resolve-database-from-service, options-object-with-defaults, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, story-for-new-ui-component, test-real-scenario-not-narrower-proxy]
reviewId: e48fa3a9
---

_1 error(s), 36 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- e48fa3a9-1 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206
- e48fa3a9-2 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- e48fa3a9-3 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:997
- e48fa3a9-4 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:422
- e48fa3a9-5 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:925
- e48fa3a9-6 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:28
- e48fa3a9-7 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/compute/compute/src/Agent.ts:222
- e48fa3a9-8 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Agent.ts:804
- e48fa3a9-9 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- e48fa3a9-10 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:59
- e48fa3a9-11 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:71
- e48fa3a9-12 - ignored:pre-existing - check-the-platform-first - packages/plugins/plugin-claude/PLUGIN.mdl:216
- e48fa3a9-13 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1
- e48fa3a9-14 - ignored:pre-existing - options-object-with-defaults - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60
- e48fa3a9-15 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/AcpAgent.test.ts:90
- e48fa3a9-16 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93
- e48fa3a9-17 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:165
- e48fa3a9-18 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:315
- e48fa3a9-19 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:380
- e48fa3a9-20 - ignored:false-positive - bounded-live-state - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:27
- e48fa3a9-21 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- e48fa3a9-22 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- e48fa3a9-23 - ignored:pre-existing - no-env-vars-in-low-level-modules - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135
- e48fa3a9-24 - resolved - inline-obj-parent - packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40
- e48fa3a9-25 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:90
- e48fa3a9-26 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/types/index.ts:1
- e48fa3a9-27 - resolved - inline-obj-parent - packages/plugins/plugin-coding/src/capabilities/migrate-project-folders.test.ts:31
- e48fa3a9-28 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-coding/src/components/SessionProperties/SessionProperties.tsx:1
- e48fa3a9-29 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-coding/src/containers/index.ts:1
- e48fa3a9-30 - ignored:false-positive - story-for-new-ui-component - packages/plugins/plugin-coding/src/containers/SessionProperties/SessionProperties.tsx:25
- e48fa3a9-31 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-coding/src/index.ts:1
- e48fa3a9-32 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-coding/src/plugin.test.ts:33
- e48fa3a9-33 - resolved - jsdoc-every-exported-api - packages/plugins/plugin-coding/src/translations.ts:9
- e48fa3a9-34 - ignored:false-positive - one-name-one-export-per-concept - packages/plugins/plugin-coding/src/types/CodingCapabilities.ts:20
- e48fa3a9-35 - ignored:false-positive - jsdoc-every-exported-api - packages/plugins/plugin-coding/src/types/CodingCapabilities.ts:20
- e48fa3a9-36 - ignored:intentional - setter-must-not-own-transaction - packages/plugins/plugin-coding/src/Workspace.ts:44
- e48fa3a9-37 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:40

## Issues

# WARN e48fa3a9-1 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 206-224 (`const delegationHarness: DelegationHarness = { pending: [], completed: [] };`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-2 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 330-349 (`const ScriptedTestLayer = (`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-3 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:997`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 997-1008 (`delegationHarness.pending = [{ id: 'task-1', input: 'forty-two' }];`, location confidence 0.68). Judged with added `imports, test` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-4 error-messages-carry-context `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:422`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 422-445 (`return yield* Effect.die(new Error('A session on EDGE cannot be opened with a...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-5 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:925`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 925-945 (`const withDatabaseOf = <A, E>(`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:28`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 28-39 (`export const prepareSessionDelegation = (`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-7 mutate-echo-arrays-with-splice `packages/core/compute/compute/src/Agent.ts:222`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.92. The likeliest place is lines 222-244 (`}`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-8 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Agent.ts:804`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 804-827 (`const currentConversation: Effect.Effect<Obj.Unknown, NoCurrentSessionError, ...`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-9 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.81. The likeliest place is lines 985-1008 (`date: 2026-10-21`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-10 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:59`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.84. The likeliest place is lines 59-70 (`sender: { role: 'event', name: 'context' },`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-11 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:71`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.95. The likeliest place is lines 71-82 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-12 check-the-platform-first `packages/plugins/plugin-claude/PLUGIN.mdl:216`

System One judges this a likely violation of `check-the-platform-first` (Prefer what the platform provides, and record how mature it is), p=0.81. The likeliest place is lines 216-239 (`429, where the server says it did not act, is retried`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-13 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-20 (`import { execFile } from 'node:child_process';`, location confidence 0.48). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-14 options-object-with-defaults `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.83. The likeliest place is lines 60-71 (`export const ensure = async (`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-15 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/AcpAgent.test.ts:90`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 90-101 (`const awaitEvents = <A>(feed: Feed.Feed, find: (events: readonly Trajectory.E...`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-16 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 93-104 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-17 operations-resolve-database-from-service `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:165`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.84. The likeliest place is lines 165-176 (`database: (id) => client.spaces.get(id)?.db,`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-18 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:315`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 315-326 (`const sweepWorktrees = ({`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-19 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:380`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.89. The likeliest place is lines 380-391 (`const probe = (`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e48fa3a9-20 bounded-live-state `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:27`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.82. The likeliest place is lines 27-38 (`protocolVersion: acp.PROTOCOL_VERSION,`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-21 log-fire-and-forget-rejections `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 99-110 (`void client`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-22 error-messages-carry-context `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.88. The likeliest place is lines 99-110 (`void client`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-23 no-env-vars-in-low-level-modules `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135`

System One judges this a likely violation of `no-env-vars-in-low-level-modules` (A low-level module reads its config from constructor params, never the environment), p=0.81. The likeliest place is lines 135-145 (`const echoed = text.startsWith('env:') ? (process.env[text.slice('env:'.lengt...`, location confidence 1.00). Judged with added `importers, package` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-24 inline-obj-parent `packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.80. The likeliest place is lines 40-51 (`});`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-25 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:90`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.88. The likeliest place is lines 90-97 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-26 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/types/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-12 (`export * as ClaudeAgentOperation from './ClaudeAgentOperation.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-27 inline-obj-parent `packages/plugins/plugin-coding/src/capabilities/migrate-project-folders.test.ts:31`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.81. The likeliest place is lines 31-42 (`describe('migrateProjectFolders', () => {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-28 barrel-imports-not-internal-paths `packages/plugins/plugin-coding/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.82. The likeliest place is lines 1-16 (`import * as Schema from 'effect/Schema';`, location confidence 0.81). Judged with added `imports, public-api` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-29 no-unused-new-api `packages/plugins/plugin-coding/src/containers/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 1-9 (`import { lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-30 story-for-new-ui-component `packages/plugins/plugin-coding/src/containers/SessionProperties/SessionProperties.tsx:25`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 25-36 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-31 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-coding/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.86. The likeliest place is lines 1-9 (`export * as CodingPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-32 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-coding/src/plugin.test.ts:33`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 33-44 (`const composer = () => [`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-33 jsdoc-every-exported-api `packages/plugins/plugin-coding/src/translations.ts:9`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.92. The likeliest place is lines 9-22 (`export const translations = [`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-34 one-name-one-export-per-concept `packages/plugins/plugin-coding/src/types/CodingCapabilities.ts:20`

System One judges this a likely violation of `one-name-one-export-per-concept` (One name and one export path per concept), p=0.80. The likeliest place is lines 20-30 (`export type LocalFolders = {`, location confidence 0.98). Judged with added `diff, siblings, similar` context after a first pass of 0.74. This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-35 jsdoc-every-exported-api `packages/plugins/plugin-coding/src/types/CodingCapabilities.ts:20`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.89. The likeliest place is lines 20-30 (`export type LocalFolders = {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-36 setter-must-not-own-transaction `packages/plugins/plugin-coding/src/Workspace.ts:44`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.84. The likeliest place is lines 44-55 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN e48fa3a9-37 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:40`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.80. The likeliest place is lines 40-51 (`describe('dev shell operations', () => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4fc364cc73d2ece976d089db65ceff2be1c97b99`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 37 violations written to fragments, 594 uncertain, 2044 clean, 0 unanswered
- left for an agentic reviewer: 136 batch(es)

```text
requests: 1149 (374 verdicts re-asked with context the model requested)
estimated input tokens: 9144167
billed input tokens: 8485792 (cost $0.3564)
measured chars per token: 3.23
```
