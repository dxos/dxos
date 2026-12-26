---
branch: dm/agent-service-routing-db6479
commit: d755bf7a15d040b5ecd0ced0bd8e91b552c354f9
base: 4690e8b0298e80b803c09bde6670ccdaa51e4b31
mode: fast
createdAt: 2026-12-26T15:45:09.681Z
isFinalized: true
groups: 374
rules: [apis-in-structured-blocks, atom-lifetime-bound-to-owner, attribute-every-decision, bounded-live-state, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, log-fire-and-forget-rejections, machine-written-prompt-text-is-synthetic, mutate-echo-arrays-with-splice, named-durations-and-budgets, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, one-changeset-per-pr, per-test-mutable-fixtures, reuse-shared-test-layer, stable-component-for-optional-content, standing-instructions-live-in-skills, story-for-new-ui-component, structured-logging-not-console, test-real-scenario-not-narrower-proxy, usage-shapes-the-api, use-context-scoped-cancellation, workerd-variant-imports-conditioned-barrel]
reviewId: d755bf7a15d
---

_3 error(s), 47 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d755bf7a15d-1 - ignored:false-positive - one-changeset-per-pr - .changeset/agent-prompt-annotations.md:5
- d755bf7a15d-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206
- d755bf7a15d-3 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- d755bf7a15d-4 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- d755bf7a15d-5 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:70
- d755bf7a15d-6 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:264
- d755bf7a15d-7 - ignored:false-positive - no-trivial-wrappers-over-official-apis - packages/core/compute/agent-runtime/src/agent-service/EventRouter.test.ts:51
- d755bf7a15d-8 - resolved - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/send-event.test.ts:59
- d755bf7a15d-9 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant-evals/src/runner.ts:49
- d755bf7a15d-10 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant-evals/src/runner.ts:301
- d755bf7a15d-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant-toolkit/src/skills/agent/operations/relay.ts:65
- d755bf7a15d-12 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/assistant-toolkit/src/skills/skill-manager/operations/enabled-skills.ts:25
- d755bf7a15d-13 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/assistant/src/session/AiContext.ts:213
- d755bf7a15d-14 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.ts:213
- d755bf7a15d-15 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/session/AiContext.ts:405
- d755bf7a15d-16 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/session/AiContext.ts:846
- d755bf7a15d-17 - ignored:pre-existing - named-durations-and-budgets - packages/core/compute/assistant/src/session/TrajectoryStore.ts:445
- d755bf7a15d-18 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:506
- d755bf7a15d-19 - ignored:pre-existing - apis-in-structured-blocks - packages/core/compute/compute/AGENT-DELEGATION.mdl:313
- d755bf7a15d-20 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/compute/compute/src/Agent.ts:222
- d755bf7a15d-21 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Agent.ts:333
- d755bf7a15d-22 - ignored:pre-existing - reuse-shared-test-layer - packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:720
- d755bf7a15d-23 - ignored:pre-existing - flat-layer-composition - packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:966
- d755bf7a15d-24 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:20
- d755bf7a15d-25 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:937
- d755bf7a15d-26 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43
- d755bf7a15d-27 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177
- d755bf7a15d-28 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393
- d755bf7a15d-29 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561
- d755bf7a15d-30 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609
- d755bf7a15d-31 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:633
- d755bf7a15d-32 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:725
- d755bf7a15d-33 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:729
- d755bf7a15d-34 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:180
- d755bf7a15d-35 - ignored:false-positive - bounded-live-state - packages/plugins/plugin-assistant/src/util/create-chat.ts:26
- d755bf7a15d-36 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/util/sessions.ts:49
- d755bf7a15d-37 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-assistant/src/util/sessions.ts:73
- d755bf7a15d-38 - ignored:pre-existing - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-brain/dx.config.ts:52
- d755bf7a15d-39 - ignored:intentional - declare-optional-services-with-noop-layers - packages/plugins/plugin-brain/src/operations/lookup.ts:30
- d755bf7a15d-40 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:121
- d755bf7a15d-41 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:13
- d755bf7a15d-42 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:117
- d755bf7a15d-43 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:250
- d755bf7a15d-44 - ignored:pre-existing - usage-shapes-the-api - packages/plugins/plugin-tasks/PLUGIN.mdl:379
- d755bf7a15d-45 - ignored:out-of-scope - standing-instructions-live-in-skills - packages/plugins/plugin-tasks/src/operations/assign-item.ts:43
- d755bf7a15d-46 - ignored:false-positive - machine-written-prompt-text-is-synthetic - packages/plugins/plugin-tasks/src/operations/assign-item.ts:55
- d755bf7a15d-47 - ignored:pre-existing - stable-component-for-optional-content - packages/stories/stories-assistant/src/stories/outline/OutlineAssign.stories.tsx:59
- d755bf7a15d-48 - ignored:false-positive - story-for-new-ui-component - packages/ui/react-ui-trace/src/components/ProcessTree/StatusIcon.tsx:16
- d755bf7a15d-49 - resolved - empty-container-uses-empty - packages/ui/react-ui-trace/src/components/SessionList/SessionList.tsx:86
- d755bf7a15d-50 - ignored:pre-existing - apis-in-structured-blocks - packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37

