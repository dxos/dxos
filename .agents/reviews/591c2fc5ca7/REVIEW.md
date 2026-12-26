---
branch: worktree-composer-local-coding
commit: 591c2fc5ca7f2c22f42b67dfc29611ea7974f1ec
base: 567b33e1bd0d78b2f8da6fcaf669d25947321af1
mode: fast
createdAt: 2026-12-26T18:07:40.975Z
isFinalized: true
groups: 376
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, bounded-live-state, call-effect-api-not-promise-bridge, check-the-platform-first, code-not-in-strings, declare-optional-services-with-noop-layers, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, one-test-suite-per-module, operations-resolve-database-from-service, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, story-for-new-ui-component, test-real-scenario-not-narrower-proxy]
reviewId: 591c2fc5ca7
---

_4 error(s), 51 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 591c2fc5ca7-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-code-mode/src/producer.ts:124
- 591c2fc5ca7-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- 591c2fc5ca7-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- 591c2fc5ca7-4 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183
- 591c2fc5ca7-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200
- 591c2fc5ca7-6 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:343
- 591c2fc5ca7-7 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239
- 591c2fc5ca7-8 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239
- 591c2fc5ca7-9 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:833
- 591c2fc5ca7-10 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73
- 591c2fc5ca7-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29
- 591c2fc5ca7-12 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:43
- 591c2fc5ca7-13 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85
- 591c2fc5ca7-14 - ignored:intentional - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:230
- 591c2fc5ca7-15 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138
- 591c2fc5ca7-16 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- 591c2fc5ca7-17 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 591c2fc5ca7-18 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:212
- 591c2fc5ca7-19 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 591c2fc5ca7-20 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- 591c2fc5ca7-21 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- 591c2fc5ca7-22 - ignored:pre-existing - named-durations-and-budgets - packages/core/compute/assistant/src/session/TrajectoryStore.ts:446
- 591c2fc5ca7-23 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:507
- 591c2fc5ca7-24 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297
- 591c2fc5ca7-25 - ignored:pre-existing - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:711
- 591c2fc5ca7-26 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- 591c2fc5ca7-27 - ignored:intentional - setter-must-not-own-transaction - packages/core/compute/compute/src/Workspace.ts:43
- 591c2fc5ca7-28 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:981
- 591c2fc5ca7-29 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135
- 591c2fc5ca7-30 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1
- 591c2fc5ca7-31 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1
- 591c2fc5ca7-32 - ignored:intentional - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1
- 591c2fc5ca7-33 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22
- 591c2fc5ca7-34 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72
- 591c2fc5ca7-35 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:115
- 591c2fc5ca7-36 - ignored:pre-existing - check-the-platform-first - packages/plugins/plugin-claude/PLUGIN.mdl:216
- 591c2fc5ca7-37 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1
- 591c2fc5ca7-38 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83
- 591c2fc5ca7-39 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92
- 591c2fc5ca7-40 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164
- 591c2fc5ca7-41 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314
- 591c2fc5ca7-42 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379
- 591c2fc5ca7-43 - ignored:pre-existing - bounded-live-state - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:27
- 591c2fc5ca7-44 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 591c2fc5ca7-45 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 591c2fc5ca7-46 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:100
- 591c2fc5ca7-47 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:38
- 591c2fc5ca7-48 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170
- 591c2fc5ca7-49 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21
- 591c2fc5ca7-50 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67
- 591c2fc5ca7-51 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22
- 591c2fc5ca7-52 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77
- 591c2fc5ca7-53 - ignored:pre-existing - no-casts - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97
- 591c2fc5ca7-54 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354
- 591c2fc5ca7-55 - ignored:pre-existing - error-messages-carry-context - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:443

## Issues

