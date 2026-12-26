---
branch: worktree-composer-local-coding
commit: eb6be40613e92b6c0e63e85a707de042f9388db4
base: 7e7aa440e6becf395ba4a815cd50770841e6f264
mode: fast
createdAt: 2026-12-26T17:35:37.333Z
isFinalized: true
groups: 355
rules: [apis-in-structured-blocks, atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, call-effect-api-not-promise-bridge, check-the-platform-first, code-not-in-strings, declare-optional-services-with-noop-layers, declared-equals-served, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, story-for-new-ui-component, test-real-scenario-not-narrower-proxy]
reviewId: eb6be40613e
---

_3 error(s), 44 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- eb6be40613e-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- eb6be40613e-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- eb6be40613e-3 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183
- eb6be40613e-4 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200
- eb6be40613e-5 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:343
- eb6be40613e-6 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239
- eb6be40613e-7 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239
- eb6be40613e-8 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:63
- eb6be40613e-9 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29
- eb6be40613e-10 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:43
- eb6be40613e-11 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85
- eb6be40613e-12 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138
- eb6be40613e-13 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- eb6be40613e-14 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:239
- eb6be40613e-15 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/ai/src/protocol/EdgeResolver.ts:13
- eb6be40613e-16 - ignored:pre-existing - apis-in-structured-blocks - packages/core/compute/assistant/docs/HARNESS.mdl:73
- eb6be40613e-17 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- eb6be40613e-18 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:212
- eb6be40613e-19 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- eb6be40613e-20 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- eb6be40613e-21 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- eb6be40613e-22 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:507
- eb6be40613e-23 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297
- eb6be40613e-24 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- eb6be40613e-25 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/trajectory/Transcript.ts:1
- eb6be40613e-26 - ignored:intentional - setter-must-not-own-transaction - packages/core/compute/compute/src/Workspace.ts:43
- eb6be40613e-27 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:981
- eb6be40613e-28 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135
- eb6be40613e-29 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1
- eb6be40613e-30 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1
- eb6be40613e-31 - ignored:intentional - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1
- eb6be40613e-32 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22
- eb6be40613e-33 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:60
- eb6be40613e-34 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72
- eb6be40613e-35 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31
- eb6be40613e-36 - ignored:pre-existing - check-the-platform-first - packages/plugins/plugin-claude/PLUGIN.mdl:216
- eb6be40613e-37 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93
- eb6be40613e-38 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93
- eb6be40613e-39 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:384
- eb6be40613e-40 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:71
- eb6be40613e-41 - ignored:pre-existing - declared-equals-served - packages/plugins/plugin-dev-shell/PLUGIN.mdl:289
- eb6be40613e-42 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170
- eb6be40613e-43 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67
- eb6be40613e-44 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:18
- eb6be40613e-45 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77
- eb6be40613e-46 - ignored:pre-existing - no-casts - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97
- eb6be40613e-47 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:407

## Issues

# WARN eb6be40613e-1 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-2 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-3 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 183-199 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-4 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 200-213 (`interface DelegationHarness {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-5 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:343`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 343-363 (`aiService: scriptedAiService(script),`, location confidence 0.33). Judged with added `imports, test` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-6 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.95. The likeliest place is lines 239-262 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-7 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 239-262 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-8 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:63`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.93. The likeliest place is lines 63-74 (`} catch (error) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-9 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 29-40 (`export const prepareSessionDelegation = (`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-10 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:43`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 43-54 (`const scripted =`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-11 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 85-96 (`const makeConversation = Effect.gen(function* () {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-12 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 138-155 (`const managingRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-13 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 194-215 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-14 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:239`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 239-250 (`Effect.context<never>().pipe(`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-15 import-as-namespace-is-all-or-nothing `packages/core/compute/ai/src/protocol/EdgeResolver.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 13-16 (`import * as Model from '../Model.ts';`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-16 apis-in-structured-blocks `packages/core/compute/assistant/docs/HARNESS.mdl:73`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.80. The likeliest place is lines 73-80 (`| ----------------------------------------- | --------------------------- | -...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-17 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-18 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:212`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 212-233 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR eb6be40613e-19 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-20 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.89. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-21 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-22 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:507`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 507-523 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-23 attribute-every-decision `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.89. The likeliest place is lines 297-308 (`````, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-24 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.82. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-25 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/trajectory/Transcript.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import { type ContentBlock } from '@dxos/types';`, location confidence 0.76). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-26 setter-must-not-own-transaction `packages/core/compute/compute/src/Workspace.ts:43`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.86. The likeliest place is lines 43-54 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-27 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:981`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.88. The likeliest place is lines 981-984 (````mdl`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-28 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 135-146 (`attendableId,`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-29 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 1-21 (`import { describe, test } from 'vitest';`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-30 barrel-imports-not-internal-paths `packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.83. The likeliest place is lines 1-15 (`import * as Schema from 'effect/Schema';`, location confidence 0.87). Judged with added `imports, public-api` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# ERROR eb6be40613e-31 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.85. The likeliest place is lines 1-26 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-32 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.89. The likeliest place is lines 22-33 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-33 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:60`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.81. The likeliest place is lines 60-71 (`sender: { role: 'event', name: 'context' },`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-34 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.94. The likeliest place is lines 72-83 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-35 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 31-41 (`const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-36 check-the-platform-first `packages/plugins/plugin-claude/PLUGIN.mdl:216`

System One judges this a likely violation of `check-the-platform-first` (Prefer what the platform provides, and record how mature it is), p=0.83. The likeliest place is lines 216-239 (`429, where the server says it did not act, is retried`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-37 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 93-104 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-38 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 93-104 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-39 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:384`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.90. The likeliest place is lines 384-395 (`const probe = (`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-40 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:71`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.87. The likeliest place is lines 71-78 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-41 declared-equals-served `packages/plugins/plugin-dev-shell/PLUGIN.mdl:289`

System One judges this a likely violation of `declared-equals-served` (An API is declared once, and what serves it exposes nothing beyond that), p=0.80. The likeliest place is lines 289-300 (`decision D-4: The `/api/dev-shell/exec` route runs its scripts in a long-live...`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-42 flat-layer-composition `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 170-182 (`...AgentService.serviceFromHandles(() => Effect.die(new Error('No session is ...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-43 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 67-70 (`const RUNNER_PROGRAM = ``, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-44 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:18`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 18-29 (`export const resolveWithin = (root: string, requested?: string): string => {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-45 no-sleep-in-test `packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.87. The likeliest place is lines 77-88 (`test('kills a script that outruns its timeout, and the group it spawned', asy...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR eb6be40613e-46 no-casts `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 97-121 (`parent.items!.splice(index + 1, 0, item);`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN eb6be40613e-47 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:407`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.82. The likeliest place is lines 407-424 (`export const Large: Story = {`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7e7aa440e6becf395ba4a815cd50770841e6f264`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 47 violations written to fragments, 679 uncertain, 2377 clean, 0 unanswered
- left for an agentic reviewer: 136 batch(es)

```text
requests: 1354 (386 verdicts re-asked with context the model requested)
estimated input tokens: 13786341
billed input tokens: 12976835 (cost $0.5450)
measured chars per token: 3.19
```
