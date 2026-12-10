---
branch: dm/finance-pipelein
commit: 9f8280bc9f847eae55fd741115dbaaaf9f35e34b
base: 8c5fbc47d71a984b1d9832a6ce69c857ca8dacdd
mode: fast
createdAt: 2026-12-07T11:09:52.475Z
isFinalized: true
groups: 1070
rules: [atom-lifetime-bound-to-owner, call-effect-api-not-promise-bridge, code-not-in-strings, comment-hygiene, confirm-in-dialog-notify-in-toast, consistent-private-field-convention, deferred-callback-owns-its-context, design-tokens-not-raw-spacing-sizing, dont-leak-internal-api-through-public-surface, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, errors-extend-base-error, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, jsdoc-non-obvious-identifiers, keep-parallel-apis-structurally-aligned, leaf-objects-render-as-cards, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-bare-ref-schema-alias, no-casts, no-hand-rolled-lists, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-retries-or-skips-for-flaky-tests, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, no-unused-new-api, operations-resolve-database-from-service, options-object-with-defaults, per-test-mutable-fixtures, reactive-state-via-atom-bridge, scope-multi-tenant-queries-by-space, stable-component-for-optional-content, store-events-not-projections, structured-logging-not-console, test-asserts-real-behavior, test-at-owning-package, use-context-scoped-cancellation]
reviewId: 9f8280bc9f8
---

