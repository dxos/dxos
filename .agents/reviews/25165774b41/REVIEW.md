---
branch: dm/agent-service-routing-db6479
commit: 25165774b41640fb8d38168e1c9ee9eb85153e37
base: 30c72962af7856739f3c80e231101ba8fc6f8f03
mode: fast
createdAt: 2026-12-26T16:17:19.050Z
isFinalized: true
groups: 382
rules: [agent-event-names-its-object, agent-trigger-declares-the-service, apis-in-structured-blocks, atom-lifetime-bound-to-owner, attribute-every-decision, bounded-live-state, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, log-fire-and-forget-rejections, machine-written-prompt-text-is-synthetic, mutate-echo-arrays-with-splice, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, one-changeset-per-pr, per-test-mutable-fixtures, retries-via-schedule-with-evidence, reuse-shared-test-layer, stable-component-for-optional-content, standing-instructions-live-in-skills, story-for-new-ui-component, structured-logging-not-console, test-real-scenario-not-narrower-proxy, usage-shapes-the-api, use-context-scoped-cancellation, workerd-variant-imports-conditioned-barrel]
reviewId: 25165774b41
---

_3 error(s), 47 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 25165774b41-1 - ignored:false-positive - one-changeset-per-pr - .changeset/agent-prompt-annotations.md:5
- 25165774b41-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206
- 25165774b41-3 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- 25165774b41-4 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257
- 25165774b41-5 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:843
- 25165774b41-6 - ignored:false-positive - no-trivial-wrappers-over-official-apis - packages/core/compute/agent-runtime/src/agent-service/EventRouter.test.ts:51
- 25165774b41-7 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant-evals/src/runner.ts:49
- 25165774b41-8 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant-evals/src/runner.ts:301
- 25165774b41-9 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant-toolkit/src/skills/agent/operations/relay.ts:65
- 25165774b41-10 - ignored:false-positive - agent-trigger-declares-the-service - packages/core/compute/assistant-toolkit/src/skills/delegation/operations/agent-delegate.ts:13
- 25165774b41-11 - ignored:false-positive - agent-trigger-declares-the-service - packages/core/compute/assistant-toolkit/src/skills/delegation/operations/session-delegate.ts:12
- 25165774b41-12 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/assistant-toolkit/src/skills/skill-manager/operations/enabled-skills.ts:25
- 25165774b41-13 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/assistant/src/session/AiContext.ts:213
- 25165774b41-14 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.ts:213
- 25165774b41-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/session/AiContext.ts:381
- 25165774b41-16 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/core/compute/assistant/src/session/AiContext.ts:381
- 25165774b41-17 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/session/AiContext.ts:846
- 25165774b41-18 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:506
- 25165774b41-19 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/compute/compute/src/Agent.ts:222
- 25165774b41-20 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Agent.ts:333
- 25165774b41-21 - ignored:pre-existing - reuse-shared-test-layer - packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:733
- 25165774b41-22 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:20
- 25165774b41-23 - ignored:pre-existing - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-assistant/dx.config.ts:211
- 25165774b41-24 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- 25165774b41-25 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/capabilities/agent-service.test.ts:107
- 25165774b41-26 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-assistant/src/capabilities/chat-agent-runner.test.ts:268
- 25165774b41-27 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/capabilities/session-skills.test.ts:44
- 25165774b41-28 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43
- 25165774b41-29 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177
- 25165774b41-30 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393
- 25165774b41-31 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561
- 25165774b41-32 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609
- 25165774b41-33 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:633
- 25165774b41-34 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:725
- 25165774b41-35 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:729
- 25165774b41-36 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:180
- 25165774b41-37 - ignored:intentional - declare-optional-services-with-noop-layers - packages/plugins/plugin-assistant/src/operations/bind-chat-context.ts:15
- 25165774b41-38 - ignored:false-positive - bounded-live-state - packages/plugins/plugin-assistant/src/util/create-chat.ts:26
- 25165774b41-39 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:121
- 25165774b41-40 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:13
- 25165774b41-41 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:117
- 25165774b41-42 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:238
- 25165774b41-43 - ignored:intentional - agent-event-names-its-object - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:174
- 25165774b41-44 - ignored:pre-existing - usage-shapes-the-api - packages/plugins/plugin-tasks/PLUGIN.mdl:379
- 25165774b41-45 - ignored:out-of-scope - standing-instructions-live-in-skills - packages/plugins/plugin-tasks/src/operations/assign-item.ts:43
- 25165774b41-46 - ignored:false-positive - machine-written-prompt-text-is-synthetic - packages/plugins/plugin-tasks/src/operations/assign-item.ts:55
- 25165774b41-47 - ignored:false-positive - agent-trigger-declares-the-service - packages/plugins/plugin-tasks/src/operations/assign-item.ts:55
- 25165774b41-48 - ignored:pre-existing - stable-component-for-optional-content - packages/stories/stories-assistant/src/stories/outline/OutlineAssign.stories.tsx:59
- 25165774b41-49 - ignored:false-positive - story-for-new-ui-component - packages/ui/react-ui-trace/src/components/ProcessTree/StatusIcon.tsx:16
- 25165774b41-50 - ignored:pre-existing - apis-in-structured-blocks - packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37

