---
branch: worktree-composer-local-coding
commit: 5de4ac9f285fa21a29a6536b08ab00792f8c3ce1
base: e5add47bfbb5193baf4c3d654636167d590dc8ec
mode: fast
createdAt: 2026-12-26T21:52:21.064Z
isFinalized: true
groups: 438
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, bounded-live-state, call-effect-api-not-promise-bridge, code-not-in-strings, declare-optional-services-with-noop-layers, design-tokens-not-raw-spacing-sizing, device-local-state-not-in-space, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, one-test-suite-per-module, operations-resolve-database-from-service, options-object-with-defaults, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, story-for-new-ui-component, test-real-scenario-not-narrower-proxy, usage-shapes-the-api]
reviewId: 5de4ac9f285
---

_5 error(s), 58 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 5de4ac9f285-1 - ignored:intentional - no-try-catch-in-effect-code - packages/apps/composer-app/src/util/offer-client-services.ts:59
- 5de4ac9f285-2 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-code-mode/src/producer.ts:124
- 5de4ac9f285-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- 5de4ac9f285-4 - ignored:false-positive - error-messages-carry-context - packages/core/compute/agent-code-mode/src/producer.ts:525
- 5de4ac9f285-5 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183
- 5de4ac9f285-6 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200
- 5de4ac9f285-7 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1295
- 5de4ac9f285-8 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257
- 5de4ac9f285-9 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73
- 5de4ac9f285-10 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29
- 5de4ac9f285-11 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85
- 5de4ac9f285-12 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138
- 5de4ac9f285-13 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- 5de4ac9f285-14 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 5de4ac9f285-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:212
- 5de4ac9f285-16 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 5de4ac9f285-17 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- 5de4ac9f285-18 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- 5de4ac9f285-19 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:525
- 5de4ac9f285-20 - ignored:false-positive - usage-shapes-the-api - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141
- 5de4ac9f285-21 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297
- 5de4ac9f285-22 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- 5de4ac9f285-23 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/trajectory/Transcript.ts:1
- 5de4ac9f285-24 - ignored:intentional - setter-must-not-own-transaction - packages/core/compute/compute/src/Workspace.ts:43
- 5de4ac9f285-25 - ignored:pre-existing - flat-layer-composition - packages/devtools/cli/src/bin.ts:244
- 5de4ac9f285-26 - ignored:pre-existing - no-casts - packages/devtools/cli/src/bin.ts:256
- 5de4ac9f285-27 - ignored:pre-existing - effect-requirement-type-not-erased - packages/devtools/cli/src/bin.ts:256
- 5de4ac9f285-28 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:1009
- 5de4ac9f285-29 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:147
- 5de4ac9f285-30 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1
- 5de4ac9f285-31 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1
- 5de4ac9f285-32 - ignored:intentional - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1
- 5de4ac9f285-33 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22
- 5de4ac9f285-34 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72
- 5de4ac9f285-35 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31
- 5de4ac9f285-36 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1
- 5de4ac9f285-37 - ignored:false-positive - options-object-with-defaults - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60
- 5de4ac9f285-38 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-claude/src/agents/AcpAgent.test.ts:50
- 5de4ac9f285-39 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83
- 5de4ac9f285-40 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92
- 5de4ac9f285-41 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164
- 5de4ac9f285-42 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314
- 5de4ac9f285-43 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379
- 5de4ac9f285-44 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 5de4ac9f285-45 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 5de4ac9f285-46 - ignored:pre-existing - bounded-live-state - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135
- 5de4ac9f285-47 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40
- 5de4ac9f285-48 - ignored:intentional - device-local-state-not-in-space - packages/plugins/plugin-claude/src/agents/Workspace.ts:40
- 5de4ac9f285-49 - ignored:false-positive - inline-obj-parent - packages/plugins/plugin-claude/src/capabilities/migrate-project-folders.test.ts:31
- 5de4ac9f285-50 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:38
- 5de4ac9f285-51 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170
- 5de4ac9f285-52 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:1
- 5de4ac9f285-53 - ignored:false-positive - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:119
- 5de4ac9f285-54 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21
- 5de4ac9f285-55 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67
- 5de4ac9f285-56 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22
- 5de4ac9f285-57 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77
- 5de4ac9f285-58 - ignored:pre-existing - no-sleep-in-test - packages/sdk/host-bridge/src/bridge.test.ts:239
- 5de4ac9f285-59 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/sdk/host-bridge/src/bridge.test.ts:262
- 5de4ac9f285-60 - ignored:false-positive - error-messages-carry-context - packages/sdk/host-bridge/src/bridge.test.ts:286
- 5de4ac9f285-61 - resolved - error-messages-carry-context - packages/sdk/host-bridge/src/operation-rpc.ts:36
- 5de4ac9f285-62 - ignored:pre-existing - no-casts - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97
- 5de4ac9f285-63 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354

## Issues

