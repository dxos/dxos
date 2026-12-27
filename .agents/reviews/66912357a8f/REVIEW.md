---
branch: HEAD
commit: 66912357a8f3d88fe4b5d09d26b8e470688992b7
base: 32f7615e7f1cc47477815e36249533eccbda0996
mode: fast
createdAt: 2026-12-27T22:12:55.367Z
isFinalized: true
groups: 551
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, bounded-live-state, business-logic-out-of-ui, call-effect-api-not-promise-bridge, code-not-in-strings, confirm-in-dialog-notify-in-toast, consistent-file-naming-within-folder, containers-share-core-hooks, declare-optional-services-with-noop-layers, design-tokens-not-raw-spacing-sizing, device-local-state-not-in-space, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, errors-extend-base-error, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, jsdoc-every-exported-api, load-refs-not-target, log-fire-and-forget-rejections, minimal-precise-tests, named-durations-and-budgets, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, no-unused-new-api, one-test-suite-per-module, operations-resolve-database-from-service, options-object-with-defaults, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, store-events-not-projections, story-for-new-ui-component, test-real-scenario-not-narrower-proxy, usage-shapes-the-api, use-context-scoped-cancellation]
reviewId: 66912357a8f
---

_6 error(s), 84 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 66912357a8f-1 - ignored:false-positive - named-durations-and-budgets - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143
- 66912357a8f-2 - ignored:false-positive - minimal-precise-tests - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179
- 66912357a8f-3 - ignored:intentional - no-try-catch-in-effect-code - packages/apps/composer-app/src/util/offer-client-services.ts:64
- 66912357a8f-4 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- 66912357a8f-5 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- 66912357a8f-6 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183
- 66912357a8f-7 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200
- 66912357a8f-8 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:993
- 66912357a8f-9 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257
- 66912357a8f-10 - ignored:false-positive - jsdoc-every-exported-api - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:49
- 66912357a8f-11 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73
- 66912357a8f-12 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29
- 66912357a8f-13 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85
- 66912357a8f-14 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:230
- 66912357a8f-15 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138
- 66912357a8f-16 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- 66912357a8f-17 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:295
- 66912357a8f-18 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 66912357a8f-19 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:212
- 66912357a8f-20 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 66912357a8f-21 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- 66912357a8f-22 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- 66912357a8f-23 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:537
- 66912357a8f-24 - ignored:false-positive - usage-shapes-the-api - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141
- 66912357a8f-25 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297
- 66912357a8f-26 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- 66912357a8f-27 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/index.ts:13
- 66912357a8f-28 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/trajectory/Transcript.ts:1
- 66912357a8f-29 - ignored:intentional - setter-must-not-own-transaction - packages/core/compute/compute/src/Workspace.ts:45
- 66912357a8f-30 - ignored:pre-existing - flat-layer-composition - packages/devtools/cli/src/bin.ts:244
- 66912357a8f-31 - ignored:pre-existing - no-casts - packages/devtools/cli/src/bin.ts:256
- 66912357a8f-32 - ignored:pre-existing - effect-requirement-type-not-erased - packages/devtools/cli/src/bin.ts:256
- 66912357a8f-33 - ignored:false-positive - no-unused-new-api - packages/devtools/cli/src/commands/session/index.ts:10
- 66912357a8f-34 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:1009
- 66912357a8f-35 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135
- 66912357a8f-36 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/capabilities/repository.ts:13
- 66912357a8f-37 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1
- 66912357a8f-38 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:310
- 66912357a8f-39 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1
- 66912357a8f-40 - ignored:intentional - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1
- 66912357a8f-41 - resolved - jsdoc-every-exported-api - packages/plugins/plugin-assistant/src/containers/index.ts:1
- 66912357a8f-42 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:24
- 66912357a8f-43 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:60
- 66912357a8f-44 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72
- 66912357a8f-45 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:44
- 66912357a8f-46 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31
- 66912357a8f-47 - ignored:intentional - declare-optional-services-with-noop-layers - packages/plugins/plugin-assistant/src/util/repository-extensions.ts:138
- 66912357a8f-48 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83
- 66912357a8f-49 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92
- 66912357a8f-50 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164
- 66912357a8f-51 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314
- 66912357a8f-52 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379
- 66912357a8f-53 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 66912357a8f-54 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 66912357a8f-55 - ignored:pre-existing - bounded-live-state - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135
- 66912357a8f-56 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40
- 66912357a8f-57 - ignored:intentional - device-local-state-not-in-space - packages/plugins/plugin-claude/src/agents/Workspace.ts:40
- 66912357a8f-58 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:117
- 66912357a8f-59 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:40
- 66912357a8f-60 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:119
- 66912357a8f-61 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21
- 66912357a8f-62 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67
- 66912357a8f-63 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22
- 66912357a8f-64 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77
- 66912357a8f-65 - ignored:pre-existing - load-refs-not-target - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41
- 66912357a8f-66 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89
- 66912357a8f-67 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:57
- 66912357a8f-68 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93
- 66912357a8f-69 - ignored:pre-existing - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117
- 66912357a8f-70 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.test.ts:227
- 66912357a8f-71 - ignored:pre-existing - store-events-not-projections - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:306
- 66912357a8f-72 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:450
- 66912357a8f-73 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:474
- 66912357a8f-74 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:522
- 66912357a8f-75 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-sandbox/src/local/server.ts:137
- 66912357a8f-76 - ignored:pre-existing - options-object-with-defaults - packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:85
- 66912357a8f-77 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:436
- 66912357a8f-78 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/sdk/host-bridge/src/bridge.test.ts:35
- 66912357a8f-79 - ignored:pre-existing - no-sleep-in-test - packages/sdk/host-bridge/src/bridge.test.ts:240
- 66912357a8f-80 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/sdk/host-bridge/src/bridge.test.ts:263
- 66912357a8f-81 - ignored:pre-existing - error-messages-carry-context - packages/sdk/host-bridge/src/bridge.test.ts:287
- 66912357a8f-82 - ignored:intentional - no-mixed-promise-effect-lifecycle - packages/sdk/host-bridge/src/operation-rpc.ts:29
- 66912357a8f-83 - ignored:false-positive - error-messages-carry-context - packages/sdk/host-bridge/src/operation-rpc.ts:52
- 66912357a8f-84 - ignored:false-positive - consistent-file-naming-within-folder - packages/stories/stories-brain/src/stories/Insights.stories.tsx:127
- 66912357a8f-85 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331
- 66912357a8f-86 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512
- 66912357a8f-87 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608
- 66912357a8f-88 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841
- 66912357a8f-89 - ignored:pre-existing - no-casts - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97
- 66912357a8f-90 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354

