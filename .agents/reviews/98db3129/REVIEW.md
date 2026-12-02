---
branch: dm/festive-ride-tx8qw1
commit: 98db312914e091f64c884089dc04605977330daf
base: a21812308bc08f4a8d53c4c102368aeabd795241
mode: fast
createdAt: 2026-12-02T09:55:37.995Z
isFinalized: true
groups: 483
rules: [atom-lifetime-bound-to-owner, bounded-live-state, business-logic-out-of-ui, call-effect-api-not-promise-bridge, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, errors-extend-base-error, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-export-with-internal-hiding, no-casts, no-hand-rolled-lists, no-mixed-promise-effect-lifecycle, no-retries-or-skips-for-flaky-tests, no-sleep-in-test, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, reactive-state-via-atom-bridge, retries-via-schedule-with-evidence, story-for-new-ui-component, structured-logging-not-console, test-asserts-real-behavior, test-real-scenario-not-narrower-proxy, use-context-scoped-cancellation]
reviewId: 98db3129
---

_16 error(s), 94 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 98db3129-1 - ignored - log-fire-and-forget-rejections - packages/apps/composer-app/src/recovery/boot-client.ts:100
- 98db3129-2 - ignored - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:184
- 98db3129-3 - ignored - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:201
- 98db3129-4 - ignored - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1001
- 98db3129-5 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:67
- 98db3129-6 - ignored - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238
- 98db3129-7 - ignored - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238
- 98db3129-8 - ignored - error-messages-carry-context - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:793
- 98db3129-9 - ignored - call-effect-api-not-promise-bridge - packages/core/compute/assistant-e2e/src/harness.ts:269
- 98db3129-10 - ignored - structured-logging-not-console - packages/core/compute/assistant-e2e/src/harness.ts:293
- 98db3129-11 - ignored - retries-via-schedule-with-evidence - packages/core/compute/assistant-evals/src/claude-harness.ts:249
- 98db3129-12 - ignored - flat-layer-composition - packages/core/compute/assistant-evals/src/claude-harness.ts:440
- 98db3129-13 - ignored - structured-logging-not-console - packages/core/compute/assistant-evals/src/edge-agent-session.manual.test.ts:82
- 98db3129-14 - ignored - errors-extend-base-error - packages/core/compute/assistant-evals/src/runner.ts:49
- 98db3129-15 - ignored - flat-layer-composition - packages/core/compute/assistant-evals/src/runner.ts:207
- 98db3129-16 - ignored - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/FeedTraceSink.ts:218
- 98db3129-17 - ignored - import-as-namespace-is-all-or-nothing - packages/core/compute/compute-runtime/src/index.ts:13
- 98db3129-18 - ignored - namespace-export-with-internal-hiding - packages/core/compute/compute-runtime/src/index.ts:25
- 98db3129-19 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/LayerStack.test.ts:1
- 98db3129-20 - ignored - no-casts - packages/core/compute/compute-runtime/src/LayerStack.test.ts:714
- 98db3129-21 - ignored - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/LayerStack.ts:599
- 98db3129-22 - ignored - no-casts - packages/core/compute/compute-runtime/src/LayerStack.ts:959
- 98db3129-23 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/permission.test.ts:84
- 98db3129-24 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/permission.test.ts:228
- 98db3129-25 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:128
- 98db3129-26 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431
- 98db3129-27 - ignored - call-effect-api-not-promise-bridge - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666
- 98db3129-28 - ignored - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:2782
- 98db3129-29 - ignored - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.ts:170
- 98db3129-30 - ignored - bounded-live-state - packages/core/compute/compute-runtime/src/ProcessManager.ts:934
- 98db3129-31 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:469
- 98db3129-32 - ignored - no-sleep-in-test - packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:469
- 98db3129-33 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/RemoteOperationInvoke.e2e.test.ts:168
- 98db3129-34 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/script-operations.test.ts:97
- 98db3129-35 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/ServiceRuntime.ts:55
- 98db3129-36 - ignored - no-casts - packages/core/compute/compute-runtime/src/services/service-registry.ts:42
- 98db3129-37 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:67
- 98db3129-38 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:119
- 98db3129-39 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1078
- 98db3129-40 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1630
- 98db3129-41 - ignored - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- 98db3129-42 - ignored - no-casts - packages/core/compute/compute/src/ServiceBroker.ts:202
- 98db3129-43 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/ServiceBroker.ts:234
- 98db3129-44 - ignored - test-asserts-real-behavior - packages/core/compute/compute/src/umbrella.test.ts:49
- 98db3129-45 - ignored - flat-layer-composition - packages/devtools/cli/src/util/trigger-runtime.ts:86
- 98db3129-46 - ignored - flat-layer-composition - packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:104
- 98db3129-47 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:248
- 98db3129-48 - ignored - structured-logging-not-console - packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:154
- 98db3129-49 - ignored - named-durations-and-budgets - packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:199
- 98db3129-50 - ignored - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:248
- 98db3129-51 - ignored - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:150
- 98db3129-52 - ignored - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:639
- 98db3129-53 - ignored - flat-layer-composition - packages/plugins/plugin-assistant/src/hooks/useChatModel.ts:106
- 98db3129-54 - ignored - retries-via-schedule-with-evidence - packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60
- 98db3129-55 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60
- 98db3129-56 - ignored - reactive-state-via-atom-bridge - packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:83
- 98db3129-57 - ignored - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/plugin.test.ts:149
- 98db3129-58 - ignored - no-sleep-in-test - packages/plugins/plugin-connector/src/Binding.test.ts:452
- 98db3129-59 - ignored - inline-obj-parent - packages/plugins/plugin-connector/src/Binding.test.ts:541
- 98db3129-60 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-connector/src/Binding.test.ts:778
- 98db3129-61 - ignored - flat-layer-composition - packages/plugins/plugin-connector/src/Binding.test.ts:1066
- 98db3129-62 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-connector/src/Binding.ts:244
- 98db3129-63 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:74
- 98db3129-64 - ignored - flat-layer-composition - packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:98
- 98db3129-65 - ignored - inline-obj-parent - packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:239
- 98db3129-66 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:335
- 98db3129-67 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81
- 98db3129-68 - ignored - no-casts - packages/plugins/plugin-devtools/src/containers/index.ts:1
- 98db3129-69 - ignored - business-logic-out-of-ui - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22
- 98db3129-70 - ignored - story-for-new-ui-component - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22
- 98db3129-71 - ignored - extract-non-rendering-logic-from-component - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22
- 98db3129-72 - ignored - reactive-state-via-atom-bridge - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22
- 98db3129-73 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65
- 98db3129-74 - ignored - flat-layer-composition - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65
- 98db3129-75 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65
- 98db3129-76 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-progress/src/capabilities/trace-progress-sink.ts:37
- 98db3129-77 - ignored - no-trivial-wrappers-over-official-apis - packages/plugins/plugin-routine/src/capabilities/layer-specs.test.ts:63
- 98db3129-78 - ignored - use-context-scoped-cancellation - packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95
- 98db3129-79 - ignored - no-sleep-in-test - packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95
- 98db3129-80 - ignored - test-asserts-real-behavior - packages/plugins/plugin-transcription/src/normalization/normalization.test.ts:80
- 98db3129-81 - ignored - effect-fn-not-hand-wrapped-gen - packages/sdk/app-framework/src/common/capabilities.ts:352
- 98db3129-82 - ignored - error-messages-carry-context - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.test.ts:284
- 98db3129-83 - ignored - atom-lifetime-bound-to-owner - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:118
- 98db3129-84 - ignored - no-try-catch-in-effect-code - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:238
- 98db3129-85 - ignored - flat-layer-composition - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:298
- 98db3129-86 - ignored - no-casts - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:322
- 98db3129-87 - ignored - effect-requirement-type-not-erased - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:322
- 98db3129-88 - ignored - no-casts - packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67
- 98db3129-89 - ignored - effect-requirement-type-not-erased - packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67
- 98db3129-90 - ignored - no-casts - packages/sdk/client-e2e/src/invitations.test.ts:128
- 98db3129-91 - ignored - no-retries-or-skips-for-flaky-tests - packages/sdk/client-e2e/src/spaces.test.ts:161
- 98db3129-92 - ignored - no-casts - packages/sdk/client-e2e/src/spaces.test.ts:281
- 98db3129-93 - ignored - flat-layer-composition - packages/sdk/client-services/src/internal/testing/test-builder.ts:251
- 98db3129-94 - ignored - no-mixed-promise-effect-lifecycle - packages/sdk/client-services/src/internal/testing/test-builder.ts:275
- 98db3129-95 - ignored - error-messages-carry-context - packages/sdk/client-services/src/internal/testing/test-builder.ts:489
- 98db3129-96 - ignored - no-sleep-in-test - packages/sdk/client-services/src/internal/worker/worker-runtime.test.ts:57
- 98db3129-97 - ignored - no-casts - packages/sdk/client-services/src/internal/worker/worker-runtime.ts:135
- 98db3129-98 - ignored - flat-layer-composition - packages/sdk/client-services/src/internal/worker/worker-runtime.ts:219
- 98db3129-99 - ignored - no-sleep-in-test - packages/sdk/client/src/client/client-initialize.test.ts:42
- 98db3129-100 - ignored - no-mixed-promise-effect-lifecycle - packages/sdk/client/src/services/local-client-services.ts:217
- 98db3129-101 - ignored - no-casts - packages/sdk/client/src/services/local-client-services.ts:241
- 98db3129-102 - ignored - no-try-catch-in-effect-code - packages/sdk/client/src/services/local-client-services.ts:337
- 98db3129-103 - ignored - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:518
- 98db3129-104 - ignored - flat-layer-composition - packages/stories/stories-compute/src/testing/agent-layer.ts:107
- 98db3129-105 - ignored - flat-layer-composition - packages/stories/stories-compute/src/testing/translation.ts:272
- 98db3129-106 - resolved - story-for-new-ui-component - packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:41
- 98db3129-107 - ignored - no-styling-wrapper-divs - packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:89
- 98db3129-108 - ignored - no-styling-wrapper-divs - packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18
- 98db3129-109 - ignored - no-hand-rolled-lists - packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18
- 98db3129-110 - resolved - story-for-new-ui-component - packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18