_14 error(s), 138 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 9f8280bc9f8-1 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/common/util/src/index.ts:1
- 9f8280bc9f8-2 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/common/util/src/index.ts:37
- 9f8280bc9f8-3 - ignored:intentional - errors-extend-base-error - packages/common/util/src/partial-json.ts:8
- 9f8280bc9f8-4 - ignored:false-positive - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/attachments.test.ts:54
- 9f8280bc9f8-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/code-mode.test.ts:42
- 9f8280bc9f8-6 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-code-mode/src/code-mode.test.ts:185
- 9f8280bc9f8-7 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/code-mode.test.ts:205
- 9f8280bc9f8-8 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/core/compute/agent-code-mode/src/code-mode.test.ts:703
- 9f8280bc9f8-9 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/agent-code-mode/src/dialect-effect.ts:258
- 9f8280bc9f8-10 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/eval-tool.ts:373
- 9f8280bc9f8-11 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/Runner.test.ts:71
- 9f8280bc9f8-12 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:73
- 9f8280bc9f8-13 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:99
- 9f8280bc9f8-14 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:122
- 9f8280bc9f8-15 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:53
- 9f8280bc9f8-16 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:80
- 9f8280bc9f8-17 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:102
- 9f8280bc9f8-18 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:82
- 9f8280bc9f8-19 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:157
- 9f8280bc9f8-20 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:205
- 9f8280bc9f8-21 - ignored:pre-existing - no-casts - packages/core/compute/agent-code-mode/src/WorkerSandbox.ts:444
- 9f8280bc9f8-22 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/agent-code-mode/src/WorkerSandboxRuntime.ts:37
- 9f8280bc9f8-23 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/WorkerSandboxRuntime.ts:278
- 9f8280bc9f8-24 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:72
- 9f8280bc9f8-25 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:100
- 9f8280bc9f8-26 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.ts:120
- 9f8280bc9f8-27 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:181
- 9f8280bc9f8-28 - resolved - named-durations-and-budgets - packages/core/compute/assistant-evals/src/evals/code-mode-files.eval.ts:13
- 9f8280bc9f8-29 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant-evals/src/evals/code-mode-files.eval.ts:42
- 9f8280bc9f8-30 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant-evals/src/evals/composer-sessions.eval.ts:210
- 9f8280bc9f8-31 - ignored:false-positive - scope-multi-tenant-queries-by-space - packages/core/compute/assistant-toolkit/src/skills/skill-manager/operations/update-skill.ts:13
- 9f8280bc9f8-32 - ignored:false-positive - flat-layer-composition - packages/core/compute/assistant/src/session/toolkit.test.ts:31
- 9f8280bc9f8-33 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/session/toolkit.ts:63
- 9f8280bc9f8-34 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.ts:186
- 9f8280bc9f8-35 - ignored:pre-existing - effect-requirement-type-not-erased - packages/core/compute/compute-runtime/src/ProcessManager.ts:996
- 9f8280bc9f8-36 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/script-operations.test.ts:47
- 9f8280bc9f8-37 - ignored:false-positive - flat-layer-composition - packages/core/compute/compute-runtime/src/script-operations.test.ts:107
- 9f8280bc9f8-38 - ignored:pre-existing - no-casts - packages/core/compute/compute/src/Operation.ts:927
- 9f8280bc9f8-39 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute/src/Operation.ts:1149
- 9f8280bc9f8-40 - ignored:pre-existing - dont-leak-internal-api-through-public-surface - packages/core/compute/compute/src/Operation.ts:1338
- 9f8280bc9f8-41 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/compute/src/Operation.ts:1541
- 9f8280bc9f8-42 - ignored:pre-existing - no-casts - packages/core/compute/compute/src/ServiceBroker.ts:243
- 9f8280bc9f8-43 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/ServiceBroker.ts:275
- 9f8280bc9f8-44 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Trace.ts:53
- 9f8280bc9f8-45 - ignored:pre-existing - structured-logging-not-console - packages/core/compute/compute/src/Trace.ts:438
- 9f8280bc9f8-46 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/types/Skill.ts:327
- 9f8280bc9f8-47 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:188
- 9f8280bc9f8-48 - ignored:pre-existing - log-fire-and-forget-rejections - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:212
- 9f8280bc9f8-49 - ignored:pre-existing - use-context-scoped-cancellation - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:596
- 9f8280bc9f8-50 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/client/index-query-source-provider.ts:740
- 9f8280bc9f8-51 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/feed/feed.test.ts:978
- 9f8280bc9f8-52 - ignored:pre-existing - operations-resolve-database-from-service - packages/core/echo/echo-client/src/proxy-db/database.ts:1108
- 9f8280bc9f8-53 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-client/src/proxy-db/database.ts:1593
- 9f8280bc9f8-54 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/db-host/echo-host.ts:666
- 9f8280bc9f8-55 - ignored:pre-existing - deferred-callback-owns-its-context - packages/core/echo/echo-host/src/db-host/echo-host.ts:1558
- 9f8280bc9f8-56 - ignored:pre-existing - comment-hygiene - packages/core/echo/echo-host/src/db-host/query-invalidation.test.ts:270
- 9f8280bc9f8-57 - ignored:pre-existing - no-module-level-object-caches - packages/core/echo/echo-host/src/query/query-executor.ts:191
- 9f8280bc9f8-58 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo-host/src/query/query-executor.ts:260
- 9f8280bc9f8-59 - ignored:pre-existing - no-casts - packages/core/echo/echo-host/src/query/query-executor.ts:828
- 9f8280bc9f8-60 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-host/src/query/query-executor.ts:852
- 9f8280bc9f8-61 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/query/query-executor.ts:2346
- 9f8280bc9f8-62 - ignored:pre-existing - structured-logging-not-console - packages/core/echo/echo-host/src/query/query-executor.ts:2346
- 9f8280bc9f8-63 - ignored:pre-existing - no-casts - packages/core/echo/echo/src/internal/common/proxy/reactive.ts:29
- 9f8280bc9f8-64 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/capabilities/app-graph-builder.ts:140
- 9f8280bc9f8-65 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:167
- 9f8280bc9f8-66 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:290
- 9f8280bc9f8-67 - ignored:intentional - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:370
- 9f8280bc9f8-68 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:634
- 9f8280bc9f8-69 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/chat-model/testing/harness.ts:51
- 9f8280bc9f8-70 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:237
- 9f8280bc9f8-71 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:904
- 9f8280bc9f8-72 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:928
- 9f8280bc9f8-73 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:928
- 9f8280bc9f8-74 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/containers/PluginPrompt/PluginPrompt.tsx:60
- 9f8280bc9f8-75 - ignored:pre-existing - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-assistant/src/containers/PluginPrompt/PluginPrompt.tsx:60
- 9f8280bc9f8-76 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:172
- 9f8280bc9f8-77 - ignored:pre-existing - test-asserts-real-behavior - packages/plugins/plugin-assistant/src/testing/trace-timeline.node.test.ts:49
- 9f8280bc9f8-78 - ignored:pre-existing - no-retries-or-skips-for-flaky-tests - packages/plugins/plugin-assistant/src/testing/trace-timeline.node.test.ts:49
- 9f8280bc9f8-79 - ignored:pre-existing - test-at-owning-package - packages/plugins/plugin-assistant/src/testing/trace-timeline.node.test.ts:217
- 9f8280bc9f8-80 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-bitcoin/src/containers/AddAccountDialog/AddAccountDialog.stories.tsx:27
- 9f8280bc9f8-81 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-bitcoin/src/containers/index.ts:1
- 9f8280bc9f8-82 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-bitcoin/src/errors.ts:1
- 9f8280bc9f8-83 - ignored:intentional - namespace-export-with-internal-hiding - packages/plugins/plugin-bitcoin/src/index.ts:1
- 9f8280bc9f8-84 - ignored:intentional - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-bitcoin/src/index.ts:1
- 9f8280bc9f8-85 - ignored:false-positive - inline-obj-parent - packages/plugins/plugin-bitcoin/src/operations/daily-sync.ts:42
- 9f8280bc9f8-86 - ignored:false-positive - keep-parallel-apis-structurally-aligned - packages/plugins/plugin-bitcoin/src/services/movements.ts:33
- 9f8280bc9f8-87 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-bitcoin/src/types/Bitcoin.ts:1
- 9f8280bc9f8-88 - ignored:intentional - dont-leak-internal-api-through-public-surface - packages/plugins/plugin-bitcoin/src/types/BitcoinOperation.ts:65
- 9f8280bc9f8-89 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-bitcoin/src/types/index.ts:1
- 9f8280bc9f8-90 - ignored:intentional - error-messages-carry-context - packages/plugins/plugin-ethereum/src/capabilities/connector.ts:43
- 9f8280bc9f8-91 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-ethereum/src/containers/AddAccountDialog/AddAccountDialog.stories.tsx:27
- 9f8280bc9f8-92 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-ethereum/src/containers/AddAccountDialog/index.ts:1
- 9f8280bc9f8-93 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-ethereum/src/containers/index.ts:1
- 9f8280bc9f8-94 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-ethereum/src/errors.ts:11
- 9f8280bc9f8-95 - ignored:intentional - namespace-export-with-internal-hiding - packages/plugins/plugin-ethereum/src/index.ts:1
- 9f8280bc9f8-96 - ignored:false-positive - inline-obj-parent - packages/plugins/plugin-ethereum/src/operations/daily-sync.ts:42
- 9f8280bc9f8-97 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ethereum/src/types/Ethereum.ts:1
- 9f8280bc9f8-98 - ignored:intentional - dont-leak-internal-api-through-public-surface - packages/plugins/plugin-ethereum/src/types/EthereumOperation.ts:70
- 9f8280bc9f8-99 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ethereum/src/types/index.ts:1
- 9f8280bc9f8-100 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-file/src/capabilities/create-object.test.ts:49
- 9f8280bc9f8-101 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-file/src/capabilities/create-object.ts:13
- 9f8280bc9f8-102 - ignored:out-of-scope - operations-resolve-database-from-service - packages/plugins/plugin-file/src/capabilities/create-object.ts:25
- 9f8280bc9f8-103 - ignored:out-of-scope - no-hand-rolled-lists - packages/plugins/plugin-file/src/components/FileInput/FileInput.tsx:42
- 9f8280bc9f8-104 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-file/src/readers/archive.ts:54
- 9f8280bc9f8-105 - ignored:false-positive - keep-parallel-apis-structurally-aligned - packages/plugins/plugin-file/src/readers/kind.ts:64
- 9f8280bc9f8-106 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-file/src/readers/table.ts:26
- 9f8280bc9f8-107 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-file/src/types/FileOperation.ts:17
- 9f8280bc9f8-108 - ignored:false-positive - leaf-objects-render-as-cards - packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:487
- 9f8280bc9f8-109 - ignored:false-positive - options-object-with-defaults - packages/plugins/plugin-finance/src/dashboard/model.ts:464
- 9f8280bc9f8-110 - ignored:out-of-scope - inline-obj-parent - packages/plugins/plugin-finance/src/ledger/Ledger.ts:59
- 9f8280bc9f8-111 - resolved - per-test-mutable-fixtures - packages/plugins/plugin-finance/src/prices/PriceCache.test.ts:25
- 9f8280bc9f8-112 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/sources/ingest.ts:135
- 9f8280bc9f8-113 - ignored:pre-existing - test-asserts-real-behavior - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:160
- 9f8280bc9f8-114 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:244
- 9f8280bc9f8-115 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-finance/src/testing/seed.ts:19
- 9f8280bc9f8-116 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/types/CompanyOperation.ts:1
- 9f8280bc9f8-117 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-registry/src/types/RegistryOperation.ts:1
- 9f8280bc9f8-118 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-routine/src/containers/RoutineTraceCompanion/RoutineTraceCompanion.tsx:55
- 9f8280bc9f8-119 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:101
- 9f8280bc9f8-120 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:118
- 9f8280bc9f8-121 - ignored:false-positive - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:586
- 9f8280bc9f8-122 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:22
- 9f8280bc9f8-123 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:58
- 9f8280bc9f8-124 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16
- 9f8280bc9f8-125 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40
- 9f8280bc9f8-126 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52
- 9f8280bc9f8-127 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:17
- 9f8280bc9f8-128 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-script/src/skills/ScriptSkill.ts:1
- 9f8280bc9f8-129 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-viewport/src/capabilities/viewport-service.ts:24
- 9f8280bc9f8-130 - ignored:intentional - namespace-export-with-internal-hiding - packages/plugins/plugin-viewport/src/index.ts:1
- 9f8280bc9f8-131 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-viewport/src/index.ts:1
- 9f8280bc9f8-132 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-viewport/src/introspect/dom.ts:135
- 9f8280bc9f8-133 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-viewport/src/introspect/graph-query.ts:47
- 9f8280bc9f8-134 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-viewport/src/introspect/index.ts:1
- 9f8280bc9f8-135 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-viewport/src/skills/index.ts:1
- 9f8280bc9f8-136 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-viewport/src/skills/index.ts:1
- 9f8280bc9f8-137 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-viewport/src/types/index.ts:1
- 9f8280bc9f8-138 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-viewport/src/types/ViewportOperation.ts:1
- 9f8280bc9f8-139 - resolved - jsdoc-non-obvious-identifiers - packages/plugins/plugin-viewport/src/types/ViewportService.ts:120
- 9f8280bc9f8-140 - ignored:pre-existing - flat-layer-composition - packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:25
- 9f8280bc9f8-141 - ignored:pre-existing - no-casts - packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:188
- 9f8280bc9f8-142 - ignored:intentional - no-sleep-in-test - packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:550
- 9f8280bc9f8-143 - ignored:pre-existing - no-casts - packages/sdk/client-services/src/internal/services/feed-syncer.ts:189
- 9f8280bc9f8-144 - ignored:pre-existing - store-events-not-projections - packages/sdk/client-services/src/internal/services/feed-syncer.ts:285
- 9f8280bc9f8-145 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/sdk/client-services/src/internal/services/feed-syncer.ts:453
- 9f8280bc9f8-146 - ignored:pre-existing - no-casts - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:86
- 9f8280bc9f8-147 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:241
- 9f8280bc9f8-148 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:314
- 9f8280bc9f8-149 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:144
- 9f8280bc9f8-150 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:122
- 9f8280bc9f8-151 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-assistant/src/types.ts:144
- 9f8280bc9f8-152 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:371