## Issues

# WARN d755bf7a15d-1 one-changeset-per-pr `.changeset/agent-prompt-annotations.md:5`

System One judges this a likely violation of `one-changeset-per-pr` (A PR carries at most one changeset, and none for a chore), p=0.94. This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-2 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 206-224 (`const delegationHarness: DelegationHarness = { pending: [], completed: [] };`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-3 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 330-348 (`const ScriptedTestLayer = (`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 330-348 (`const ScriptedTestLayer = (`, location confidence 0.53). Judged with added `imports, test` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:70`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 70-93 (`export const bindSession = (`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-6 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:264`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 264-287 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-7 no-trivial-wrappers-over-official-apis `packages/core/compute/agent-runtime/src/agent-service/EventRouter.test.ts:51`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.84. The likeliest place is lines 51-57 (`const route = Effect.fnUntraced(function* (object: Obj.Unknown) {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-8 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/send-event.test.ts:59`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.85. The likeliest place is lines 59-66 (`const TestLayer = (agent?: AgentService.Options) =>`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d755bf7a15d-9 errors-extend-base-error `packages/core/compute/assistant-evals/src/runner.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.97. The likeliest place is lines 49-69 (`import { trim } from '@dxos/util';`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-10 flat-layer-composition `packages/core/compute/assistant-evals/src/runner.ts:301`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 301-324 (`const sessionOnChat = (`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant-toolkit/src/skills/agent/operations/relay.ts:65`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.92. The likeliest place is lines 65-76 (`const qualifyEvent = (chat: Agent.Session, event: unknown) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-12 declare-optional-services-with-noop-layers `packages/core/compute/assistant-toolkit/src/skills/skill-manager/operations/enabled-skills.ts:25`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 25-32 (`export const enabledSkillsIfBound: Effect.Effect<Skill.Skill[], never, Databa...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-13 atom-lifetime-bound-to-owner `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.95. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-14 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.85. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-15 no-try-catch-in-effect-code `packages/core/compute/assistant/src/session/AiContext.ts:405`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 405-428 (`const retry = await this.#bindingsQuery.run({ timeout: remaining }).catch((er...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-16 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/session/AiContext.ts:846`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 846-867 (`export const useCurrentBinder = <A, E, R>(`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-17 named-durations-and-budgets `packages/core/compute/assistant/src/session/TrajectoryStore.ts:445`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.80. The likeliest place is lines 445-468 (`export const waitForThread = Effect.fnUntraced(function* (`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-18 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:506`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 506-522 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-19 apis-in-structured-blocks `packages/core/compute/compute/AGENT-DELEGATION.mdl:313`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.80. The likeliest place is lines 313-336 (`The one service for agent work. It is a global singleton, not scoped to a pro...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-20 mutate-echo-arrays-with-splice `packages/core/compute/compute/src/Agent.ts:222`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.89. The likeliest place is lines 222-244 (`}`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-21 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Agent.ts:333`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 333-349 (`export const loadTasks = (session: Session): Effect.Effect<Task.Task[], never...`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-22 reuse-shared-test-layer `packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:720`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.80. The likeliest place is lines 720-743 (`}),`, location confidence 0.31). Judged with added `siblings, similar` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-23 flat-layer-composition `packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:966`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 966-989 (`Effect.sync(() => void calls.push(['setAlarm', [DateTime.toEpochMillis(at), m...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-24 declare-optional-services-with-noop-layers `packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:20`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.91. The likeliest place is lines 20-31 (`const sessionOptions = Effect.gen(function* () {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-25 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:937`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.81. The likeliest place is lines 937-951 (`````, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-26 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.82. The likeliest place is lines 43-61 (`const Gate = Operation.make({`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d755bf7a15d-27 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.95. The likeliest place is lines 177-191 (`export class AiUsageQuotaError extends Error {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-28 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 393-416 (`public readonly retryable = Atom.make<boolean>(false);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-29 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 561-584 (`return this._runtime.runPromise(`, location confidence 0.37). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-30 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.88. The likeliest place is lines 609-632 (`sendNow(id: string): Promise<void> {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-31 use-context-scoped-cancellation `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:633`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 633-656 (`async #allDelivered(): Promise<void> {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-32 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:725`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 725-736 (`async request(requestProp: ChatRequest, submission?: PromptSubmission): Promi...`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-33 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:729`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 729-752 (`async request(requestProp: ChatRequest, submission?: PromptSubmission): Promi...`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-34 structured-logging-not-console `packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:180`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.80. The likeliest place is lines 180-191 (`const json = JSON.stringify(data, null, 2);`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# ERROR d755bf7a15d-35 bounded-live-state `packages/plugins/plugin-assistant/src/util/create-chat.ts:26`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 26-37 (`export const createChat = Effect.fnUntraced(function* ({ name, instructions, ...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-36 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/util/sessions.ts:49`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 49-60 (`prepareSession: (session, about) =>`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-37 flat-layer-composition `packages/plugins/plugin-assistant/src/util/sessions.ts:73`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 73-84 (`Effect.provideService(Registry.Service, registry),`, location confidence 0.75). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-38 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-brain/dx.config.ts:52`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.83. The likeliest place is lines 52-63 (`AppCapability.serviceProvider(`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-39 declare-optional-services-with-noop-layers `packages/plugins/plugin-brain/src/operations/lookup.ts:30`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.80. The likeliest place is lines 30-40 (`export const prepareCurrentLookup = Effect.gen(function* () {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-40 flat-layer-composition `packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:121`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 121-132 (`Effect.provide(`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-41 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 13-22 (`import * as AgentChannels from '@dxos/plugin-agent/AgentChannels';`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-42 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:117`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 117-128 (`const makeLayer = (calls: CallsService.Client, agent?: Agent.ServiceApi) =>`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-43 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:250`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.82. The likeliest place is lines 250-261 (`yield* Deferred.succeed(gates[0], undefined);`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-44 usage-shapes-the-api `packages/plugins/plugin-tasks/PLUGIN.mdl:379`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.86. The likeliest place is lines 379-402 (````mdl`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-45 standing-instructions-live-in-skills `packages/plugins/plugin-tasks/src/operations/assign-item.ts:43`

System One judges this a likely violation of `standing-instructions-live-in-skills` (What an agent is told to do every time is a skill, not text in the prompt), p=0.97. The likeliest place is lines 43-54 (`- If it is several things (a list, steps, a breakdown, search results), nest ...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-46 machine-written-prompt-text-is-synthetic `packages/plugins/plugin-tasks/src/operations/assign-item.ts:55`

System One judges this a likely violation of `machine-written-prompt-text-is-synthetic` (Text the reader did not write goes into a conversation as synthetic), p=0.86. The likeliest place is lines 55-66 (`ContentBlock.Text.make({ text: context, disposition: 'synthetic' }),`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-47 stable-component-for-optional-content `packages/stories/stories-assistant/src/stories/outline/OutlineAssign.stories.tsx:59`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.85. The likeliest place is lines 59-67 (`outline={outline}`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-48 story-for-new-ui-component `packages/ui/react-ui-trace/src/components/ProcessTree/StatusIcon.tsx:16`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.88. The likeliest place is lines 16-27 (`export const StatusIcon = ({ state, lost = false }: { state: Process.State; l...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-49 empty-container-uses-empty `packages/ui/react-ui-trace/src/components/SessionList/SessionList.tsx:86`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.96. The likeliest place is lines 86-97 (`if (sessions.length === 0) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d755bf7a15d-50 apis-in-structured-blocks `packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.80. The likeliest place is lines 37-48 (`module tree`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4690e8b0298e80b803c09bde6670ccdaa51e4b31`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 50 violations written to fragments, 764 uncertain, 2586 clean, 0 unanswered
- left for an agentic reviewer: 152 batch(es)

```text
requests: 1434 (462 verdicts re-asked with context the model requested)
estimated input tokens: 14356127
billed input tokens: 13468837 (cost $0.5657)
measured chars per token: 3.20
```

### Notes on dismissals

- `d755bf7a15d-1`: the PR adds one changeset; this one was on main and only names a verb this PR renames.
- `d755bf7a15d-12`, `-24`, `-39`: the operations declare `Process.ManagerService`, so a host that has it provides it. The
  read is optional because the same code runs where no agent called it.
- `d755bf7a15d-40`: the layer names the agent the test created, so it cannot be a module constant.
- `d755bf7a15d-45`: moving the answer rules to the outline skill needs that skill bound in a project's session, where an
  item of a project's outline lands, and a check against a live model. The text predates this PR as the mention prompt.
- `d755bf7a15d-48`: the icon is an internal part, drawn by the stories of both lists that use it.
