---
branch: dm/agent-service-routing-db6479
commit: ec7bffd0222a911db0dc6cfe4a727f98916d2c85
base: 30c72962af7856739f3c80e231101ba8fc6f8f03
mode: fast
createdAt: 2026-12-26T16:49:18.221Z
isFinalized: true
groups: 389
rules: [agent-event-names-its-object, agent-trigger-declares-the-service, apis-in-structured-blocks, atom-lifetime-bound-to-owner, barrel-imports-not-internal-paths, bounded-live-state, business-logic-out-of-ui, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, log-fire-and-forget-rejections, machine-written-prompt-text-is-synthetic, mutate-echo-arrays-with-splice, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, one-changeset-per-pr, options-object-with-defaults, per-test-mutable-fixtures, retries-via-schedule-with-evidence, stable-component-for-optional-content, standing-instructions-live-in-skills, story-for-new-ui-component, test-real-scenario-not-narrower-proxy, usage-shapes-the-api, use-context-scoped-cancellation]
reviewId: ec7bffd0222
---

_3 error(s), 44 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- ec7bffd0222-1 - ignored:false-positive - one-changeset-per-pr - .changeset/agent-prompt-annotations.md:5
- ec7bffd0222-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206
- ec7bffd0222-3 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- ec7bffd0222-4 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- ec7bffd0222-5 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:918
- ec7bffd0222-6 - ignored:false-positive - no-trivial-wrappers-over-official-apis - packages/core/compute/agent-runtime/src/agent-service/EventRouter.test.ts:51
- ec7bffd0222-7 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant-evals/src/runner.ts:49
- ec7bffd0222-8 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant-evals/src/runner.ts:301
- ec7bffd0222-9 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant-toolkit/src/skills/agent/operations/relay.ts:65
- ec7bffd0222-10 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/assistant/src/session/AiContext.ts:213
- ec7bffd0222-11 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiContext.ts:213
- ec7bffd0222-12 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/core/compute/assistant/src/session/AiContext.ts:381
- ec7bffd0222-13 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/session/AiContext.ts:405
- ec7bffd0222-14 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/session/AiContext.ts:846
- ec7bffd0222-15 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:506
- ec7bffd0222-16 - ignored:pre-existing - apis-in-structured-blocks - packages/core/compute/compute/AGENT-DELEGATION.mdl:313
- ec7bffd0222-17 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/compute/compute/src/Agent.ts:222
- ec7bffd0222-18 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Agent.ts:333
- ec7bffd0222-19 - ignored:false-positive - barrel-imports-not-internal-paths - packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:25
- ec7bffd0222-20 - ignored:pre-existing - options-object-with-defaults - packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:104
- ec7bffd0222-21 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:20
- ec7bffd0222-22 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-assistant/src/capabilities/chat-agent-runner.test.ts:268
- ec7bffd0222-23 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43
- ec7bffd0222-24 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177
- ec7bffd0222-25 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393
- ec7bffd0222-26 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561
- ec7bffd0222-27 - ignored:pre-existing - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609
- ec7bffd0222-28 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:633
- ec7bffd0222-29 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:725
- ec7bffd0222-30 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:825
- ec7bffd0222-31 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:81
- ec7bffd0222-32 - ignored:intentional - declare-optional-services-with-noop-layers - packages/plugins/plugin-assistant/src/operations/bind-chat-context.ts:15
- ec7bffd0222-33 - ignored:false-positive - bounded-live-state - packages/plugins/plugin-assistant/src/util/create-chat.ts:26
- ec7bffd0222-34 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:121
- ec7bffd0222-35 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:1
- ec7bffd0222-36 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:117
- ec7bffd0222-37 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:238
- ec7bffd0222-38 - ignored:intentional - agent-event-names-its-object - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:174
- ec7bffd0222-39 - ignored:pre-existing - agent-trigger-declares-the-service - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:239
- ec7bffd0222-40 - ignored:pre-existing - usage-shapes-the-api - packages/plugins/plugin-tasks/PLUGIN.mdl:379
- ec7bffd0222-41 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-tasks/src/components/Outline/Outline.tsx:419
- ec7bffd0222-42 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:76
- ec7bffd0222-43 - ignored:out-of-scope - standing-instructions-live-in-skills - packages/plugins/plugin-tasks/src/operations/assign-item.ts:43
- ec7bffd0222-44 - ignored:false-positive - machine-written-prompt-text-is-synthetic - packages/plugins/plugin-tasks/src/operations/assign-item.ts:55
- ec7bffd0222-45 - ignored:pre-existing - stable-component-for-optional-content - packages/stories/stories-assistant/src/stories/outline/OutlineAssign.stories.tsx:59
- ec7bffd0222-46 - ignored:false-positive - story-for-new-ui-component - packages/ui/react-ui-trace/src/components/ProcessTree/StatusIcon.tsx:16
- ec7bffd0222-47 - ignored:pre-existing - apis-in-structured-blocks - packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37

