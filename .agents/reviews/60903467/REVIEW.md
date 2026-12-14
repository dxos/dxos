---
branch: dm/festive-ride-tx8qw1
commit: 6090346734da9d0fd69c4557ed79c1005ccdc50b
base: 94efc6d7a3614af29c16258991365495583e50ba
mode: fast
createdAt: 2026-12-02T12:11:46.628Z
isFinalized: true
groups: 486
rules: [atom-lifetime-bound-to-owner, bounded-live-state, call-effect-api-not-promise-bridge, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, errors-extend-base-error, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-export-with-internal-hiding, no-casts, no-hand-rolled-lists, no-mixed-promise-effect-lifecycle, no-retries-or-skips-for-flaky-tests, no-sleep-in-test, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, reactive-state-via-atom-bridge, retries-via-schedule-with-evidence, story-for-new-ui-component, structured-logging-not-console, test-asserts-real-behavior, test-real-scenario-not-narrower-proxy, use-context-scoped-cancellation]
reviewId: 60903467
---

_16 error(s), 88 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 60903467-1 - ignored - log-fire-and-forget-rejections - packages/apps/composer-app/src/recovery/boot-client.ts:100
- 60903467-2 - ignored - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:184
- 60903467-3 - ignored - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:201
- 60903467-4 - ignored - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1001
- 60903467-5 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:67
- 60903467-6 - ignored - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238
- 60903467-7 - ignored - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238
- 60903467-8 - ignored - error-messages-carry-context - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:793
- 60903467-9 - ignored - call-effect-api-not-promise-bridge - packages/core/compute/assistant-e2e/src/harness.ts:269
- 60903467-10 - ignored - structured-logging-not-console - packages/core/compute/assistant-e2e/src/harness.ts:293
- 60903467-11 - ignored - retries-via-schedule-with-evidence - packages/core/compute/assistant-evals/src/claude-harness.ts:249
- 60903467-12 - ignored - flat-layer-composition - packages/core/compute/assistant-evals/src/claude-harness.ts:440
- 60903467-13 - ignored - structured-logging-not-console - packages/core/compute/assistant-evals/src/edge-agent-session.manual.test.ts:82
- 60903467-14 - ignored - errors-extend-base-error - packages/core/compute/assistant-evals/src/runner.ts:49
- 60903467-15 - ignored - flat-layer-composition - packages/core/compute/assistant-evals/src/runner.ts:207
- 60903467-16 - ignored - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/FeedTraceSink.ts:206
- 60903467-17 - ignored - import-as-namespace-is-all-or-nothing - packages/core/compute/compute-runtime/src/index.ts:13
- 60903467-18 - ignored - namespace-export-with-internal-hiding - packages/core/compute/compute-runtime/src/index.ts:25
- 60903467-19 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/LayerStack.test.ts:25
- 60903467-20 - ignored - no-casts - packages/core/compute/compute-runtime/src/LayerStack.test.ts:786
- 60903467-21 - ignored - no-casts - packages/core/compute/compute-runtime/src/LayerStack.ts:179
- 60903467-22 - ignored - no-try-catch-in-effect-code - packages/core/compute/compute-runtime/src/LayerStack.ts:626
- 60903467-23 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/permission.test.ts:84
- 60903467-24 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/permission.test.ts:228
- 60903467-25 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:128
- 60903467-26 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431
- 60903467-27 - ignored - call-effect-api-not-promise-bridge - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666
- 60903467-28 - ignored - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.test.ts:2782
- 60903467-29 - ignored - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.ts:170
- 60903467-30 - ignored - bounded-live-state - packages/core/compute/compute-runtime/src/ProcessManager.ts:934
- 60903467-31 - ignored - no-sleep-in-test - packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:469
- 60903467-32 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/RemoteOperationInvoke.e2e.test.ts:168
- 60903467-33 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/script-operations.test.ts:83
- 60903467-34 - ignored - no-casts - packages/core/compute/compute-runtime/src/services/service-registry.ts:42
- 60903467-35 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:67
- 60903467-36 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/TriggerManager.test.ts:119
- 60903467-37 - ignored - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:189
- 60903467-38 - ignored - flat-layer-composition - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:215
- 60903467-39 - ignored - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- 60903467-40 - ignored - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/index.ts:13
- 60903467-41 - ignored - no-casts - packages/core/compute/compute/src/ServiceBroker.ts:218
- 60903467-42 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/ServiceBroker.ts:250
- 60903467-43 - ignored - test-asserts-real-behavior - packages/core/compute/compute/src/umbrella.test.ts:48
- 60903467-44 - ignored - flat-layer-composition - packages/devtools/cli/src/util/trigger-runtime.ts:86
- 60903467-45 - ignored - flat-layer-composition - packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:104
- 60903467-46 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:248
- 60903467-47 - ignored - structured-logging-not-console - packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:154
- 60903467-48 - ignored - named-durations-and-budgets - packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:199
- 60903467-49 - ignored - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:248
- 60903467-50 - ignored - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:150
- 60903467-51 - ignored - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:639
- 60903467-52 - ignored - retries-via-schedule-with-evidence - packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60
- 60903467-53 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60
- 60903467-54 - ignored - reactive-state-via-atom-bridge - packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:155
- 60903467-55 - ignored - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/plugin.test.ts:149
- 60903467-56 - ignored - inline-obj-parent - packages/plugins/plugin-connector/src/Binding.test.ts:541
- 60903467-57 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-connector/src/Binding.test.ts:778
- 60903467-58 - ignored - no-sleep-in-test - packages/plugins/plugin-connector/src/Binding.test.ts:994
- 60903467-59 - ignored - flat-layer-composition - packages/plugins/plugin-connector/src/Binding.test.ts:1066
- 60903467-60 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-connector/src/Binding.ts:244
- 60903467-61 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:74
- 60903467-62 - ignored - flat-layer-composition - packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:98
- 60903467-63 - ignored - inline-obj-parent - packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:239
- 60903467-64 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81
- 60903467-65 - ignored - no-casts - packages/plugins/plugin-devtools/src/containers/index.ts:1
- 60903467-66 - ignored - story-for-new-ui-component - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22
- 60903467-67 - ignored - extract-non-rendering-logic-from-component - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22
- 60903467-68 - ignored - reactive-state-via-atom-bridge - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22
- 60903467-69 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65
- 60903467-70 - ignored - flat-layer-composition - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65
- 60903467-71 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65
- 60903467-72 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-progress/src/capabilities/trace-progress-sink.ts:37
- 60903467-73 - ignored - no-trivial-wrappers-over-official-apis - packages/plugins/plugin-routine/src/capabilities/layer-specs.test.ts:63
- 60903467-74 - ignored - use-context-scoped-cancellation - packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95
- 60903467-75 - ignored - no-sleep-in-test - packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95
- 60903467-76 - ignored - test-asserts-real-behavior - packages/plugins/plugin-transcription/src/normalization/normalization.test.ts:80
- 60903467-77 - ignored - no-retries-or-skips-for-flaky-tests - packages/plugins/plugin-transcription/src/normalization/normalization.test.ts:80
- 60903467-78 - ignored - effect-fn-not-hand-wrapped-gen - packages/sdk/app-framework/src/common/capabilities.ts:352
- 60903467-79 - ignored - atom-lifetime-bound-to-owner - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:118
- 60903467-80 - ignored - no-try-catch-in-effect-code - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:238
- 60903467-81 - ignored - flat-layer-composition - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:298
- 60903467-82 - ignored - effect-requirement-type-not-erased - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:322
- 60903467-83 - ignored - no-casts - packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:334
- 60903467-84 - ignored - no-casts - packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67
- 60903467-85 - ignored - effect-requirement-type-not-erased - packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67
- 60903467-86 - ignored - no-casts - packages/sdk/client-e2e/src/invitations.test.ts:128
- 60903467-87 - ignored - no-retries-or-skips-for-flaky-tests - packages/sdk/client-e2e/src/spaces.test.ts:161
- 60903467-88 - ignored - no-casts - packages/sdk/client-e2e/src/spaces.test.ts:281
- 60903467-89 - ignored - flat-layer-composition - packages/sdk/client-services/src/internal/testing/test-builder.ts:251
- 60903467-90 - ignored - no-mixed-promise-effect-lifecycle - packages/sdk/client-services/src/internal/testing/test-builder.ts:275
- 60903467-91 - ignored - error-messages-carry-context - packages/sdk/client-services/src/internal/testing/test-builder.ts:489
- 60903467-92 - ignored - no-sleep-in-test - packages/sdk/client-services/src/internal/worker/worker-runtime.test.ts:57
- 60903467-93 - ignored - no-casts - packages/sdk/client-services/src/internal/worker/worker-runtime.ts:135
- 60903467-94 - ignored - flat-layer-composition - packages/sdk/client-services/src/internal/worker/worker-runtime.ts:219
- 60903467-95 - ignored - no-sleep-in-test - packages/sdk/client/src/client/client-initialize.test.ts:42
- 60903467-96 - ignored - no-casts - packages/sdk/client/src/services/local-client-services.ts:217
- 60903467-97 - ignored - no-try-catch-in-effect-code - packages/sdk/client/src/services/local-client-services.ts:337
- 60903467-98 - ignored - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:518
- 60903467-99 - ignored - flat-layer-composition - packages/stories/stories-compute/src/testing/agent-layer.ts:107
- 60903467-100 - ignored - flat-layer-composition - packages/stories/stories-compute/src/testing/translation.ts:274
- 60903467-101 - ignored - story-for-new-ui-component - packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:41
- 60903467-102 - ignored - no-styling-wrapper-divs - packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:89
- 60903467-103 - ignored - no-styling-wrapper-divs - packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18
- 60903467-104 - ignored - no-hand-rolled-lists - packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18