## Issues

# WARN 98db3129-1 log-fire-and-forget-rejections `packages/apps/composer-app/src/recovery/boot-client.ts:100`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.91. The likeliest place is lines 100-107 (`export const destroyRecoveryClient = async (): Promise<void> => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-2 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:184`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 184-200 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-3 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:201`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.91. The likeliest place is lines 201-214 (`interface DelegationHarness {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1001`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.84. The likeliest place is lines 1001-1024 (`const session = yield* AgentService.createSession();`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:67`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 67-92 (`export const bindSession = (`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-6 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.95. The likeliest place is lines 238-261 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-7 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 238-261 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-8 error-messages-carry-context `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:793`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.82. The likeliest place is lines 793-810 (`currentThread: Effect.die(new Error('Agent.currentThread is not implemented.')),`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-9 call-effect-api-not-promise-bridge `packages/core/compute/assistant-e2e/src/harness.ts:269`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.82. The likeliest place is lines 269-280 (`),`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-10 structured-logging-not-console `packages/core/compute/assistant-e2e/src/harness.ts:293`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 293-304 (`);`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-11 retries-via-schedule-with-evidence `packages/core/compute/assistant-evals/src/claude-harness.ts:249`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.89. The likeliest place is lines 249-260 (`const createEdgeAgent = async (client: Client): Promise<void> => {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-12 flat-layer-composition `packages/core/compute/assistant-evals/src/claude-harness.ts:440`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 440-451 (`const aiServiceMiddleware = (): Promise<(_upstream: AiService.Service) => AiS...`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-13 structured-logging-not-console `packages/core/compute/assistant-evals/src/edge-agent-session.manual.test.ts:82`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.85. The likeliest place is lines 82-88 (`await replicateToEdge(client, EDGE_URL, identity, defaultSpace.id);`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-14 errors-extend-base-error `packages/core/compute/assistant-evals/src/runner.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 49-64 (`import { trim } from '@dxos/util';`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-15 flat-layer-composition `packages/core/compute/assistant-evals/src/runner.ts:207`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 207-218 (`instructions: Ref.make(instructions),`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-16 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/FeedTraceSink.ts:218`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 218-229 (`log.warn('[feed-trace] sink write failed during drain', { err });`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-17 import-as-namespace-is-all-or-nothing `packages/core/compute/compute-runtime/src/index.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 13-24 (`export * as ProcessManager from './ProcessManager.ts';`, location confidence 0.58). Judged with added `importers` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-18 namespace-export-with-internal-hiding `packages/core/compute/compute-runtime/src/index.ts:25`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.83. The likeliest place is lines 25-32 (`export * from './services/index.ts';`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-19 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/LayerStack.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 1-41 (`import { describe, it } from '@effect/vitest';`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-20 no-casts `packages/core/compute/compute-runtime/src/LayerStack.test.ts:714`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 714-761 (`expect(yield* resolveWithScope(resolver.resolve(ServiceB, { space }))).toEqua...`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-21 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/LayerStack.ts:599`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 599-622 (`'space context is not allowed for application affinity',`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-22 no-casts `packages/core/compute/compute-runtime/src/LayerStack.ts:959`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 959-982 (`#materializeLayers(`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-23 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/permission.test.ts:84`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.85. The likeliest place is lines 84-93 (`const consent: { answer: () => Effect.Effect<Consent.Answer>; asked: string[]...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-24 flat-layer-composition `packages/core/compute/compute-runtime/src/permission.test.ts:228`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 228-239 (`const TestLayer = ProcessOperationInvoker.layer`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-25 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:128`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 128-144 (`const SlowChildGate = {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-26 flat-layer-composition `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 431-453 (`const TestLayer = ProcessOperationInvoker.layer.pipe(Layer.provideMerge(Unifi...`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-27 call-effect-api-not-promise-bridge `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.82. The likeliest place is lines 666-689 (`Effect.fn(`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-28 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:2782`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 2782-2805 (`)!;`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-29 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.ts:170`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 170-187 (`const FINISHED_PROCESS_RETENTION = 200;`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-30 bounded-live-state `packages/core/compute/compute-runtime/src/ProcessManager.ts:934`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.84. The likeliest place is lines 934-957 (`() => this.#refreshProcessTree(),`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-31 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:469`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 469-476 (`const waitUntil = (predicate: Effect.Effect<boolean>): Effect.Effect<void> =>`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-32 no-sleep-in-test `packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:469`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.91. The likeliest place is lines 469-476 (`const waitUntil = (predicate: Effect.Effect<boolean>): Effect.Effect<void> =>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-33 flat-layer-composition `packages/core/compute/compute-runtime/src/RemoteOperationInvoke.e2e.test.ts:168`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 168-179 (`Layer.provide(`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-34 flat-layer-composition `packages/core/compute/compute-runtime/src/script-operations.test.ts:97`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 97-108 (`const testLayer = (runner: Operation.ScriptRunner) =>`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-35 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/ServiceRuntime.ts:55`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 55-66 (`export const connect = (`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-36 no-casts `packages/core/compute/compute-runtime/src/services/service-registry.ts:42`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 42-53 (`E | ServiceBroker.ServiceNotAvailableError,`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-37 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:67`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 67-78 (`Layer.provideMerge(`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-38 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:119`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 119-129 (`const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effe...`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-39 flat-layer-composition `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1078`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 1078-1101 (`}, Effect.provide(TestLayer())),`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-40 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1630`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.82. The likeliest place is lines 1630-1653 (`const trigger = Trigger.make({ runnable: Ref.make(op), enabled: true, spec: T...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-41 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.83. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.94). Judged with added `imports, public-api, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-42 no-casts `packages/core/compute/compute/src/ServiceBroker.ts:202`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 202-213 (`export const succeed = <I, S>(`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-43 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/ServiceBroker.ts:234`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 234-248 (`export const fromContext = <Services>(ctx: Context.Context<Services>): Servic...`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-44 test-asserts-real-behavior `packages/core/compute/compute/src/umbrella.test.ts:49`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.83. The likeliest place is lines 49-53 (`expect(Operation.FunctionNotFoundError).toBeDefined();`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-45 flat-layer-composition `packages/devtools/cli/src/util/trigger-runtime.ts:86`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 86-97 (`return TriggerDispatcher.layer({ timeControl: 'natural', livePollInterval })....`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-46 flat-layer-composition `packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:104`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 104-115 (`const stack = (peer: Peer) =>`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-47 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:248`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 248-259 (`Effect.gen(function* () {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-48 structured-logging-not-console `packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:154`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.84. The likeliest place is lines 154-162 (`})),`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-49 named-durations-and-budgets `packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:199`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.91. The likeliest place is lines 199-210 (`yield* Effect.promise(() =>`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-50 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:248`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 248-259 (`const stack = (client: Client, space: Space) =>`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-51 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:150`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 150-176 (`export class AiUsageQuotaError extends Error {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-52 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:639`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 639-662 (`}`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-53 flat-layer-composition `packages/plugins/plugin-assistant/src/hooks/useChatModel.ts:106`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 106-117 (`).pipe(Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, serviceBroker...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-54 retries-via-schedule-with-evidence `packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.92. The likeliest place is lines 60-71 (`const attachActiveHandle = (`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-55 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 60-71 (`const attachActiveHandle = (`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-56 reactive-state-via-atom-bridge `packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:83`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.93. The likeliest place is lines 83-94 (`export const useProcessEphemeralStatus = (`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-57 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/plugin.test.ts:149`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 149-160 (`aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware([`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-58 no-sleep-in-test `packages/plugins/plugin-connector/src/Binding.test.ts:452`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 452-475 (`const routine = Binding.scaffoldRoutine({ connection, operation: TestSync, sp...`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-59 inline-obj-parent `packages/plugins/plugin-connector/src/Binding.test.ts:541`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.90. The likeliest place is lines 541-564 (`graph.registry.add([`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-60 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-connector/src/Binding.test.ts:778`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 778-801 (`const dieFor = new Map<string, unknown>();`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-61 flat-layer-composition `packages/plugins/plugin-connector/src/Binding.test.ts:1066`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 1066-1089 (`const makeCapabilities = ({ scheduled }: { scheduled: boolean }) => {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-62 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-connector/src/Binding.ts:244`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 244-268 (`export const findTrigger = (connection: Connection.Connection) =>`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-63 operations-resolve-database-from-service `packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:74`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.92. The likeliest place is lines 74-97 (`const openConnectorFormDialog = (`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-64 flat-layer-composition `packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:98`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 98-121 (`const runOnTokenCreated = (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-65 inline-obj-parent `packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:239`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.84. The likeliest place is lines 239-262 (`const finalizePendingEntry = (`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-66 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:335`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 335-358 (`const handleOAuthPostMessage = (event: MessageEvent): Effect.Effect<void, nev...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-67 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 81-92 (`export const createDevtoolsExtension = (appGraphAtom: Atom.Atom<AppCapabiliti...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-68 no-casts `packages/plugins/plugin-devtools/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.89. The likeliest place is lines 1-14 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-69 business-logic-out-of-ui `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.81. The likeliest place is lines 22-33 (`export const ServicesPanel = () => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-70 story-for-new-ui-component `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 22-33 (`export const ServicesPanel = () => {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-71 extract-non-rendering-logic-from-component `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.86. The likeliest place is lines 22-33 (`export const ServicesPanel = () => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-72 reactive-state-via-atom-bridge `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.94. The likeliest place is lines 22-33 (`export const ServicesPanel = () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-73 operations-resolve-database-from-service `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.86. The likeliest place is lines 65-76 (`const fetchFromGitHub =`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-74 flat-layer-composition `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 65-76 (`const fetchFromGitHub =`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-75 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.90. The likeliest place is lines 65-76 (`const fetchFromGitHub =`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-76 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-progress/src/capabilities/trace-progress-sink.ts:37`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 37-48 (`const terminateLocal = (pid: string) =>`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-77 no-trivial-wrappers-over-official-apis `packages/plugins/plugin-routine/src/capabilities/layer-specs.test.ts:63`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.82. The likeliest place is lines 63-68 (`const pids = (tree: readonly Process.Process[]) => tree.map(({ pid }) => pid);`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-78 use-context-scoped-cancellation `packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 95-105 (`Obj.update(defaultSpace.properties, (properties) => {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-79 no-sleep-in-test `packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 95-105 (`Obj.update(defaultSpace.properties, (properties) => {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-80 test-asserts-real-behavior `packages/plugins/plugin-transcription/src/normalization/normalization.test.ts:80`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.91. The likeliest place is lines 80-91 (`describe.skip('SentenceNormalization', () => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-81 effect-fn-not-hand-wrapped-gen `packages/sdk/app-framework/src/common/capabilities.ts:352`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.92. The likeliest place is lines 352-363 (`export const getAtomValue = <T>(`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-82 error-messages-carry-context `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.test.ts:284`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 284-295 (`test('one throwing sink does not stop the next', ({ expect }) => {`, location confidence 0.25). Judged with added `diff, test` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-83 atom-lifetime-bound-to-owner `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:118`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.90. The likeliest place is lines 118-129 (`export const fromStack = (`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-84 no-try-catch-in-effect-code `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:238`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 238-249 (`} catch {`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-85 flat-layer-composition `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:298`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 298-309 (`Layer.mergeAll(`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-86 no-casts `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:322`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 322-333 (`const processManagerRuntime: Capabilities.ProcessManagerRuntime = {`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-87 effect-requirement-type-not-erased `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:322`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.87. The likeliest place is lines 322-333 (`const processManagerRuntime: Capabilities.ProcessManagerRuntime = {`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-88 no-casts `packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 67-78 (`fn(...args).pipe(Effect.provide(layer)) as Effect.Effect<T, E | ServiceBroker...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-89 effect-requirement-type-not-erased `packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.90. The likeliest place is lines 67-78 (`fn(...args).pipe(Effect.provide(layer)) as Effect.Effect<T, E | ServiceBroker...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-90 no-casts `packages/sdk/client-e2e/src/invitations.test.ts:128`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 128-150 (`const peerFromClient = async (client: Client): Promise<InvitationPeer> => {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-91 no-retries-or-skips-for-flaky-tests `packages/sdk/client-e2e/src/spaces.test.ts:161`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.94. The likeliest place is lines 161-184 (`test.skip('creates a space on webfs', async () => {`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-92 no-casts `packages/sdk/client-e2e/src/spaces.test.ts:281`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 281-304 (`const feed1 = hypercoreStore1.getHypercore(feedKey!)!;`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-93 flat-layer-composition `packages/sdk/client-services/src/internal/testing/test-builder.ts:251`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 251-262 (`Layer.provide(Layer.succeed(Hook.Controller, this.#controller)),`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-94 no-mixed-promise-effect-lifecycle `packages/sdk/client-services/src/internal/testing/test-builder.ts:275`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.86. The likeliest place is lines 275-286 (`async runSql<A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>): Promise...`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-95 error-messages-carry-context `packages/sdk/client-services/src/internal/testing/test-builder.ts:489`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.87. The likeliest place is lines 489-500 (`const manager = new InvitationsManager(new InvitationsHandler(this.networkMan...`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-96 no-sleep-in-test `packages/sdk/client-services/src/internal/worker/worker-runtime.test.ts:57`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 57-68 (`let rootCause: unknown = failure;`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-97 no-casts `packages/sdk/client-services/src/internal/worker/worker-runtime.ts:135`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.89. The likeliest place is lines 135-146 (`const transportFactory = new RtcTransportProxyFactory();`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-98 flat-layer-composition `packages/sdk/client-services/src/internal/worker/worker-runtime.ts:219`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 219-230 (`const stackContext = yield* Layer.build(`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-99 no-sleep-in-test `packages/sdk/client/src/client/client-initialize.test.ts:42`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.97. The likeliest place is lines 42-53 (`const client = new Client();`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-100 no-mixed-promise-effect-lifecycle `packages/sdk/client/src/services/local-client-services.ts:217`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 217-228 (`export class LocalClientServices implements ClientServicesProvider {`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 98db3129-101 no-casts `packages/sdk/client/src/services/local-client-services.ts:241`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 241-252 (`this.signalMetadataTags.origin = 'undefined';`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-102 no-try-catch-in-effect-code `packages/sdk/client/src/services/local-client-services.ts:337`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 337-348 (`);`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-103 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:518`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.89. The likeliest place is lines 518-529 (`Obj.setParent(agent, project);`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-104 flat-layer-composition `packages/stories/stories-compute/src/testing/agent-layer.ts:107`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 107-118 (`Layer.provideMerge(edge ? EdgeProcessManager.fromClient(client) : RemoteProce...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-105 flat-layer-composition `packages/stories/stories-compute/src/testing/translation.ts:272`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 272-283 (`export const historyProvider = Service.provide(History, {`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-106 story-for-new-ui-component `packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:41`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 41-52 (`export const ServiceCard = ({ service, location }: ServiceCardProps) => {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-107 no-styling-wrapper-divs `packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:89`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.97. The likeliest place is lines 89-100 (`{service.methods.map((method) => (`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-108 no-styling-wrapper-divs `packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.98. The likeliest place is lines 18-29 (`export const ServiceList = ({ hostId, services }: ServiceListProps) => {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-109 no-hand-rolled-lists `packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.84. The likeliest place is lines 18-29 (`export const ServiceList = ({ hostId, services }: ServiceListProps) => {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 98db3129-110 story-for-new-ui-component `packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.94. The likeliest place is lines 18-29 (`export const ServiceList = ({ hostId, services }: ServiceListProps) => {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `a21812308bc08f4a8d53c4c102368aeabd795241`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 110 violations written to fragments, 776 uncertain, 3972 clean, 0 unanswered
- left for an agentic reviewer: 135 batch(es)

```text
requests: 1994 (460 verdicts re-asked with context the model requested)
estimated input tokens: 21290785
billed input tokens: 19947052 (cost $0.8378)
measured chars per token: 3.20
```