## Issues

# WARN 9f8280bc9f8-1 namespace-export-with-internal-hiding `packages/common/util/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.96. The likeliest place is lines 1-12 (`export * from './array-to-hex.ts';`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-2 import-as-namespace-is-all-or-nothing `packages/common/util/src/index.ts:37`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 37-48 (`export * from './no-infer.ts';`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-3 errors-extend-base-error `packages/common/util/src/partial-json.ts:8`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.97. The likeliest place is lines 8-16 (`class InvalidJson extends Error {}`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-4 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/attachments.test.ts:54`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.85. The likeliest place is lines 54-68 (`const operations: Operation.OperationService = {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-5 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/code-mode.test.ts:42`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 42-64 (`const untrailed = (text: string): string => text.replace(`\n\n${STATE_TRAILER...`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-code-mode/src/code-mode.test.ts:185`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 185-204 (`const registerCodeModeSkill = Effect.gen(function* () {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-7 code-not-in-strings `packages/core/compute/agent-code-mode/src/code-mode.test.ts:205`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.89. The likeliest place is lines 205-228 (`const tasks = await query('${TASK_TYPENAME}', { status: 'open' });`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-8 call-effect-api-not-promise-bridge `packages/core/compute/agent-code-mode/src/code-mode.test.ts:703`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.87. The likeliest place is lines 703-726 (`yield* call(PlainDialect, 'plain', "print(await ops.score({ title: 'abc' }));...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-9 errors-extend-base-error `packages/core/compute/agent-code-mode/src/dialect-effect.ts:258`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 258-262 (`class ArgumentError extends Schema.TaggedError<ArgumentError>('ArgumentError'...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-10 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/eval-tool.ts:373`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 373-383 (`const evalCode = (input: string): string => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-11 flat-layer-composition `packages/core/compute/agent-code-mode/src/Runner.test.ts:71`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 71-75 (`const runner = Effect.fnUntraced(function* () {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-12 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:73`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 73-84 (`const handlers = OperationHandlerSet.make(`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-13 flat-layer-composition `packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:99`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 99-110 (`const run = Effect.fnUntraced(function* (code: string) {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-14 code-not-in-strings `packages/core/compute/agent-code-mode/src/skill/CodeModeSkill.test.ts:122`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.89. The likeliest place is lines 122-135 (`const SETUP = ``, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-15 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:53`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.81. The likeliest place is lines 53-59 (`const File = Operation.make({`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-16 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:80`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.83. The likeliest place is lines 80-91 (`const hostOperations: Operation.OperationService = {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-17 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandbox.browser.test.ts:102`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.90. The likeliest place is lines 102-113 (`describe('worker sandbox in a Web Worker', () => {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-18 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:82`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.85. The likeliest place is lines 82-105 (`const File = Operation.make({`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-19 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:157`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.86. The likeliest place is lines 157-180 (`const hostOperations = (db: Database.Database): Operation.OperationService => {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-20 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandbox.test.ts:205`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.92. The likeliest place is lines 205-228 (`describe('worker sandbox', () => {`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-21 no-casts `packages/core/compute/agent-code-mode/src/WorkerSandbox.ts:444`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 444-453 (`const toMessagePort = (port: WorkerThreads.MessagePort): MessagePort => port ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-22 errors-extend-base-error `packages/core/compute/agent-code-mode/src/WorkerSandboxRuntime.ts:37`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.89. The likeliest place is lines 37-50 (`const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-23 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/WorkerSandboxRuntime.ts:278`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 278-289 (`const forwardOperations = (`, location confidence 0.56). Judged with added `importers, imports` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-24 no-mixed-promise-effect-lifecycle `packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:72`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.83. The likeliest place is lines 72-83 (`const hostOperations = (db: Database.Database): Operation.OperationService => ({`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-25 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.test.ts:100`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.87. The likeliest place is lines 100-109 (`const instantiate = (source: string): new () => WorkerSandboxWorkerd.Entrypoi...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-26 code-not-in-strings `packages/core/compute/agent-code-mode/src/WorkerSandboxWorkerd.ts:120`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.94. The likeliest place is lines 120-131 (`const program = ({ code, names }: SandboxInit): string =>`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-27 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:181`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 181-203 (`const RESULT_PREVIEW_LENGTH = 200;`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-28 named-durations-and-budgets `packages/core/compute/assistant-evals/src/evals/code-mode-files.eval.ts:13`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.93. The likeliest place is lines 13-29 (`import { File } from '@dxos/types';`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-29 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant-evals/src/evals/code-mode-files.eval.ts:42`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 42-49 (`const seedFile = (bytes: Uint8Array, name: string, type: string) => () =>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-30 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant-evals/src/evals/composer-sessions.eval.ts:210`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 210-221 (`score: Effect.gen(function* () {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-31 scope-multi-tenant-queries-by-space `packages/core/compute/assistant-toolkit/src/skills/skill-manager/operations/update-skill.ts:13`