## Issues

# WARN 66912357a8f-1 named-durations-and-budgets `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.87. The likeliest place is lines 143-154 (`const settled = (page: Page): Promise<void> =>`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-2 minimal-precise-tests `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.81. The likeliest place is lines 179-189 (`return height > 0 && top < innerHeight && !!row.textContent?.includes(answer);`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-3 no-try-catch-in-effect-code `packages/apps/composer-app/src/util/offer-client-services.ts:64`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 64-67 (`log.warn('client services not offered to dx', { error });`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-4 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-5 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-6 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 183-199 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-7 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 200-213 (`interface DelegationHarness {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-8 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:993`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 993-1004 (`it.effect(`, location confidence 0.38). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-9 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 257-272 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-10 jsdoc-every-exported-api `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:49`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.94. The likeliest place is lines 49-60 (`export const buildExtensions = (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-11 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 73-84 (`} catch (error) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-12 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 29-40 (`export const prepareSessionDelegation = (`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-13 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 85-96 (`const makeConversation = Effect.gen(function* () {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-14 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:230`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.81. The likeliest place is lines 230-241 (`const text = promptText(request.prompt);`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-15 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 138-155 (`const managingRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-16 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.90. The likeliest place is lines 194-215 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-17 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 295-306 (`yield* Effect.addFinalizer(() => harness.close.pipe(Effect.provide(closeServi...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-18 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-19 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:212`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 212-233 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 66912357a8f-20 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-21 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-22 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-23 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:537`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.90. The likeliest place is lines 537-553 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-24 usage-shapes-the-api `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.80. The likeliest place is lines 141-152 (`exec(request: ExecRequest) → ExecResult                                  # [F...`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-25 attribute-every-decision `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.89. The likeliest place is lines 297-308 (`````, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-26 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.82. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.97). Judged with added `imports, public-api, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-27 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/index.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 13-24 (`export * as Credential from './Credential.ts';`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-28 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/trajectory/Transcript.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-12 (`import { type ContentBlock } from '@dxos/types';`, location confidence 0.70). Judged with added `importers` context after a first pass of 0.74. This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-29 setter-must-not-own-transaction `packages/core/compute/compute/src/Workspace.ts:45`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.87. The likeliest place is lines 45-56 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-30 flat-layer-composition `packages/devtools/cli/src/bin.ts:244`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 244-255 (`JsonOutput,`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 66912357a8f-31 no-casts `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-32 effect-requirement-type-not-erased `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.82. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-33 no-unused-new-api `packages/devtools/cli/src/commands/session/index.ts:10`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.81. The likeliest place is lines 10-14 (`export const session = Command.make('session').pipe(`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-34 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:1009`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 1009-1026 (````mdl`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-35 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:135`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 135-146 (`attendableId,`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-36 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/capabilities/repository.ts:13`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 13-27 (`import { repositoryInstructions, repositorySkills } from '../util/repository-...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-37 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 1-21 (`import { describe, test } from 'vitest';`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-38 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:310`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 310-318 (`const deliveryRows = new WeakMap<`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-39 barrel-imports-not-internal-paths `packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.80. The likeliest place is lines 1-16 (`import * as Schema from 'effect/Schema';`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 66912357a8f-40 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 1-26 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-41 jsdoc-every-exported-api `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.84. The likeliest place is lines 1-26 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-42 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:24`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 24-35 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-43 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:60`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.83. The likeliest place is lines 60-71 (`sender: { role: 'event', name: 'context' },`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-44 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.95. The likeliest place is lines 72-83 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-45 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:44`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 44-50 (`const makeChat = Effect.gen(function* () {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-46 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 31-42 (`const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-47 declare-optional-services-with-noop-layers `packages/plugins/plugin-assistant/src/util/repository-extensions.ts:138`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.86. The likeliest place is lines 138-149 (`const folderOf = Effect.fnUntraced(function* (`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-48 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 83-94 (`static make = (options: { idleTimeout?: Duration.Input } = {}): Effect.Effect...`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-49 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 92-103 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-50 operations-resolve-database-from-service `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 164-175 (`database: (id) => client.spaces.get(id)?.db,`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-51 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 314-325 (`const sweepWorktrees = ({`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-52 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.89. The likeliest place is lines 379-390 (`const probe = (`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-53 log-fire-and-forget-rejections `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 99-110 (`void client`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-54 error-messages-carry-context `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 99-110 (`void client`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 66912357a8f-55 bounded-live-state `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.83. The likeliest place is lines 135-145 (`const echoed = text.startsWith('env:') ? (process.env[text.slice('env:'.lengt...`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-56 inline-obj-parent `packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.82. The likeliest place is lines 40-51 (`});`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-57 device-local-state-not-in-space `packages/plugins/plugin-claude/src/agents/Workspace.ts:40`

