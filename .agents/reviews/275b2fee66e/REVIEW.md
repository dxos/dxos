---
branch: HEAD
commit: 275b2fee66e8bf9e0a2149730d949632d1d961a4
base: 3caa64281b6162d38a85240e24ccaac5a7d4ad15
mode: fast
createdAt: 2026-12-27T18:22:21.708Z
isFinalized: true
groups: 504
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, bounded-live-state, business-logic-out-of-ui, call-effect-api-not-promise-bridge, code-not-in-strings, confirm-in-dialog-notify-in-toast, consistent-file-naming-within-folder, containers-share-core-hooks, design-tokens-not-raw-spacing-sizing, device-local-state-not-in-space, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, errors-extend-base-error, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, load-refs-not-target, log-fire-and-forget-rejections, minimal-precise-tests, named-durations-and-budgets, namespace-brand-key-prefixing, no-casts, no-hand-rolled-lists, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, no-unused-new-api, one-test-suite-per-module, operations-resolve-database-from-service, options-object-with-defaults, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, story-for-new-ui-component, test-real-scenario-not-narrower-proxy, usage-shapes-the-api]
reviewId: 275b2fee66e
---

_6 error(s), 76 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 275b2fee66e-1 - resolved - error-messages-carry-context - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:66
- 275b2fee66e-2 - resolved - named-durations-and-budgets - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143
- 275b2fee66e-3 - ignored:false-positive - minimal-precise-tests - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179
- 275b2fee66e-4 - resolved - error-messages-carry-context - packages/apps/composer-app/src/util/offer-client-services.ts:53
- 275b2fee66e-5 - ignored:intentional - no-try-catch-in-effect-code - packages/apps/composer-app/src/util/offer-client-services.ts:65
- 275b2fee66e-6 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- 275b2fee66e-7 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- 275b2fee66e-8 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183
- 275b2fee66e-9 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200
- 275b2fee66e-10 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1295
- 275b2fee66e-11 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257
- 275b2fee66e-12 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73
- 275b2fee66e-13 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29
- 275b2fee66e-14 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85
- 275b2fee66e-15 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138
- 275b2fee66e-16 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- 275b2fee66e-17 - ignored:intentional - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:307
- 275b2fee66e-18 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 275b2fee66e-19 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:212
- 275b2fee66e-20 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 275b2fee66e-21 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- 275b2fee66e-22 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- 275b2fee66e-23 - resolved - named-durations-and-budgets - packages/core/compute/assistant/src/session/TrajectoryStore.ts:476
- 275b2fee66e-24 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:537
- 275b2fee66e-25 - ignored:false-positive - usage-shapes-the-api - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141
- 275b2fee66e-26 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297
- 275b2fee66e-27 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:711
- 275b2fee66e-28 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/index.ts:13
- 275b2fee66e-29 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/trajectory/Transcript.ts:1
- 275b2fee66e-30 - ignored:intentional - setter-must-not-own-transaction - packages/core/compute/compute/src/Workspace.ts:43
- 275b2fee66e-31 - ignored:pre-existing - flat-layer-composition - packages/devtools/cli/src/bin.ts:244
- 275b2fee66e-32 - ignored:pre-existing - no-casts - packages/devtools/cli/src/bin.ts:256
- 275b2fee66e-33 - ignored:pre-existing - effect-requirement-type-not-erased - packages/devtools/cli/src/bin.ts:256
- 275b2fee66e-34 - ignored:false-positive - no-unused-new-api - packages/devtools/cli/src/commands/session/index.ts:9
- 275b2fee66e-35 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:1009
- 275b2fee66e-36 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:147
- 275b2fee66e-37 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1
- 275b2fee66e-38 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:310
- 275b2fee66e-39 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1
- 275b2fee66e-40 - ignored:intentional - no-casts - packages/plugins/plugin-assistant/src/containers/index.ts:1
- 275b2fee66e-41 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22
- 275b2fee66e-42 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72
- 275b2fee66e-43 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:44
- 275b2fee66e-44 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31
- 275b2fee66e-45 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1
- 275b2fee66e-46 - ignored:false-positive - options-object-with-defaults - packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60
- 275b2fee66e-47 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83
- 275b2fee66e-48 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92
- 275b2fee66e-49 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164
- 275b2fee66e-50 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314
- 275b2fee66e-51 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379
- 275b2fee66e-52 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 275b2fee66e-53 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99
- 275b2fee66e-54 - ignored:pre-existing - bounded-live-state - packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135
- 275b2fee66e-55 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40
- 275b2fee66e-56 - ignored:intentional - device-local-state-not-in-space - packages/plugins/plugin-claude/src/agents/Workspace.ts:40
- 275b2fee66e-57 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:117
- 275b2fee66e-58 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:41
- 275b2fee66e-59 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/shell/Shell.ts:202
- 275b2fee66e-60 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-dev-shell/src/types/DevShellOperation.ts:1
- 275b2fee66e-61 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21
- 275b2fee66e-62 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67
- 275b2fee66e-63 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22
- 275b2fee66e-64 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77
- 275b2fee66e-65 - ignored:pre-existing - load-refs-not-target - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41
- 275b2fee66e-66 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89
- 275b2fee66e-67 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:69
- 275b2fee66e-68 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93
- 275b2fee66e-69 - ignored:pre-existing - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117
- 275b2fee66e-70 - ignored:pre-existing - no-sleep-in-test - packages/sdk/host-bridge/src/bridge.test.ts:239
- 275b2fee66e-71 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/sdk/host-bridge/src/bridge.test.ts:262
- 275b2fee66e-72 - ignored:false-positive - error-messages-carry-context - packages/sdk/host-bridge/src/operation-rpc.ts:36
- 275b2fee66e-73 - ignored:intentional - no-mixed-promise-effect-lifecycle - packages/sdk/host-bridge/src/operation-rpc.ts:36
- 275b2fee66e-74 - ignored:false-positive - consistent-file-naming-within-folder - packages/stories/stories-brain/src/stories/Insights.stories.tsx:127
- 275b2fee66e-75 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331
- 275b2fee66e-76 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512
- 275b2fee66e-77 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608
- 275b2fee66e-78 - ignored:pre-existing - no-hand-rolled-lists - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:817
- 275b2fee66e-79 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841
- 275b2fee66e-80 - ignored:pre-existing - no-casts - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97
- 275b2fee66e-81 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:407
- 275b2fee66e-82 - ignored:pre-existing - error-messages-carry-context - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:443