## Issues

# WARN 25165774b41-1 one-changeset-per-pr `.changeset/agent-prompt-annotations.md:5`

System One judges this a likely violation of `one-changeset-per-pr` (A PR carries at most one changeset, and none for a chore), p=0.83. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-2 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 206-224 (`const delegationHarness: DelegationHarness = { pending: [], completed: [] };`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-3 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 330-348 (`const ScriptedTestLayer = (`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-4 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:257`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 257-272 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.41). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:843`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 843-866 (`export const serviceFromHandles = (`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-6 no-trivial-wrappers-over-official-apis `packages/core/compute/agent-runtime/src/agent-service/EventRouter.test.ts:51`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.83. The likeliest place is lines 51-57 (`const route = Effect.fnUntraced(function* (object: Obj.Unknown) {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 25165774b41-7 errors-extend-base-error `packages/core/compute/assistant-evals/src/runner.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 49-69 (`import { trim } from '@dxos/util';`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-8 flat-layer-composition `packages/core/compute/assistant-evals/src/runner.ts:301`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 301-324 (`const sessionOnChat = (`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-9 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant-toolkit/src/skills/agent/operations/relay.ts:65`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.93. The likeliest place is lines 65-76 (`const qualifyEvent = (chat: Agent.Session, event: unknown) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-10 agent-trigger-declares-the-service `packages/core/compute/assistant-toolkit/src/skills/delegation/operations/agent-delegate.ts:13`

System One judges this a likely violation of `agent-trigger-declares-the-service` (An operation that triggers an agent declares `Agent.Service` and starts nothing), p=0.83. The likeliest place is lines 13-24 (`const handler: Operation.WithHandler<typeof AgentDelegate> = AgentDelegate.pipe(`, location confidence 0.55). Judged with added `diff, imports` context after a first pass of 0.53. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-11 agent-trigger-declares-the-service `packages/core/compute/assistant-toolkit/src/skills/delegation/operations/session-delegate.ts:12`

System One judges this a likely violation of `agent-trigger-declares-the-service` (An operation that triggers an agent declares `Agent.Service` and starts nothing), p=0.89. The likeliest place is lines 12-24 (`const handler: Operation.WithHandler<typeof SessionDelegate> = SessionDelegat...`, location confidence 1.00). Judged with added `diff, imports` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-12 declare-optional-services-with-noop-layers `packages/core/compute/assistant-toolkit/src/skills/skill-manager/operations/enabled-skills.ts:25`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 25-32 (`export const enabledSkillsIfBound: Effect.Effect<Skill.Skill[], never, Databa...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-13 atom-lifetime-bound-to-owner `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-14 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.82. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-15 no-try-catch-in-effect-code `packages/core/compute/assistant/src/session/AiContext.ts:381`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 381-404 (`const deadline = Date.now() + (awaitingExternal ? EXTERNAL_WRITE_WAIT_MS : 0);`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-16 retries-via-schedule-with-evidence `packages/core/compute/assistant/src/session/AiContext.ts:381`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.80. The likeliest place is lines 381-404 (`const deadline = Date.now() + (awaitingExternal ? EXTERNAL_WRITE_WAIT_MS : 0);`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-17 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/session/AiContext.ts:846`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 846-867 (`export const useCurrentBinder = <A, E, R>(`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-18 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:506`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 506-522 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-19 mutate-echo-arrays-with-splice `packages/core/compute/compute/src/Agent.ts:222`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.92. The likeliest place is lines 222-244 (`}`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-20 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Agent.ts:333`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 333-349 (`export const loadTasks = (session: Session): Effect.Effect<Task.Task[], never...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-21 reuse-shared-test-layer `packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:733`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.80. The likeliest place is lines 733-756 (`}),`, location confidence 0.42). Judged with added `siblings, similar` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-22 declare-optional-services-with-noop-layers `packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:20`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.90. The likeliest place is lines 20-31 (`const sessionOptions = Effect.gen(function* () {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-23 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-assistant/dx.config.ts:211`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.81. The likeliest place is lines 211-222 (`environments: ['browser', 'node', 'tauri', 'workerd'],`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-24 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 985-989 (`date: 2026-10-21`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-25 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/capabilities/agent-service.test.ts:107`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 107-118 (`await using harness = await Harness.createComposerTestApp({`, location confidence 0.52). Judged with added `imports, test` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-26 no-sleep-in-test `packages/plugins/plugin-assistant/src/capabilities/chat-agent-runner.test.ts:268`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 268-273 (`await new Promise((resolve) => setTimeout(resolve, 4_000));`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-27 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/capabilities/session-skills.test.ts:44`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 44-55 (`return { parts: [ScriptedLanguageModel.text('Done.')] };`, location confidence 0.81). Judged with added `imports, test` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-28 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.83. The likeliest place is lines 43-61 (`const Gate = Operation.make({`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 25165774b41-29 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 177-191 (`export class AiUsageQuotaError extends Error {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-30 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 393-416 (`public readonly retryable = Atom.make<boolean>(false);`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-31 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 561-584 (`return this._runtime.runPromise(`, location confidence 0.41). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-32 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.88. The likeliest place is lines 609-632 (`sendNow(id: string): Promise<void> {`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-33 use-context-scoped-cancellation `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:633`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 633-656 (`async #allDelivered(): Promise<void> {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-34 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:725`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 725-736 (`async request(requestProp: ChatRequest, submission?: PromptSubmission): Promi...`, location confidence 0.41). Judged with added `importers, imports` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-35 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:729`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 729-752 (`async request(requestProp: ChatRequest, submission?: PromptSubmission): Promi...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-36 structured-logging-not-console `packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:180`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.82. The likeliest place is lines 180-191 (`const json = JSON.stringify(data, null, 2);`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-37 declare-optional-services-with-noop-layers `packages/plugins/plugin-assistant/src/operations/bind-chat-context.ts:15`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.82. The likeliest place is lines 15-26 (`const handler: Operation.WithHandler<typeof AssistantOperation.BindChatContex...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 25165774b41-38 bounded-live-state `packages/plugins/plugin-assistant/src/util/create-chat.ts:26`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 26-37 (`export const createChat = Effect.fnUntraced(function* ({ name, instructions, ...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-39 flat-layer-composition `packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:121`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 121-132 (`Effect.provide(`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-40 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 13-22 (`import * as AgentChannels from '@dxos/plugin-agent/AgentChannels';`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-41 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:117`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 117-128 (`const makeLayer = (calls: CallsService.Client, agent?: Agent.ServiceApi) =>`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-42 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:238`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.81. The likeliest place is lines 238-249 (`}),`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-43 agent-event-names-its-object `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:174`

System One judges this a likely violation of `agent-event-names-its-object` (An event about an object targets the object, and the router finds the session), p=0.86. The likeliest place is lines 174-185 (`export const routeTurn = Effect.fnUntraced(function* (`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-44 usage-shapes-the-api `packages/plugins/plugin-tasks/PLUGIN.mdl:379`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.86. The likeliest place is lines 379-402 (````mdl`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-45 standing-instructions-live-in-skills `packages/plugins/plugin-tasks/src/operations/assign-item.ts:43`

System One judges this a likely violation of `standing-instructions-live-in-skills` (What an agent is told to do every time is a skill, not text in the prompt), p=0.97. The likeliest place is lines 43-54 (`- If it is several things (a list, steps, a breakdown, search results), nest ...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-46 machine-written-prompt-text-is-synthetic `packages/plugins/plugin-tasks/src/operations/assign-item.ts:55`

System One judges this a likely violation of `machine-written-prompt-text-is-synthetic` (Text the reader did not write goes into a conversation as synthetic), p=0.80. The likeliest place is lines 55-66 (`ContentBlock.Text.make({ text: context, disposition: 'synthetic' }),`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-47 agent-trigger-declares-the-service `packages/plugins/plugin-tasks/src/operations/assign-item.ts:55`

System One judges this a likely violation of `agent-trigger-declares-the-service` (An operation that triggers an agent declares `Agent.Service` and starts nothing), p=0.91. The likeliest place is lines 55-66 (`ContentBlock.Text.make({ text: context, disposition: 'synthetic' }),`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-48 stable-component-for-optional-content `packages/stories/stories-assistant/src/stories/outline/OutlineAssign.stories.tsx:59`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.84. The likeliest place is lines 59-67 (`outline={outline}`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-49 story-for-new-ui-component `packages/ui/react-ui-trace/src/components/ProcessTree/StatusIcon.tsx:16`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.88. The likeliest place is lines 16-27 (`export const StatusIcon = ({ state, lost = false }: { state: Process.State; l...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 25165774b41-50 apis-in-structured-blocks `packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.82. The likeliest place is lines 37-48 (`module tree`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `30c72962af7856739f3c80e231101ba8fc6f8f03`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 50 violations written to fragments, 800 uncertain, 2767 clean, 0 unanswered
- left for an agentic reviewer: 156 batch(es)

```text
requests: 1496 (510 verdicts re-asked with context the model requested)
estimated input tokens: 15075561
billed input tokens: 14133663 (cost $0.5936)
measured chars per token: 3.20
```

### Notes on dismissals

- `25165774b41-10`, `-11`, `-47`: each file holds only a handler; its definition in another file declares `Agent.Service`.
  The rule now says so.
- `25165774b41-25`: the test drives the real app and its operations; only the model is scripted.
- `25165774b41-37`: a host with no plugin manager (EDGE, a test) still binds the providers it has.
- `25165774b41-43`: a meeting keeps one session per agent by design, so the caller names it.