# WARN 591c2fc5ca7-1 declare-optional-services-with-noop-layers `packages/core/compute/agent-code-mode/src/producer.ts:124`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.80. The likeliest place is lines 124-135 (`const dialect = options.dialect ?? sandbox.defaultDialect ?? EffectDialect;`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-3 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-4 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 183-199 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-5 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.93. The likeliest place is lines 200-213 (`interface DelegationHarness {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-6 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:343`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 343-363 (`aiService: scriptedAiService(script),`, location confidence 0.31). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-7 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.93. The likeliest place is lines 239-262 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-8 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 239-262 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-9 error-messages-carry-context `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:833`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 833-850 (`currentThread: Effect.die(new Error('Agent.currentThread is not implemented.')),`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-10 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.92. The likeliest place is lines 73-84 (`} catch (error) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 29-40 (`export const prepareSessionDelegation = (`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-12 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:43`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 43-54 (`const scripted =`, location confidence 0.35). Judged with added `imports, test` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-13 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 85-96 (`const makeConversation = Effect.gen(function* () {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-14 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:230`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.80. The likeliest place is lines 230-241 (`const text = promptText(request.prompt);`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-15 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.88. The likeliest place is lines 138-155 (`const managingRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-16 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.91. The likeliest place is lines 194-215 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-17 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.81. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-18 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:212`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 212-233 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 591c2fc5ca7-19 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-20 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-21 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-22 named-durations-and-budgets `packages/core/compute/assistant/src/session/TrajectoryStore.ts:446`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.80. The likeliest place is lines 446-469 (`export const waitForThread = Effect.fnUntraced(function* (`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-23 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:507`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.91. The likeliest place is lines 507-523 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-24 attribute-every-decision `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 297-308 (`````, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-25 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:711`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 711-734 (`for: user:dmaretskyi`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-26 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.80. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-27 setter-must-not-own-transaction `packages/core/compute/compute/src/Workspace.ts:43`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.84. The likeliest place is lines 43-54 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-28 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:981`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.81. The likeliest place is lines 981-995 (````mdl`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-29 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 135-146 (`attendableId,`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-30 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 1-21 (`import { describe, test } from 'vitest';`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-31 barrel-imports-not-internal-paths `packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.81. The likeliest place is lines 1-15 (`import * as Schema from 'effect/Schema';`, location confidence 0.86). Judged with added `imports, public-api` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 591c2fc5ca7-32 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 1-26 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-33 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 22-33 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-34 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.94. The likeliest place is lines 72-83 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-35 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:115`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.84. The likeliest place is lines 115-126 (`Effect.provide(`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-36 check-the-platform-first `packages/plugins/plugin-claude/PLUGIN.mdl:216`

System One judges this a likely violation of `check-the-platform-first` (Prefer what the platform provides, and record how mature it is), p=0.82. The likeliest place is lines 216-239 (`429, where the server says it did not act, is retried`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-37 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-20 (`import { execFile } from 'node:child_process';`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-38 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 83-94 (`static make = (options: { idleTimeout?: Duration.Input } = {}): Effect.Effect...`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-39 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 92-103 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-40 operations-resolve-database-from-service `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.83. The likeliest place is lines 164-175 (`database: (id) => client.spaces.get(id)?.db,`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-41 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 314-325 (`const sweepWorktrees = ({`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-42 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.89. The likeliest place is lines 379-390 (`const probe = (`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 591c2fc5ca7-43 bounded-live-state `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:27`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.84. The likeliest place is lines 27-38 (`protocolVersion: acp.PROTOCOL_VERSION,`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-44 log-fire-and-forget-rejections `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.96. The likeliest place is lines 99-110 (`void client`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-45 error-messages-carry-context `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.86. The likeliest place is lines 99-110 (`void client`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-46 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:100`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.88. The likeliest place is lines 100-107 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-47 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:38`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.81. The likeliest place is lines 38-49 (`describe('dev shell operations', () => {`, location confidence 1.00). Judged with added `siblings, test` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-48 flat-layer-composition `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 170-182 (`...AgentService.serviceFromHandles(() => Effect.die(new Error('No session is ...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-49 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 21-29 (`const APPLY_EDITS_PROGRAM = `//`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-50 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 67-70 (`const RUNNER_PROGRAM = ``, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-51 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 22-33 (`export const resolveWithin = (root: string, requested?: string): string => {`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-52 no-sleep-in-test `packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.88. The likeliest place is lines 77-88 (`test('kills a script that outruns its timeout, and the group it spawned', asy...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 591c2fc5ca7-53 no-casts `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 97-121 (`parent.items!.splice(index + 1, 0, item);`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-54 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 354-377 (`);`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 591c2fc5ca7-55 error-messages-carry-context `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:443`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 443-468 (`export const Multiline: Story = {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `567b33e1bd0d78b2f8da6fcaf669d25947321af1`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 55 violations written to fragments, 742 uncertain, 2664 clean, 0 unanswered
- left for an agentic reviewer: 143 batch(es)

```text
requests: 1500 (432 verdicts re-asked with context the model requested)
estimated input tokens: 15145746
billed input tokens: 14221760 (cost $0.5973)
measured chars per token: 3.19
```