System One judges this a likely violation of `scope-multi-tenant-queries-by-space` (Every space-scoped query and key leads with spaceId), p=0.82. The likeliest place is lines 13-24 (`export default UpdateSkill.pipe(`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-32 flat-layer-composition `packages/core/compute/assistant/src/session/toolkit.test.ts:31`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 31-42 (`const toolNames = (skills: Skill.Skill[], registry: ReturnType<typeof makeReg...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-33 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/session/toolkit.ts:63`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 63-74 (`const withRegistryTools = (skills: readonly Skill.Skill[]): Effect.Effect<Pic...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-34 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.ts:186`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 186-207 (`const EMPTY_RPC_CLIENT: RpcClient.RpcClient<any> = Effect.runSync(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-35 effect-requirement-type-not-erased `packages/core/compute/compute-runtime/src/ProcessManager.ts:996`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.82. The likeliest place is lines 996-1019 (`return handle as unknown as Process.Process<I, O, _Rpcs>;`, location confidence 0.57). Judged with added `imports` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-36 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/script-operations.test.ts:47`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 47-58 (`const FromScript = Operation.make({`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-37 flat-layer-composition `packages/core/compute/compute-runtime/src/script-operations.test.ts:107`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 107-118 (`const testLayer = (`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-38 no-casts `packages/core/compute/compute/src/Operation.ts:927`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 927-949 (`export const makeScript = <const P extends Types.NoExcessProperties<ScriptPro...`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-39 no-try-catch-in-effect-code `packages/core/compute/compute/src/Operation.ts:1149`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 1149-1164 (`export const serializable = (operations: readonly Definition.Any[]): Persiste...`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-40 dont-leak-internal-api-through-public-surface `packages/core/compute/compute/src/Operation.ts:1338`

System One judges this a likely violation of `dont-leak-internal-api-through-public-surface` (Keep implementation details out of a package's public entry point), p=0.84. The likeliest place is lines 1338-1358 (`conversation?: URI.URI;`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-41 no-mixed-promise-effect-lifecycle `packages/core/compute/compute/src/Operation.ts:1541`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.91. The likeliest place is lines 1541-1564 (`schedule: <I, O>(`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-42 no-casts `packages/core/compute/compute/src/ServiceBroker.ts:243`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 243-254 (`export const succeed = <I, S>(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-43 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/ServiceBroker.ts:275`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 275-289 (`export const fromContext = <Services>(ctx: Context.Context<Services>): Servic...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-44 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Trace.ts:53`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 53-70 (`export function write<T>(eventType: EventType<T>, payload: NoInfer<T>): Effec...`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-45 structured-logging-not-console `packages/core/compute/compute/src/Trace.ts:438`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 438-461 (`export const mergeSinks = (sinks: readonly Sink[]): Sink => {`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-46 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/types/Skill.ts:327`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 327-338 (`export const resolve = (key: string): Effect.Effect<Skill, NotFoundError, Reg...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-47 consistent-private-field-convention `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:188`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.82. The likeliest place is lines 188-211 (`#recordKeys?: { records: readonly QueryService.QueryResult[]; keys: ReadonlyS...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-48 log-fire-and-forget-rejections `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:212`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.94. The likeliest place is lines 212-235 (`this._reactiveQueryId = undefined;`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-49 use-context-scoped-cancellation `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:596`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.85. The likeliest place is lines 596-619 (`timer ??= setTimeout(onTimer, budget);`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-50 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/client/index-query-source-provider.ts:740`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 740-763 (`hydratedIntoFeedHandle?: Set<string>,`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-51 no-casts `packages/core/echo/echo-client/src/feed/feed.test.ts:978`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 978-1001 (`expect((indexed[0] as TestSchema.Person).name).toBe('alice');`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-52 operations-resolve-database-from-service `packages/core/echo/echo-client/src/proxy-db/database.ts:1108`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 1108-1131 (`async runMigrations(migrations: Migration.Migration[]): Promise<void> {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-53 error-messages-carry-context `packages/core/echo/echo-client/src/proxy-db/database.ts:1593`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 1593-1618 (`const createSchemaNotRegisteredError = (schema?: Type.AnyEntity) => {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-54 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/db-host/echo-host.ts:666`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 666-689 (`records += result.updated;`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-55 deferred-callback-owns-its-context `packages/core/echo/echo-host/src/db-host/echo-host.ts:1558`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.83. The likeliest place is lines 1558-1581 (`#scheduleReclaim(spaceId: SpaceId, departed: DocumentId[], retiredRoot?: Docu...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-56 comment-hygiene `packages/core/echo/echo-host/src/db-host/query-invalidation.test.ts:270`

System One judges this a likely violation of `comment-hygiene` (Comments state settled reasoning, not noise), p=0.89. The likeliest place is lines 270-280 (`// ---------------------------------------------------------------------------`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-57 no-module-level-object-caches `packages/core/echo/echo-host/src/query/query-executor.ts:191`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.87. The likeliest place is lines 191-211 (`paths?: readonly (readonly QueryService.PathEdge[])[];`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-58 error-messages-carry-context `packages/core/echo/echo-host/src/query/query-executor.ts:260`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.86. The likeliest place is lines 260-283 (`isDeleted: (item: QueryItem) => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-59 no-casts `packages/core/echo/echo-host/src/query/query-executor.ts:828`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 828-851 (`const serializeItemGroupKey = (item: QueryItem): string => GroupBy.serializeG...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-60 consistent-private-field-convention `packages/core/echo/echo-host/src/query/query-executor.ts:852`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.83. The likeliest place is lines 852-875 (`private _plan: QueryPlan.Plan;`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-61 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/query/query-executor.ts:2346`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 2346-2369 (`switch (step.traversal.direction) {`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-62 structured-logging-not-console `packages/core/echo/echo-host/src/query/query-executor.ts:2346`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 2346-2369 (`switch (step.traversal.direction) {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-63 no-casts `packages/core/echo/echo/src/internal/common/proxy/reactive.ts:29`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 29-39 (`return (target as any)[EventId].on(callback);`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-64 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/capabilities/app-graph-builder.ts:140`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 140-151 (`Effect.gen(function* () {`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-65 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:167`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.97. The likeliest place is lines 167-180 (`export class AiUsageQuotaError extends Error {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-66 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:290`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.81. The likeliest place is lines 290-301 (`export interface ChatModel {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-67 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:370`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 370-393 (`public readonly active = Atom.make(false);`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-68 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:634`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 634-657 (`} catch (err) {`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-69 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/chat-model/testing/harness.ts:51`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 51-60 (`export const makeDecoratedSpaceLayer = (`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-70 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:237`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.83. The likeliest place is lines 237-260 (`onEvent?.(ev);`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-71 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:904`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 904-927 (`}`, location confidence 0.13). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-72 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:928`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 928-951 (`}`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-73 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:928`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.81. The likeliest place is lines 928-951 (`}`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-74 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/containers/PluginPrompt/PluginPrompt.tsx:60`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 60-71 (`const { data, error } = await invokePromise(Operations.RegistryOperation.Enab...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-75 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-assistant/src/containers/PluginPrompt/PluginPrompt.tsx:60`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.93. The likeliest place is lines 60-71 (`const { data, error } = await invokePromise(Operations.RegistryOperation.Enab...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-76 structured-logging-not-console `packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:172`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.82. The likeliest place is lines 172-188 (`const json = JSON.stringify(data, null, 2);`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-77 test-asserts-real-behavior `packages/plugins/plugin-assistant/src/testing/trace-timeline.node.test.ts:49`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.82. The likeliest place is lines 49-60 (`});`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-78 no-retries-or-skips-for-flaky-tests `packages/plugins/plugin-assistant/src/testing/trace-timeline.node.test.ts:49`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.95. The likeliest place is lines 49-60 (`});`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-79 test-at-owning-package `packages/plugins/plugin-assistant/src/testing/trace-timeline.node.test.ts:217`

System One judges this a likely violation of `test-at-owning-package` (Test behavior in the lowest package that implements it, not through a plugin), p=0.82. The likeliest place is lines 217-228 (`describe('Operations', () => {`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-80 stable-component-for-optional-content `packages/plugins/plugin-bitcoin/src/containers/AddAccountDialog/AddAccountDialog.stories.tsx:27`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.84. The likeliest place is lines 27-38 (`const DefaultStory = () => {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-81 no-unused-new-api `packages/plugins/plugin-bitcoin/src/containers/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.83. The likeliest place is lines 1-12 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.74. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-82 namespace-brand-key-prefixing `packages/plugins/plugin-bitcoin/src/errors.ts:1`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 1-12 (`import { BaseError } from '@dxos/errors';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-83 namespace-export-with-internal-hiding `packages/plugins/plugin-bitcoin/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.85. The likeliest place is lines 1-7 (`export * as BitcoinPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-84 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-bitcoin/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-7 (`export * as BitcoinPlugin from '#meta';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-85 inline-obj-parent `packages/plugins/plugin-bitcoin/src/operations/daily-sync.ts:42`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.86. The likeliest place is lines 42-53 (`syncOperationIds.has(runnableId(trigger) ?? ''),`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-86 keep-parallel-apis-structurally-aligned `packages/plugins/plugin-bitcoin/src/services/movements.ts:33`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.85. The likeliest place is lines 33-44 (`export const movementsOf = (transaction: Bitcoin.EsploraTransaction, own: Rea...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-87 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-bitcoin/src/types/Bitcoin.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-88 dont-leak-internal-api-through-public-surface `packages/plugins/plugin-bitcoin/src/types/BitcoinOperation.ts:65`

System One judges this a likely violation of `dont-leak-internal-api-through-public-surface` (Keep implementation details out of a package's public entry point), p=0.83. The likeliest place is lines 65-76 (`export const SyncAccounts = Operation.make({`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-89 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-bitcoin/src/types/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-7 (`export * as Bitcoin from './Bitcoin.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-90 error-messages-carry-context `packages/plugins/plugin-ethereum/src/capabilities/connector.ts:43`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 43-54 (`if (!/^https?:\/\//.test(apiUrl)) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-91 stable-component-for-optional-content `packages/plugins/plugin-ethereum/src/containers/AddAccountDialog/AddAccountDialog.stories.tsx:27`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 27-38 (`const DefaultStory = () => {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-92 no-unused-new-api `packages/plugins/plugin-ethereum/src/containers/AddAccountDialog/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.82. The likeliest place is lines 1-6 (`export { AddAccountDialog as default } from './AddAccountDialog.tsx';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.65. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-93 no-unused-new-api `packages/plugins/plugin-ethereum/src/containers/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.81. The likeliest place is lines 1-12 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-94 namespace-brand-key-prefixing `packages/plugins/plugin-ethereum/src/errors.ts:11`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.85. The likeliest place is lines 11-18 (`export class EthereumRateLimitError extends BaseError.extend(`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-95 namespace-export-with-internal-hiding `packages/plugins/plugin-ethereum/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.85. The likeliest place is lines 1-7 (`export * as EthereumPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-96 inline-obj-parent `packages/plugins/plugin-ethereum/src/operations/daily-sync.ts:42`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.86. The likeliest place is lines 42-53 (`syncOperationIds.has(runnableId(trigger) ?? ''),`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-97 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ethereum/src/types/Ethereum.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-15 (`import * as Schema from 'effect/Schema';`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-98 dont-leak-internal-api-through-public-surface `packages/plugins/plugin-ethereum/src/types/EthereumOperation.ts:70`

System One judges this a likely violation of `dont-leak-internal-api-through-public-surface` (Keep implementation details out of a package's public entry point), p=0.80. The likeliest place is lines 70-81 (`export const SyncAccounts = Operation.make({`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-99 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ethereum/src/types/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-7 (`export * as Ethereum from './Ethereum.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-100 operations-resolve-database-from-service `packages/plugins/plugin-file/src/capabilities/create-object.test.ts:49`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.93. The likeliest place is lines 49-63 (`const collection = defaultSpace.db.add(Collection.make({ name: 'Uploads', obj...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-101 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-file/src/capabilities/create-object.ts:13`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 13-24 (`import { FileCapabilities, FileOperation } from '#types';`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-102 operations-resolve-database-from-service `packages/plugins/plugin-file/src/capabilities/create-object.ts:25`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.97. The likeliest place is lines 25-36 (`const { object } = yield* Operation.invoke(FileOperation.Create, { file, db: ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-103 no-hand-rolled-lists `packages/plugins/plugin-file/src/components/FileInput/FileInput.tsx:42`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.82. The likeliest place is lines 42-53 (`<ul className='flex flex-col items-center'>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-104 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-file/src/readers/archive.ts:54`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.91. The likeliest place is lines 54-65 (`export const readEntries = (`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-105 keep-parallel-apis-structurally-aligned `packages/plugins/plugin-file/src/readers/kind.ts:64`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.83. The likeliest place is lines 64-75 (`export const contentKind = (mediaType: string | undefined, name: string | und...`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-106 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-file/src/readers/table.ts:26`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 26-37 (`export const readTable = ({ bytes, name, sheet }: TableSource): Effect.Effect...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-107 operations-resolve-database-from-service `packages/plugins/plugin-file/src/types/FileOperation.ts:17`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.87. The likeliest place is lines 17-28 (`export const Create = Operation.make({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-108 leaf-objects-render-as-cards `packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:487`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.86. The likeliest place is lines 487-510 (`>`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-109 options-object-with-defaults `packages/plugins/plugin-finance/src/dashboard/model.ts:464`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.82. The likeliest place is lines 464-489 (`export const navPointsOf = (input: NavInput): Analytics.NavPoint[] => {`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-110 inline-obj-parent `packages/plugins/plugin-finance/src/ledger/Ledger.ts:59`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.88. The likeliest place is lines 59-83 (`export const accountFeed = Effect.fn('Ledger.accountFeed')(function* (account...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-111 per-test-mutable-fixtures `packages/plugins/plugin-finance/src/prices/PriceCache.test.ts:25`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.85. The likeliest place is lines 25-30 (`const requests: { symbol?: string; since?: string }[] = [];`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-112 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/sources/ingest.ts:135`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 135-146 (`export const ingest = (options: IngestOptions = {}): Effect.Effect<SourceResu...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-113 test-asserts-real-behavior `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:160`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.88. The likeliest place is lines 160-171 (``store:   ${result.facts.length} facts: ${metrics.extracted} extracted on ${m...`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-114 structured-logging-not-console `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:244`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 244-256 (`const ticker = process.env.FINANCE_TICKER ?? 'NVDA';`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-115 operations-resolve-database-from-service `packages/plugins/plugin-finance/src/testing/seed.ts:19`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.91. The likeliest place is lines 19-30 (`export const seedSamplePortfolio = async (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-116 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/types/CompanyOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-14 (`import * as Schema from 'effect/Schema';`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-117 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-registry/src/types/RegistryOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-118 stable-component-for-optional-content `packages/plugins/plugin-routine/src/containers/RoutineTraceCompanion/RoutineTraceCompanion.tsx:55`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.82. The likeliest place is lines 55-66 (`<ScrollArea.Viewport>`, location confidence 0.90). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-119 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:101`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 101-117 (`Layer.provideMerge(OperationHandlerSet.provide(handlers)),`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-120 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:118`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.95. The likeliest place is lines 118-135 (`const ECHO = ``, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-121 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:586`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 586-609 (`);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-122 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:22`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 22-33 (`const CountEmails = Operation.make({`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-123 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/count-emails.script.ts:58`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.92. The likeliest place is lines 58-71 (`Record.fromEntries,`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-124 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 16-27 (`const FileFollowUps = Operation.make({`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-125 namespace-brand-key-prefixing `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:40`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.85. The likeliest place is lines 40-51 (`const listed = new Set(TaskSet.resolveTasks(followUps).map((task) => task.tit...`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-126 structured-logging-not-console `packages/plugins/plugin-script/src/skills/examples/file-follow-ups.script.ts:52`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 52-64 (`Effect.sync(() => {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-127 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:17`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.92. The likeliest place is lines 17-20 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-128 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-script/src/skills/ScriptSkill.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-12 (`import * as Skill from '@dxos/compute/Skill';`, location confidence 0.44). Judged with added `public-api` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-129 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-viewport/src/capabilities/viewport-service.ts:24`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 24-35 (`const make = (capabilities: Context.Service.Shape<typeof Capability.Service>)...`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-130 namespace-export-with-internal-hiding `packages/plugins/plugin-viewport/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.95. The likeliest place is lines 1-8 (`export * from '#introspect';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-131 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-viewport/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-8 (`export * from '#introspect';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-132 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-viewport/src/introspect/dom.ts:135`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.90. The likeliest place is lines 135-146 (`export const captureElement = (`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-133 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-viewport/src/introspect/graph-query.ts:47`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 47-58 (`export const queryGraph = (`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-134 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-viewport/src/introspect/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-6 (`export * as ViewportIntrospect from './ViewportIntrospect.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-135 no-unused-new-api `packages/plugins/plugin-viewport/src/skills/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.82. The likeliest place is lines 1-6 (`export * as ViewportSkill from './ViewportSkill.ts';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-136 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-viewport/src/skills/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-6 (`export * as ViewportSkill from './ViewportSkill.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-137 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-viewport/src/types/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-7 (`export * as ViewportOperation from './ViewportOperation.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-138 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-viewport/src/types/ViewportOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-15 (`import * as Schema from 'effect/Schema';`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-139 jsdoc-non-obvious-identifiers `packages/plugins/plugin-viewport/src/types/ViewportService.ts:120`

System One judges this a likely violation of `jsdoc-non-obvious-identifiers` (Document a parameter, field, or handle whose meaning isn't obvious from its name), p=0.86. The likeliest place is lines 120-126 (`export type ScreenshotQuery = {`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-140 flat-layer-composition `packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:25`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 25-50 (`import { EdgeStatusSchema } from '@dxos/protocols/buf/dxos/client/services_pb';`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-141 no-casts `packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:188`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 188-211 (`});`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-142 no-sleep-in-test `packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:550`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 550-573 (`});`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-143 no-casts `packages/sdk/client-services/src/internal/services/feed-syncer.ts:189`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.91. The likeliest place is lines 189-212 (`log('feed sync edge ingress', {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-144 store-events-not-projections `packages/sdk/client-services/src/internal/services/feed-syncer.ts:285`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.82. The likeliest place is lines 285-308 (`get #currentPollingInterval(): number {`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-145 no-mixed-promise-effect-lifecycle `packages/sdk/client-services/src/internal/services/feed-syncer.ts:453`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.85. The likeliest place is lines 453-476 (`async syncBlocking(`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 9f8280bc9f8-146 no-casts `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:86`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 86-97 (`model.patch(reply.id, { ...reply, blocks } as Message.Message);`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-147 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:241`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 241-255 (`return (`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-148 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.stories.tsx:314`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 314-325 (`const meta: Meta<StoryArgs> = {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-149 reactive-state-via-atom-bridge `packages/ui/react-ui-assistant/src/components/ChatThread/ChatThread.tsx:144`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.83. The likeliest place is lines 144-155 (`const [streaming, setStreaming] = useState(!!model.streamingId);`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-150 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/components/MessageChrome/MessageChrome.tsx:122`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 122-133 (`export const PromptToolbar = memo(({ classNames, message }: MessageToolbarPro...`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-151 no-try-catch-in-effect-code `packages/ui/react-ui-assistant/src/types.ts:144`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 144-154 (`export const parseLaneCards = (text: string | null | undefined): readonly Lan...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 9f8280bc9f8-152 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:371`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 371-382 (`const ToolSection = ({ label, data }: { label: string; data: unknown }) => (`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `8c5fbc47d71a984b1d9832a6ce69c857ca8dacdd`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 152 violations written to fragments, 1726 uncertain, 9811 clean, 0 unanswered
- left for an agentic reviewer: 203 batch(es)

```text
requests: 4770 (1067 verdicts re-asked with context the model requested)
estimated input tokens: 39347319
billed input tokens: 37074984 (cost $1.5571)
measured chars per token: 3.18
```