## Issues

# WARN ec7bffd0222-1 one-changeset-per-pr `.changeset/agent-prompt-annotations.md:5`

System One judges this a likely violation of `one-changeset-per-pr` (A PR carries at most one changeset, and none for a chore), p=0.83. This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-2 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:206`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.93. The likeliest place is lines 206-224 (`const delegationHarness: DelegationHarness = { pending: [], completed: [] };`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-3 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 330-348 (`const ScriptedTestLayer = (`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.84. The likeliest place is lines 330-348 (`const ScriptedTestLayer = (`, location confidence 0.50). Judged with added `imports, test` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-5 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:918`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 918-938 (`const withDatabaseOf = <A, E>(`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-6 no-trivial-wrappers-over-official-apis `packages/core/compute/agent-runtime/src/agent-service/EventRouter.test.ts:51`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.83. The likeliest place is lines 51-57 (`const route = Effect.fnUntraced(function* (object: Obj.Unknown) {`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# ERROR ec7bffd0222-7 errors-extend-base-error `packages/core/compute/assistant-evals/src/runner.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.97. The likeliest place is lines 49-69 (`import { trim } from '@dxos/util';`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-8 flat-layer-composition `packages/core/compute/assistant-evals/src/runner.ts:301`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 301-324 (`const sessionOnChat = (`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-9 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant-toolkit/src/skills/agent/operations/relay.ts:65`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.92. The likeliest place is lines 65-76 (`const qualifyEvent = (chat: Agent.Session, event: unknown) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-10 atom-lifetime-bound-to-owner `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-11 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiContext.ts:213`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.83. The likeliest place is lines 213-236 (`export class Binder extends Resource {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-12 retries-via-schedule-with-evidence `packages/core/compute/assistant/src/session/AiContext.ts:381`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.80. The likeliest place is lines 381-404 (`const deadline = Date.now() + (awaitingExternal ? EXTERNAL_WRITE_WAIT_MS : 0);`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-13 no-try-catch-in-effect-code `packages/core/compute/assistant/src/session/AiContext.ts:405`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 405-428 (`const retry = await this.#bindingsQuery.run({ timeout: remaining }).catch((er...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-14 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/session/AiContext.ts:846`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 846-867 (`export const useCurrentBinder = <A, E, R>(`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-15 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:506`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 506-522 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-16 apis-in-structured-blocks `packages/core/compute/compute/AGENT-DELEGATION.mdl:313`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.83. The likeliest place is lines 313-336 (`The one service for agent work. It is a global singleton, not scoped to a pro...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-17 mutate-echo-arrays-with-splice `packages/core/compute/compute/src/Agent.ts:222`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.91. The likeliest place is lines 222-244 (`}`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-18 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Agent.ts:333`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 333-349 (`export const loadTasks = (session: Session): Effect.Effect<Task.Task[], never...`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-19 barrel-imports-not-internal-paths `packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:25`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.82. The likeliest place is lines 25-42 (`import * as EffectEx from '@dxos/effect/EffectEx';`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-20 options-object-with-defaults `packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:104`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.80. The likeliest place is lines 104-115 (`export const make = (options: Options): Agent.ServiceApi => {`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-21 declare-optional-services-with-noop-layers `packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:20`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.90. The likeliest place is lines 20-31 (`const sessionOptions = Effect.gen(function* () {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-22 no-sleep-in-test `packages/plugins/plugin-assistant/src/capabilities/chat-agent-runner.test.ts:268`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 268-273 (`await new Promise((resolve) => setTimeout(resolve, 4_000));`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-23 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:43`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.81. The likeliest place is lines 43-61 (`const Gate = Operation.make({`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# ERROR ec7bffd0222-24 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 177-191 (`export class AiUsageQuotaError extends Error {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-25 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.92. The likeliest place is lines 393-416 (`public readonly retryable = Atom.make<boolean>(false);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-26 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 561-584 (`return this._runtime.runPromise(`, location confidence 0.49). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-27 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.89. The likeliest place is lines 609-632 (`sendNow(id: string): Promise<void> {`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-28 use-context-scoped-cancellation `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:633`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 633-656 (`async #allDelivered(): Promise<void> {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-29 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:725`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 725-736 (`async request(requestProp: ChatRequest, submission?: PromptSubmission): Promi...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-30 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:825`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 825-848 (`async enqueue(requestProp: ChatRequest): Promise<void> {`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-31 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/containers/TracePanel/TracePanel.tsx:81`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.81. The likeliest place is lines 81-92 (`.filter((trigger) => trigger.runnable && scriptIds.has(entityKey(trigger.runn...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-32 declare-optional-services-with-noop-layers `packages/plugins/plugin-assistant/src/operations/bind-chat-context.ts:15`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.80. The likeliest place is lines 15-26 (`const handler: Operation.WithHandler<typeof AssistantOperation.BindChatContex...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR ec7bffd0222-33 bounded-live-state `packages/plugins/plugin-assistant/src/util/create-chat.ts:26`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.81. The likeliest place is lines 26-37 (`export const createChat = Effect.fnUntraced(function* ({ name, instructions, ...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-34 flat-layer-composition `packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:121`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 121-132 (`Effect.provide(`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-35 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-36 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:117`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 117-128 (`const makeLayer = (calls: CallsService.Client, agent?: Agent.ServiceApi) =>`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-37 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:238`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.84. The likeliest place is lines 238-249 (`}),`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-38 agent-event-names-its-object `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:174`

System One judges this a likely violation of `agent-event-names-its-object` (An event about an object targets the object, and the router finds the session), p=0.82. The likeliest place is lines 174-185 (`export const routeTurn = Effect.fnUntraced(function* (`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-39 agent-trigger-declares-the-service `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:239`

System One judges this a likely violation of `agent-trigger-declares-the-service` (An operation that triggers an agent declares `Agent.Service` and starts nothing), p=0.92. The likeliest place is lines 239-250 (`optionalServices: [Agent.Service],`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-40 usage-shapes-the-api `packages/plugins/plugin-tasks/PLUGIN.mdl:379`

System One judges this a likely violation of `usage-shapes-the-api` (Count the callers before designing an op), p=0.88. The likeliest place is lines 379-402 (````mdl`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-41 extract-non-rendering-logic-from-component `packages/plugins/plugin-tasks/src/components/Outline/Outline.tsx:419`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 419-430 (`const follow = (event: Event) => {`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-42 business-logic-out-of-ui `packages/plugins/plugin-tasks/src/containers/OutlineArticle/OutlineArticle.tsx:76`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.81. The likeliest place is lines 76-87 (`if (!db || !taskSet) {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-43 standing-instructions-live-in-skills `packages/plugins/plugin-tasks/src/operations/assign-item.ts:43`

System One judges this a likely violation of `standing-instructions-live-in-skills` (What an agent is told to do every time is a skill, not text in the prompt), p=0.97. The likeliest place is lines 43-54 (`- If it is several things (a list, steps, a breakdown, search results), nest ...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-44 machine-written-prompt-text-is-synthetic `packages/plugins/plugin-tasks/src/operations/assign-item.ts:55`

System One judges this a likely violation of `machine-written-prompt-text-is-synthetic` (Text the reader did not write goes into a conversation as synthetic), p=0.81. The likeliest place is lines 55-66 (`ContentBlock.Text.make({ text: context, disposition: 'synthetic' }),`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-45 stable-component-for-optional-content `packages/stories/stories-assistant/src/stories/outline/OutlineAssign.stories.tsx:59`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.88. The likeliest place is lines 59-67 (`outline={outline}`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-46 story-for-new-ui-component `packages/ui/react-ui-trace/src/components/ProcessTree/StatusIcon.tsx:16`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 16-27 (`export const StatusIcon = ({ state, lost = false }: { state: Process.State; l...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN ec7bffd0222-47 apis-in-structured-blocks `packages/ui/ui-editor/src/extensions/structure/outliner/SPEC.mdl:37`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.80. The likeliest place is lines 37-48 (`module tree`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `30c72962af7856739f3c80e231101ba8fc6f8f03`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 47 violations written to fragments, 807 uncertain, 2822 clean, 0 unanswered
- left for an agentic reviewer: 159 batch(es)

```text
requests: 1513 (503 verdicts re-asked with context the model requested)
estimated input tokens: 15419184
billed input tokens: 14447739 (cost $0.6068)
measured chars per token: 3.20
```

### Notes on dismissals

- `ec7bffd0222-19`: `@dxos/effect/EffectEx` is an exported subpath of the package, not an internal file.