## Issues

# WARN 60903467-1 log-fire-and-forget-rejections `packages/apps/composer-app/src/recovery/boot-client.ts:100`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.89. The likeliest place is lines 100-107 (`export const destroyRecoveryClient = async (): Promise<void> => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-2 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:184`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 184-200 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-3 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:201`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 201-214 (`interface DelegationHarness {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1001`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.82. The likeliest place is lines 1001-1024 (`const session = yield* AgentService.createSession();`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:67`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 67-92 (`export const bindSession = (`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-6 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.94. The likeliest place is lines 238-261 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-7 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 238-261 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-8 error-messages-carry-context `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:793`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 793-810 (`currentThread: Effect.die(new Error('Agent.currentThread is not implemented.')),`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-9 call-effect-api-not-promise-bridge `packages/core/compute/assistant-e2e/src/harness.ts:269`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.82. The likeliest place is lines 269-280 (`),`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-10 structured-logging-not-console `packages/core/compute/assistant-e2e/src/harness.ts:293`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.86. The likeliest place is lines 293-304 (`);`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-11 retries-via-schedule-with-evidence `packages/core/compute/assistant-evals/src/claude-harness.ts:249`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.88. The likeliest place is lines 249-260 (`const createEdgeAgent = async (client: Client): Promise<void> => {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-12 flat-layer-composition `packages/core/compute/assistant-evals/src/claude-harness.ts:440`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 440-451 (`const aiServiceMiddleware = (): Promise<(_upstream: AiService.Service) => AiS...`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-13 structured-logging-not-console `packages/core/compute/assistant-evals/src/edge-agent-session.manual.test.ts:82`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 82-88 (`await replicateToEdge(client, EDGE_URL, identity, defaultSpace.id);`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-14 errors-extend-base-error `packages/core/compute/assistant-evals/src/runner.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.97. The likeliest place is lines 49-64 (`import { trim } from '@dxos/util';`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-15 flat-layer-composition `packages/core/compute/assistant-evals/src/runner.ts:207`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 207-218 (`instructions: Ref.make(instructions),`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-16 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/FeedTraceSink.ts:206`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 206-217 (`return;`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-17 import-as-namespace-is-all-or-nothing `packages/core/compute/compute-runtime/src/index.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.89. The likeliest place is lines 13-24 (`export * as ProcessManager from './ProcessManager.ts';`, location confidence 0.60). Judged with added `importers` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-18 namespace-export-with-internal-hiding `packages/core/compute/compute-runtime/src/index.ts:25`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.84. The likeliest place is lines 25-32 (`export * from './services/index.ts';`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-19 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/LayerStack.test.ts:25`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 25-41 (`class ServiceA extends Context.Service<ServiceA, { readonly value: string }>(...`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-20 no-casts `packages/core/compute/compute-runtime/src/LayerStack.test.ts:786`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 786-812 (`const resolver = stack.getServiceBroker();`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-21 no-casts `packages/core/compute/compute-runtime/src/LayerStack.ts:179`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 179-202 (`hostId: this.#hostId,`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-22 no-try-catch-in-effect-code `packages/core/compute/compute-runtime/src/LayerStack.ts:626`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 626-649 (`'space context is not allowed for application affinity',`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-23 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/permission.test.ts:84`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 84-93 (`const consent: { answer: () => Effect.Effect<Consent.Answer>; asked: string[]...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-24 flat-layer-composition `packages/core/compute/compute-runtime/src/permission.test.ts:228`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 228-239 (`const TestLayer = ProcessOperationInvoker.layer`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-25 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:128`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 128-144 (`const SlowChildGate = {`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-26 flat-layer-composition `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:431`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 431-453 (`const TestLayer = ProcessOperationInvoker.layer.pipe(Layer.provideMerge(Unifi...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-27 call-effect-api-not-promise-bridge `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:666`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.80. The likeliest place is lines 666-689 (`Effect.fn(`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-28 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.test.ts:2782`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 2782-2805 (`)!;`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-29 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.ts:170`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 170-187 (`const FINISHED_PROCESS_RETENTION = 200;`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-30 bounded-live-state `packages/core/compute/compute-runtime/src/ProcessManager.ts:934`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.84. The likeliest place is lines 934-957 (`() => this.#refreshProcessTree(),`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-31 no-sleep-in-test `packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:469`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 469-476 (`const waitUntil = (predicate: Effect.Effect<boolean>): Effect.Effect<void> =>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-32 flat-layer-composition `packages/core/compute/compute-runtime/src/RemoteOperationInvoke.e2e.test.ts:168`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 168-179 (`Layer.provide(`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-33 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/script-operations.test.ts:83`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 83-92 (`const delegatingRunner: Operation.ScriptRunner = {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-34 no-casts `packages/core/compute/compute-runtime/src/services/service-registry.ts:42`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 42-53 (`E | ServiceBroker.ServiceNotAvailableError,`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-35 flat-layer-composition `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:67`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 67-78 (`Layer.provideMerge(`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-36 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/TriggerManager.test.ts:119`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 119-129 (`const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effe...`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-37 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:189`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 189-214 (`if (counter.count >= 3) {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-38 flat-layer-composition `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:215`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 215-238 (`const TestLayer = (`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-39 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.80. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-40 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/index.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 13-26 (`export * as FunctionsAiError from './FunctionsAiError.ts';`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-41 no-casts `packages/core/compute/compute/src/ServiceBroker.ts:218`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 218-229 (`export const succeed = <I, S>(`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-42 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/ServiceBroker.ts:250`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 250-264 (`export const fromContext = <Services>(ctx: Context.Context<Services>): Servic...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-43 test-asserts-real-behavior `packages/core/compute/compute/src/umbrella.test.ts:48`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.84. The likeliest place is lines 48-51 (`expect(Operation.FunctionNotFoundError).toBeDefined();`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-44 flat-layer-composition `packages/devtools/cli/src/util/trigger-runtime.ts:86`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 86-97 (`return TriggerDispatcher.layer({ timeControl: 'natural', livePollInterval })....`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-45 flat-layer-composition `packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:104`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 104-115 (`const stack = (peer: Peer) =>`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-46 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-agent/src/brain/brain.edge.test.ts:248`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 248-259 (`Effect.gen(function* () {`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-47 structured-logging-not-console `packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:154`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.85. The likeliest place is lines 154-162 (`})),`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-48 named-durations-and-budgets `packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:199`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.92. The likeliest place is lines 199-210 (`yield* Effect.promise(() =>`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-49 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.edge.test.ts:248`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 248-259 (`const stack = (client: Client, space: Space) =>`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-50 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:150`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.95. The likeliest place is lines 150-176 (`export class AiUsageQuotaError extends Error {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-51 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:639`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 639-662 (`}`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-52 retries-via-schedule-with-evidence `packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.92. The likeliest place is lines 60-71 (`const attachActiveHandle = (`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-53 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:60`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 60-71 (`const attachActiveHandle = (`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-54 reactive-state-via-atom-bridge `packages/plugins/plugin-assistant/src/hooks/useProcessEphemeralStatus.ts:155`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.92. The likeliest place is lines 155-166 (`Stream.runForEach((message) =>`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-55 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/plugin.test.ts:149`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.84. The likeliest place is lines 149-160 (`aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware([`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-56 inline-obj-parent `packages/plugins/plugin-connector/src/Binding.test.ts:541`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.90. The likeliest place is lines 541-564 (`graph.registry.add([`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-57 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-connector/src/Binding.test.ts:778`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 778-801 (`const dieFor = new Map<string, unknown>();`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-58 no-sleep-in-test `packages/plugins/plugin-connector/src/Binding.test.ts:994`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 994-1017 (`);`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-59 flat-layer-composition `packages/plugins/plugin-connector/src/Binding.test.ts:1066`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 1066-1089 (`const makeCapabilities = ({ scheduled }: { scheduled: boolean }) => {`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-60 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-connector/src/Binding.ts:244`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 244-268 (`export const findTrigger = (connection: Connection.Connection) =>`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-61 operations-resolve-database-from-service `packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:74`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.92. The likeliest place is lines 74-97 (`const openConnectorFormDialog = (`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-62 flat-layer-composition `packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:98`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 98-121 (`const runOnTokenCreated = (`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-63 inline-obj-parent `packages/plugins/plugin-connector/src/capabilities/connector-coordinator/connector-coordinator.ts:239`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.83. The likeliest place is lines 239-262 (`const finalizePendingEntry = (`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-64 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 81-92 (`export const createDevtoolsExtension = (appGraphAtom: Atom.Atom<AppCapabiliti...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-65 no-casts `packages/plugins/plugin-devtools/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.89. The likeliest place is lines 1-14 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-66 story-for-new-ui-component `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.94. The likeliest place is lines 22-33 (`export const ServicesPanel = () => {`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-67 extract-non-rendering-logic-from-component `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.86. The likeliest place is lines 22-33 (`export const ServicesPanel = () => {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-68 reactive-state-via-atom-bridge `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:22`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.94. The likeliest place is lines 22-33 (`export const ServicesPanel = () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-69 operations-resolve-database-from-service `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.88. The likeliest place is lines 65-76 (`const fetchFromGitHub =`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-70 flat-layer-composition `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 65-76 (`const fetchFromGitHub =`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-71 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:65`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.91. The likeliest place is lines 65-76 (`const fetchFromGitHub =`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-72 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-progress/src/capabilities/trace-progress-sink.ts:37`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 37-48 (`const terminateLocal = (pid: string) =>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-73 no-trivial-wrappers-over-official-apis `packages/plugins/plugin-routine/src/capabilities/layer-specs.test.ts:63`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.82. The likeliest place is lines 63-68 (`const pids = (tree: readonly Process.Process[]) => tree.map(({ pid }) => pid);`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-74 use-context-scoped-cancellation `packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.82. The likeliest place is lines 95-105 (`Obj.update(defaultSpace.properties, (properties) => {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-75 no-sleep-in-test `packages/plugins/plugin-routine/src/capabilities/trigger-runtime-controller.test.ts:95`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 95-105 (`Obj.update(defaultSpace.properties, (properties) => {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-76 test-asserts-real-behavior `packages/plugins/plugin-transcription/src/normalization/normalization.test.ts:80`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.91. The likeliest place is lines 80-91 (`describe.skip('SentenceNormalization', () => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-77 no-retries-or-skips-for-flaky-tests `packages/plugins/plugin-transcription/src/normalization/normalization.test.ts:80`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.84. The likeliest place is lines 80-91 (`describe.skip('SentenceNormalization', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-78 effect-fn-not-hand-wrapped-gen `packages/sdk/app-framework/src/common/capabilities.ts:352`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 352-363 (`export const getAtomValue = <T>(`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-79 atom-lifetime-bound-to-owner `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:118`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.89. The likeliest place is lines 118-129 (`export const fromStack = (`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-80 no-try-catch-in-effect-code `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:238`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 238-249 (`} catch {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-81 flat-layer-composition `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:298`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 298-309 (`Layer.mergeAll(`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-82 effect-requirement-type-not-erased `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:322`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.87. The likeliest place is lines 322-333 (`const processManagerRuntime: Capabilities.ProcessManagerRuntime = {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-83 no-casts `packages/sdk/app-framework/src/plugin-process-manager/process-manager-capability.ts:334`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 334-345 (`Effect.flatMap(ProcessManager.ProcessManagerService, Effect.succeed) as Effec...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-84 no-casts `packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 67-78 (`fn(...args).pipe(Effect.provide(layer)) as Effect.Effect<T, E | ServiceBroker...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-85 effect-requirement-type-not-erased `packages/sdk/app-framework/src/ui/hooks/useProcessManagerRuntime.ts:67`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.91. The likeliest place is lines 67-78 (`fn(...args).pipe(Effect.provide(layer)) as Effect.Effect<T, E | ServiceBroker...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-86 no-casts `packages/sdk/client-e2e/src/invitations.test.ts:128`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 128-150 (`const peerFromClient = async (client: Client): Promise<InvitationPeer> => {`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-87 no-retries-or-skips-for-flaky-tests `packages/sdk/client-e2e/src/spaces.test.ts:161`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.93. The likeliest place is lines 161-184 (`test.skip('creates a space on webfs', async () => {`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-88 no-casts `packages/sdk/client-e2e/src/spaces.test.ts:281`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 281-304 (`const feed1 = hypercoreStore1.getHypercore(feedKey!)!;`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-89 flat-layer-composition `packages/sdk/client-services/src/internal/testing/test-builder.ts:251`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 251-262 (`Layer.provide(Layer.succeed(Hook.Controller, this.#controller)),`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-90 no-mixed-promise-effect-lifecycle `packages/sdk/client-services/src/internal/testing/test-builder.ts:275`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.85. The likeliest place is lines 275-286 (`async runSql<A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>): Promise...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-91 error-messages-carry-context `packages/sdk/client-services/src/internal/testing/test-builder.ts:489`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.89. The likeliest place is lines 489-500 (`const manager = new InvitationsManager(new InvitationsHandler(this.networkMan...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-92 no-sleep-in-test `packages/sdk/client-services/src/internal/worker/worker-runtime.test.ts:57`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 57-68 (`let rootCause: unknown = failure;`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-93 no-casts `packages/sdk/client-services/src/internal/worker/worker-runtime.ts:135`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.88. The likeliest place is lines 135-146 (`const transportFactory = new RtcTransportProxyFactory();`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-94 flat-layer-composition `packages/sdk/client-services/src/internal/worker/worker-runtime.ts:219`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 219-230 (`const stackContext = yield* Layer.build(`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-95 no-sleep-in-test `packages/sdk/client/src/client/client-initialize.test.ts:42`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.96. The likeliest place is lines 42-53 (`const client = new Client();`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 60903467-96 no-casts `packages/sdk/client/src/services/local-client-services.ts:217`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 217-228 (`export class LocalClientServices implements ClientServicesProvider {`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-97 no-try-catch-in-effect-code `packages/sdk/client/src/services/local-client-services.ts:337`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 337-348 (`);`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-98 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:518`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.87. The likeliest place is lines 518-529 (`Obj.setParent(agent, project);`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-99 flat-layer-composition `packages/stories/stories-compute/src/testing/agent-layer.ts:107`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 107-118 (`Layer.provideMerge(edge ? EdgeProcessManager.fromClient(client) : RemoteProce...`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-100 flat-layer-composition `packages/stories/stories-compute/src/testing/translation.ts:274`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 274-285 (`export const historyProvider = Service.provide(History, {`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-101 story-for-new-ui-component `packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:41`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.88. The likeliest place is lines 41-52 (`export const ServiceCard = ({ service, location }: ServiceCardProps) => {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-102 no-styling-wrapper-divs `packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:89`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 89-100 (`{service.methods.map((method) => (`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-103 no-styling-wrapper-divs `packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.98. The likeliest place is lines 18-29 (`export const ServiceList = ({ hostId, services }: ServiceListProps) => {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 60903467-104 no-hand-rolled-lists `packages/ui/react-ui-trace/src/components/ServiceList/ServiceList.tsx:18`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.86. The likeliest place is lines 18-29 (`export const ServiceList = ({ hostId, services }: ServiceListProps) => {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `94efc6d7a3614af29c16258991365495583e50ba`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 104 violations written to fragments, 765 uncertain, 4027 clean, 0 unanswered
- left for an agentic reviewer: 133 batch(es)

```text
requests: 1999 (437 verdicts re-asked with context the model requested)
estimated input tokens: 21475432
billed input tokens: 20100830 (cost $0.8442)
measured chars per token: 3.21
```