## Issues

# WARN 275b2fee66e-1 error-messages-carry-context `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:66`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.90. The likeliest place is lines 66-77 (`if (!eventType) {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-2 named-durations-and-budgets `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.89. The likeliest place is lines 143-154 (`const settled = (page: Page): Promise<void> =>`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-3 minimal-precise-tests `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.82. The likeliest place is lines 179-189 (`return height > 0 && top < innerHeight && !!row.textContent?.includes(answer);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-4 error-messages-carry-context `packages/apps/composer-app/src/util/offer-client-services.ts:53`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.89. The likeliest place is lines 53-64 (`throw new Error('Composer is still starting.');`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-5 no-try-catch-in-effect-code `packages/apps/composer-app/src/util/offer-client-services.ts:65`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 65-71 (`await registerTauriHost({ services, core: await import('@tauri-apps/api/core'...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-6 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-7 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-8 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 183-199 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-9 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 200-213 (`interface DelegationHarness {`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-10 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1295`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 1295-1306 (`ScriptedTestLayer(`, location confidence 0.42). Judged with added `imports, test` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-11 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 257-274 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-12 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:73`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 73-84 (`} catch (error) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-13 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 29-40 (`export const prepareSessionDelegation = (`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-14 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 85-96 (`const makeConversation = Effect.gen(function* () {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-15 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 138-155 (`const managingRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-16 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.91. The likeliest place is lines 194-215 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-17 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:307`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 307-330 (`Effect.provide(layer()),`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-18 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-19 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:212`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 212-233 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 275b2fee66e-20 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-21 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.90. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-22 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-23 named-durations-and-budgets `packages/core/compute/assistant/src/session/TrajectoryStore.ts:476`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.81. The likeliest place is lines 476-499 (`export const waitForThread = Effect.fnUntraced(function* (`, location confidence 0.69). Judged with added `siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-24 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:537`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 537-553 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-25 usage-shapes-the-api `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:141`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.80. The likeliest place is lines 141-152 (`exec(request: ExecRequest) → ExecResult                                  # [F...`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-26 attribute-every-decision `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.90. The likeliest place is lines 297-308 (`````, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-27 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:711`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.80. The likeliest place is lines 711-734 (`for: user:dmaretskyi`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-28 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/index.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 13-24 (`export * as Credential from './Credential.ts';`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-29 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/trajectory/Transcript.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import { type ContentBlock } from '@dxos/types';`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-30 setter-must-not-own-transaction `packages/core/compute/compute/src/Workspace.ts:43`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.86. The likeliest place is lines 43-54 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-31 flat-layer-composition `packages/devtools/cli/src/bin.ts:244`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 244-255 (`JsonOutput,`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 275b2fee66e-32 no-casts `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-33 effect-requirement-type-not-erased `packages/devtools/cli/src/bin.ts:256`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.85. The likeliest place is lines 256-267 (`setDispatcher(`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-34 no-unused-new-api `packages/devtools/cli/src/commands/session/index.ts:9`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 9-13 (`export const session = Command.make('session').pipe(`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.69. This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-35 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:1009`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 1009-1021 (````mdl`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-36 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:147`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.81. The likeliest place is lines 147-158 (`AppSurface.companion(AppSurface.Article, Instructions.Instructions),`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-37 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 1-21 (`import { describe, test } from 'vitest';`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-38 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:310`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 310-318 (`const deliveryRows = new WeakMap<`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-39 barrel-imports-not-internal-paths `packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.82. The likeliest place is lines 1-15 (`import * as Schema from 'effect/Schema';`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 275b2fee66e-40 no-casts `packages/plugins/plugin-assistant/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.88. The likeliest place is lines 1-26 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-41 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 22-33 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-42 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.95. The likeliest place is lines 72-83 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-43 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/operations/send-to-session.test.ts:44`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 44-50 (`const makeChat = Effect.gen(function* () {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-44 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 31-41 (`const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-45 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-20 (`import { execFile } from 'node:child_process';`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-46 options-object-with-defaults `packages/plugins/plugin-claude/src/agent-helper/Worktrees.ts:60`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.82. The likeliest place is lines 60-71 (`export const ensure = async (`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-47 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/AcpAgent.ts:83`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 83-94 (`static make = (options: { idleTimeout?: Duration.Input } = {}): Effect.Effect...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-48 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:92`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 92-103 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-49 operations-resolve-database-from-service `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:164`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 164-175 (`database: (id) => client.spaces.get(id)?.db,`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-50 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:314`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 314-325 (`const sweepWorktrees = ({`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-51 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:379`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.88. The likeliest place is lines 379-390 (`const probe = (`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-52 log-fire-and-forget-rejections `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.97. The likeliest place is lines 99-110 (`void client`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-53 error-messages-carry-context `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:99`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.89. The likeliest place is lines 99-110 (`void client`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 275b2fee66e-54 bounded-live-state `packages/plugins/plugin-claude/src/agents/testing/fake-agent.ts:135`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 135-145 (`const echoed = text.startsWith('env:') ? (process.env[text.slice('env:'.lengt...`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-55 inline-obj-parent `packages/plugins/plugin-claude/src/agents/Workspace.test.ts:40`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.82. The likeliest place is lines 40-51 (`});`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-56 device-local-state-not-in-space `packages/plugins/plugin-claude/src/agents/Workspace.ts:40`