System One judges this a likely violation of `device-local-state-not-in-space` (Per-device state lives in local persistence, not the replicated space), p=0.83. The likeliest place is lines 40-51 (`export const copyProjectFolder = (`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-58 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:117`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.82. The likeliest place is lines 117-124 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-59 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:40`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.80. The likeliest place is lines 40-51 (`describe('dev shell operations', () => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-60 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/shell/DevServerMachine.ts:119`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 119-127 (`const isText = (bytes: Uint8Array): boolean => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-61 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 21-29 (`const APPLY_EDITS_PROGRAM = `//`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-62 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 67-70 (`const RUNNER_PROGRAM = ``, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-63 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 22-33 (`export const resolveWithin = (root: string, requested?: string): string => {`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-64 no-sleep-in-test `packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.88. The likeliest place is lines 77-88 (`test('kills a script that outruns its timeout, and the group it spawned', asy...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-65 load-refs-not-target `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41`

System One judges this a likely violation of `load-refs-not-target` (Read a Ref with `Database.load(ref)`, never `ref.target`), p=0.95. The likeliest place is lines 41-52 (`const handler: Operation.WithHandler<typeof GitHubOperation.GenerateWalkthrou...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-66 flat-layer-composition `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 89-100 (`narrate: (prompt) =>`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-67 business-logic-out-of-ui `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:57`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.81. The likeliest place is lines 57-68 (`setError(undefined);`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-68 no-styling-wrapper-divs `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 93-104 (`setPhase('idle');`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-69 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.88. The likeliest place is lines 117-131 (`{result && (`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-70 no-sleep-in-test `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.test.ts:227`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.83. The likeliest place is lines 227-238 (`yield* Effect.sleep('6 seconds');`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-71 store-events-not-projections `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:306`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.82. The likeliest place is lines 306-329 (`#ensureRecord(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-72 code-not-in-strings `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:450`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.85. The likeliest place is lines 450-473 (`#runScript(`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-73 log-fire-and-forget-rejections `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:474`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.86. The likeliest place is lines 474-497 (`entry.manager.cleanupAfterCommand();`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-74 use-context-scoped-cancellation `packages/plugins/plugin-sandbox/src/local/LocalSandboxBackend.ts:522`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 522-545 (`}`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-75 no-try-catch-in-effect-code `packages/plugins/plugin-sandbox/src/local/server.ts:137`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 137-148 (`} catch (error) {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-76 options-object-with-defaults `packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:85`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.89. The likeliest place is lines 85-103 (`export type ExposePortOptions = MachineService.ExposePortOptions;`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-77 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-sandbox/src/services/SandboxClient.ts:436`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 436-447 (`const execute = <T>(`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-78 no-mixed-promise-effect-lifecycle `packages/sdk/host-bridge/src/bridge.test.ts:35`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 35-43 (`const openServices = async ({ url }: HostAddress) => {`, location confidence 0.41). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-79 no-sleep-in-test `packages/sdk/host-bridge/src/bridge.test.ts:240`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 240-251 (`socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nU...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-80 test-real-scenario-not-narrower-proxy `packages/sdk/host-bridge/src/bridge.test.ts:263`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 263-274 (`const startShell = async () => {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-81 error-messages-carry-context `packages/sdk/host-bridge/src/bridge.test.ts:287`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 287-298 (`const invoke = async (command: string, args?: any, options?: { headers: Recor...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-82 no-mixed-promise-effect-lifecycle `packages/sdk/host-bridge/src/operation-rpc.ts:29`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 29-35 (`export type InvokeOperation = (`, location confidence 0.47). Judged with added `importers, imports` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-83 error-messages-carry-context `packages/sdk/host-bridge/src/operation-rpc.ts:52`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 52-65 (`export const makeHostOperationHandlers = (invokeOperation: InvokeOperation | ...`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-84 consistent-file-naming-within-folder `packages/stories/stories-brain/src/stories/Insights.stories.tsx:127`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 127-155 (`const meta = {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-85 extract-non-rendering-logic-from-component `packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 331-342 (`const focusPath = useRef<HTMLElement[]>([]);`, location confidence 0.42). Judged with added `siblings` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 66912357a8f-86 no-casts `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 512-535 (`}`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-87 containers-share-core-hooks `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.83. The likeliest place is lines 608-631 (`if (!viewport) {`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-88 no-styling-wrapper-divs `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.85. The likeliest place is lines 841-864 (`scrollbars={scrollbars}`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 66912357a8f-89 no-casts `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 97-121 (`parent.items!.splice(index + 1, 0, item);`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 66912357a8f-90 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.81. The likeliest place is lines 354-377 (`);`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `32f7615e7f1cc47477815e36249533eccbda0996`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 90 violations written to fragments, 1013 uncertain, 4492 clean, 0 unanswered
- left for an agentic reviewer: 173 batch(es)

```text
requests: 2256 (564 verdicts re-asked with context the model requested)
estimated input tokens: 21521091
billed input tokens: 20245946 (cost $0.8503)
measured chars per token: 3.19
```