# WARN 5de4ac9f285-1 no-try-catch-in-effect-code `packages/apps/composer-app/src/util/offer-client-services.ts:59`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 59-62 (`log.warn('client services not offered to dx', { error });`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-2 declare-optional-services-with-noop-layers `packages/core/compute/agent-code-mode/src/producer.ts:124`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.80. The likeliest place is lines 124-135 (`const dialect = options.dialect ?? sandbox.defaultDialect ?? EffectDialect;`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-3 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-4 error-messages-carry-context `packages/core/compute/agent-code-mode/src/producer.ts:525`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 525-531 (`const toolResultValue = (result: ContentBlock.ToolResult): unknown => {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-5 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 183-199 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-6 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 200-213 (`interface DelegationHarness {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-7 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1295`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.84. The likeliest place is lines 1295-1306 (`ScriptedTestLayer(`, location confidence 0.38). Judged with added `imports, test` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-8 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 257-274 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-9 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 73-84 (`} catch (error) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-10 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 29-40 (`export const prepareSessionDelegation = (`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-11 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 85-96 (`const makeConversation = Effect.gen(function* () {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-12 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.85. The likeliest place is lines 138-155 (`const managingRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-13 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 194-215 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-14 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-15 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:212`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 212-233 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5de4ac9f285-16 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-17 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-18 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-19 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:525`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 525-541 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-20 usage-shapes-the-api `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.81. The likeliest place is lines 141-152 (`exec(request: ExecRequest) → ExecResult                                  # [F...`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-21 attribute-every-decision `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.87. The likeliest place is lines 297-308 (`````, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-22 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.80. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-23 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/trajectory/Transcript.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-12 (`import { type ContentBlock } from '@dxos/types';`, location confidence 0.70). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-24 setter-must-not-own-transaction `packages/core/compute/compute/src/Workspace.ts:43`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.84. The likeliest place is lines 43-54 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-25 flat-layer-composition `packages/devtools/cli/src/bin.ts:244`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 244-255 (`JsonOutput,`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5de4ac9f285-26 no-casts `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-27 effect-requirement-type-not-erased `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.86. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-28 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:1009`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 1009-1021 (````mdl`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-29 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:147`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 147-158 (`AppSurface.companion(AppSurface.Article, Instructions.Instructions),`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-30 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 1-21 (`import { describe, test } from 'vitest';`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-31 barrel-imports-not-internal-paths `packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.84. The likeliest place is lines 1-15 (`import * as Schema from 'effect/Schema';`, location confidence 0.87). Judged with added `imports, public-api` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5de4ac9f285-32 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.85. The likeliest place is lines 1-26 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-33 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 22-33 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-34 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.94. The likeliest place is lines 72-83 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-35 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 31-41 (`const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>`, location confidence 0.51). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-36 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-20 (`import { execFile } from 'node:child_process';`, location confidence 0.76). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-37 options-object-with-defaults `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.80. The likeliest place is lines 60-71 (`export const ensure = async (`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-38 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-claude/src/agents/AcpAgent.test.ts:50`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 50-64 (`const setup = Effect.fn(function* () {`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-39 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 83-94 (`static make = (options: { idleTimeout?: Duration.Input } = {}): Effect.Effect...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-40 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 92-103 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-41 operations-resolve-database-from-service `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.83. The likeliest place is lines 164-175 (`database: (id) => client.spaces.get(id)?.db,`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-42 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 314-325 (`const sweepWorktrees = ({`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-43 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.90. The likeliest place is lines 379-390 (`const probe = (`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-44 log-fire-and-forget-rejections `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 99-110 (`void client`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-45 error-messages-carry-context `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.89. The likeliest place is lines 99-110 (`void client`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5de4ac9f285-46 bounded-live-state `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.83. The likeliest place is lines 135-145 (`const echoed = text.startsWith('env:') ? (process.env[text.slice('env:'.lengt...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-47 inline-obj-parent `packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.82. The likeliest place is lines 40-51 (`});`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-48 device-local-state-not-in-space `packages/plugins/plugin-claude/src/agents/Workspace.ts:40`

System One judges this a likely violation of `device-local-state-not-in-space` (Per-device state lives in local persistence, not the replicated space), p=0.86. The likeliest place is lines 40-51 (`export const moveProjectFolder = (`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-49 inline-obj-parent `packages/plugins/plugin-claude/src/capabilities/migrate-project-folders.test.ts:31`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.85. The likeliest place is lines 31-42 (`describe('migrateProjectFolders', () => {`, location confidence 0.73). Judged with added `test` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-50 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:38`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.80. The likeliest place is lines 38-49 (`describe('dev shell operations', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-51 flat-layer-composition `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 170-182 (`...AgentService.serviceFromHandles(() => Effect.die(new Error('No session is ...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-52 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-15 (`import * as Effect from 'effect/Effect';`, location confidence 0.33). Judged with added `public-api` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-53 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:119`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 119-127 (`const isText = (bytes: Uint8Array): boolean => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-54 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 21-29 (`const APPLY_EDITS_PROGRAM = `//`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-55 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 67-70 (`const RUNNER_PROGRAM = ``, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-56 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 22-33 (`export const resolveWithin = (root: string, requested?: string): string => {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-57 no-sleep-in-test `packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.87. The likeliest place is lines 77-88 (`test('kills a script that outruns its timeout, and the group it spawned', asy...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-58 no-sleep-in-test `packages/sdk/host-bridge/src/bridge.test.ts:239`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 239-250 (`socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nU...`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-59 test-real-scenario-not-narrower-proxy `packages/sdk/host-bridge/src/bridge.test.ts:262`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 262-273 (`const startShell = async () => {`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-60 error-messages-carry-context `packages/sdk/host-bridge/src/bridge.test.ts:286`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 286-297 (`const invoke = async (command: string, args?: any, options?: { headers: Recor...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-61 error-messages-carry-context `packages/sdk/host-bridge/src/operation-rpc.ts:36`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 36-49 (`export const makeHostOperationHandlers = (invokeOperation: InvokeOperation | ...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5de4ac9f285-62 no-casts `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 97-121 (`parent.items!.splice(index + 1, 0, item);`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5de4ac9f285-63 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.84. The likeliest place is lines 354-377 (`);`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `e5add47bfbb5193baf4c3d654636167d590dc8ec`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 63 violations written to fragments, 853 uncertain, 3309 clean, 0 unanswered
- left for an agentic reviewer: 155 batch(es)

```text
requests: 1807 (509 verdicts re-asked with context the model requested)
estimated input tokens: 17316827
billed input tokens: 16262979 (cost $0.6830)
measured chars per token: 3.19
```