System One judges this a likely violation of `device-local-state-not-in-space` (Per-device state lives in local persistence, not the replicated space), p=0.84. The likeliest place is lines 40-51 (`export const copyProjectFolder = (`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-57 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:117`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.81. The likeliest place is lines 117-124 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-58 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:41`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.81. The likeliest place is lines 41-52 (`describe('dev shell operations', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-59 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/shell/Shell.ts:202`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 202-213 (`export const parseApplyEditsResult = ({`, location confidence 0.59). Judged with added `package` context after a first pass of 0.72. This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-60 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-dev-shell/src/types/DevShellOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-61 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/apply-edits-program.ts:21`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 21-29 (`const APPLY_EDITS_PROGRAM = `//`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-62 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/exec-runner.ts:67`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 67-70 (`const RUNNER_PROGRAM = ``, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-63 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:22`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 22-33 (`export const resolveWithin = (root: string, requested?: string): string => {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-64 no-sleep-in-test `packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.88. The likeliest place is lines 77-88 (`test('kills a script that outruns its timeout, and the group it spawned', asy...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-65 load-refs-not-target `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41`

System One judges this a likely violation of `load-refs-not-target` (Read a Ref with `Database.load(ref)`, never `ref.target`), p=0.95. The likeliest place is lines 41-52 (`const handler: Operation.WithHandler<typeof GitHubOperation.GenerateWalkthrou...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-66 flat-layer-composition `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 89-100 (`narrate: (prompt) =>`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-67 business-logic-out-of-ui `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:69`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.81. The likeliest place is lines 69-80 (`title: pullRequest.title,`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-68 no-styling-wrapper-divs `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 93-104 (`setPhase('idle');`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-69 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.89. The likeliest place is lines 117-131 (`{result && (`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-70 no-sleep-in-test `packages/sdk/host-bridge/src/bridge.test.ts:239`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 239-250 (`socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nU...`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-71 test-real-scenario-not-narrower-proxy `packages/sdk/host-bridge/src/bridge.test.ts:262`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 262-273 (`const startShell = async () => {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-72 error-messages-carry-context `packages/sdk/host-bridge/src/operation-rpc.ts:36`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 36-49 (`export const makeHostOperationHandlers = (invokeOperation: InvokeOperation | ...`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-73 no-mixed-promise-effect-lifecycle `packages/sdk/host-bridge/src/operation-rpc.ts:36`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.83. The likeliest place is lines 36-49 (`export const makeHostOperationHandlers = (invokeOperation: InvokeOperation | ...`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-74 consistent-file-naming-within-folder `packages/stories/stories-brain/src/stories/Insights.stories.tsx:127`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.84. The likeliest place is lines 127-155 (`const meta = {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-75 extract-non-rendering-logic-from-component `packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.81. The likeliest place is lines 331-342 (`const focusPath = useRef<HTMLElement[]>([]);`, location confidence 0.44). Judged with added `siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 275b2fee66e-76 no-casts `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 512-535 (`}`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-77 containers-share-core-hooks `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.82. The likeliest place is lines 608-631 (`if (!viewport) {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-78 no-hand-rolled-lists `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:817`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.80. The likeliest place is lines 817-840 (`if (!message) {`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-79 no-styling-wrapper-divs `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.85. The likeliest place is lines 841-864 (`scrollbars={scrollbars}`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 275b2fee66e-80 no-casts `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 97-121 (`parent.items!.splice(index + 1, 0, item);`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-81 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:407`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.81. The likeliest place is lines 407-424 (`export const Large: Story = {`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 275b2fee66e-82 error-messages-carry-context `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:443`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 443-468 (`export const Multiline: Story = {`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `3caa64281b6162d38a85240e24ccaac5a7d4ad15`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 82 violations written to fragments, 922 uncertain, 3917 clean, 0 unanswered
- left for an agentic reviewer: 163 batch(es)

```text
requests: 2034 (537 verdicts re-asked with context the model requested)
estimated input tokens: 19611853
billed input tokens: 18432116 (cost $0.7741)
measured chars per token: 3.19
```
