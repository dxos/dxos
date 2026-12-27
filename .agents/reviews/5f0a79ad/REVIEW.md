---
branch: dm/compassionate-keller-t0pkgx
commit: 5f0a79ade51f5a88243a652e2af7cbe7829bfcb1
base: 1b4efd0e1ba9d3f0501e9b0b3840d78b58359860
mode: fast
createdAt: 2026-12-16T19:42:16.654Z
isFinalized: true
groups: 297
rules: [attribute-every-decision, bounded-live-state, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, errors-extend-base-error, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inline-obj-parent, namespace-export-with-internal-hiding, no-casts, no-hand-rolled-lists, no-mixed-promise-effect-lifecycle, no-sleep-in-test, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, per-test-mutable-fixtures, retries-via-schedule-with-evidence, state-owned-once, story-for-new-ui-component, test-real-scenario-not-narrower-proxy]
reviewId: 5f0a79ad
---

_4 error(s), 45 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 5f0a79ad-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-code-mode/src/producer.ts:135
- 5f0a79ad-2 - ignored:false-positive - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:427
- 5f0a79ad-3 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330
- 5f0a79ad-4 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1001
- 5f0a79ad-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1793
- 5f0a79ad-6 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:243
- 5f0a79ad-7 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:243
- 5f0a79ad-8 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:787
- 5f0a79ad-9 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/delegation-scripted.test.ts:58
- 5f0a79ad-10 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/goals-scripted.test.ts:52
- 5f0a79ad-11 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/goals-scripted.test.ts:62
- 5f0a79ad-12 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:38
- 5f0a79ad-13 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/agent-runtime/src/agent-service/index.ts:1
- 5f0a79ad-14 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/skill-hooks.test.ts:353
- 5f0a79ad-15 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant-evals/src/evals/code-mode.eval.ts:92
- 5f0a79ad-16 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant-evals/src/runner.ts:49
- 5f0a79ad-17 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant-evals/src/runner.ts:296
- 5f0a79ad-18 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant-toolkit/src/supervisor/delegation-strategy.ts:29
- 5f0a79ad-19 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:1145
- 5f0a79ad-20 - ignored:intentional - state-owned-once - packages/core/compute/assistant/src/harness/Goals.ts:158
- 5f0a79ad-21 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/Goals.ts:182
- 5f0a79ad-22 - ignored:false-positive - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:192
- 5f0a79ad-23 - ignored:pre-existing - bounded-live-state - packages/core/compute/assistant/src/harness/Harness.ts:1108
- 5f0a79ad-24 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.ts:127
- 5f0a79ad-25 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/assistant/src/index.ts:1
- 5f0a79ad-26 - ignored:pre-existing - no-casts - packages/core/compute/assistant/src/request/AiRequest.ts:437
- 5f0a79ad-27 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/assistant/src/request/AiRequest.ts:509
- 5f0a79ad-28 - ignored:false-positive - no-try-catch-in-effect-code - packages/core/compute/assistant/src/request/AiRequest.ts:623
- 5f0a79ad-29 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 5f0a79ad-30 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:174
- 5f0a79ad-31 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:198
- 5f0a79ad-32 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:813
- 5f0a79ad-33 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-assistant/src/chat-model/chat-name.node.test.ts:26
- 5f0a79ad-34 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/chat-model/chat-name.node.test.ts:26
- 5f0a79ad-35 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-assistant/src/chat-model/chat-name.node.test.ts:58
- 5f0a79ad-36 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-assistant/src/chat-model/trajectory-view.ts:127
- 5f0a79ad-37 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-assistant/src/Chat.ts:1
- 5f0a79ad-38 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:504
- 5f0a79ad-39 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:631
- 5f0a79ad-40 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1247
- 5f0a79ad-41 - resolved - story-for-new-ui-component - packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.tsx:39
- 5f0a79ad-42 - ignored:false-positive - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.tsx:51
- 5f0a79ad-43 - ignored:intentional - no-hand-rolled-lists - packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.tsx:63
- 5f0a79ad-44 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/containers/ChatArticle/ChatArticle.tsx:270
- 5f0a79ad-45 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/AcpAgent.ts:81
- 5f0a79ad-46 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/EdgeAgent.ts:217
- 5f0a79ad-47 - ignored:false-positive - attribute-every-decision - packages/stories/stories-assistant/fixtures/hello-worker/SPEC.mdl:72
- 5f0a79ad-48 - ignored:intentional - no-trivial-wrappers-over-official-apis - packages/stories/stories-assistant/src/stories/chat/Goals.stories.tsx:49
- 5f0a79ad-49 - ignored:pre-existing - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:530

## Issues

# WARN 5f0a79ad-1 declare-optional-services-with-noop-layers `packages/core/compute/agent-code-mode/src/producer.ts:135`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 135-146 (`}),`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-2 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:427`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 427-439 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-3 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:330`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 330-348 (`const ScriptedTestLayer = (`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1001`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.83. The likeliest place is lines 1001-1024 (`yield* session.waitForCompletion();`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-5 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1793`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 1793-1816 (`const defaulted = new Set<string>();`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-6 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:243`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.95. The likeliest place is lines 243-266 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-7 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:243`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 243-266 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-8 error-messages-carry-context `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:787`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 787-809 (`Effect.flatMap(handleFor(chat), (handle) => handle.terminate()),`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-9 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/delegation-scripted.test.ts:58`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 58-65 (`const delegationHarness: DelegationHarness = { pending: [], completed: [] };`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-10 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/goals-scripted.test.ts:52`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 52-61 (`const layer = (extensions: ExtensionOptions, script: Step[]) =>`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/goals-scripted.test.ts:62`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 62-73 (`const readFeed = (feed: Feed.Feed) =>`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-12 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-lifecycle.test.ts:38`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 38-49 (`const makeHarness = Effect.gen(function* () {`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-13 import-as-namespace-is-all-or-nothing `packages/core/compute/agent-runtime/src/agent-service/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`export * as AgentService from './AgentService.ts';`, location confidence 0.82). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-14 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/skill-hooks.test.ts:353`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 353-367 (`const failingModelLayer = (skills: Skill.Skill[], delegationStrategy?: Delega...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-15 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant-evals/src/evals/code-mode.eval.ts:92`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 92-110 (`const SEEDED = [`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5f0a79ad-16 errors-extend-base-error `packages/core/compute/assistant-evals/src/runner.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.97. The likeliest place is lines 49-64 (`import { trim } from '@dxos/util';`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-17 flat-layer-composition `packages/core/compute/assistant-evals/src/runner.ts:296`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 296-307 (`const sessionOnChat = (`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-18 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant-toolkit/src/supervisor/delegation-strategy.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 29-43 (`const resolveArtifactRef = (id: string): Effect.Effect<Ref.Ref<Obj.Unknown>, ...`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-19 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:1145`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 1145-1168 (`rejected: Holding the supervisor back until fork and merge are in the harness.`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-20 state-owned-once `packages/core/compute/assistant/src/harness/Goals.ts:158`

System One judges this a likely violation of `state-owned-once` (Track state on the record that owns it, not in a side-table), p=0.83. The likeliest place is lines 158-169 (`export const extension = (feed: Feed.Feed, db: Database.Database, { maxIdle =...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-21 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/Goals.ts:182`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 182-193 (`return {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-22 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:192`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 192-217 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5f0a79ad-23 bounded-live-state `packages/core/compute/assistant/src/harness/Harness.ts:1108`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.82. The likeliest place is lines 1108-1131 (`delegations.push({ pid, id: next.id });`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-24 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.ts:127`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 127-138 (`const start = (message: Message.Message, thread: Trajectory.ThreadId | undefi...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-25 namespace-export-with-internal-hiding `packages/core/compute/assistant/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.97. The likeliest place is lines 1-12 (`export * from './tool-runtime/index.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5f0a79ad-26 no-casts `packages/core/compute/assistant/src/request/AiRequest.ts:437`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 437-460 (`AiParser.parseResponse({`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-27 error-messages-carry-context `packages/core/compute/assistant/src/request/AiRequest.ts:509`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 509-532 (`if (toolCalls.length === 0) {`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-28 no-try-catch-in-effect-code `packages/core/compute/assistant/src/request/AiRequest.ts:623`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 623-646 (`const enrichToolCallBlock = (`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 5f0a79ad-29 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-30 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:174`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.89. The likeliest place is lines 174-185 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-31 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:198`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 198-209 (`Layer.provide(Operation.withInvocationOptions({ conversation: Obj.getURI(this...`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-32 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:813`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.89. The likeliest place is lines 813-836 (`do: Ask the assistant to build what the spec describes, in a sandbox.`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-33 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-assistant/src/chat-model/chat-name.node.test.ts:26`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 26-39 (`const externalAgent: MakeTurnProducer = ({ feed }) =>`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-34 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/chat-model/chat-name.node.test.ts:26`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 26-39 (`const externalAgent: MakeTurnProducer = ({ feed }) =>`, location confidence 0.66). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-35 no-sleep-in-test `packages/plugins/plugin-assistant/src/chat-model/chat-name.node.test.ts:58`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.97. The likeliest place is lines 58-65 (`const untilNamed = (chat: Agent.Session) =>`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-36 retries-via-schedule-with-evidence `packages/plugins/plugin-assistant/src/chat-model/trajectory-view.ts:127`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.80. The likeliest place is lines 127-138 (`export const loadViewBase = Effect.fnUntraced(function* (`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-37 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-assistant/src/Chat.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-10 (`import { Chat as ChatParts } from './components/Chat/index.ts';`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-38 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:504`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 504-525 (`const ChatContent = Util.composable<HTMLDivElement, ChatContentProps>(({ chil...`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-39 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:631`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.86. The likeliest place is lines 631-651 (`const useInPlaceUpdates = (model: FeedModel, messages: readonly Message.Messa...`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-40 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1247`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.80. The likeliest place is lines 1247-1270 (`const ChatSuggestions = ({ classNames, suggestions, onSelect }: ChatSuggestio...`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-41 story-for-new-ui-component `packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.tsx:39`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.94. The likeliest place is lines 39-50 (`export const ChatGoals = ({ classNames, goals }: ChatGoalsProps) => {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-42 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.tsx:51`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.97. The likeliest place is lines 51-62 (`className={mx(`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-43 no-hand-rolled-lists `packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.tsx:63`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.85. The likeliest place is lines 63-74 (`{goals.map((goal) => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-44 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/containers/ChatArticle/ChatArticle.tsx:270`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.82. The likeliest place is lines 270-281 (`const ForkBar = ({ onBack, onMerge }: ForkBarProps) => {`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-45 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/AcpAgent.ts:81`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 81-92 (`static make = (options: { idleTimeout?: Duration.Input } = {}): Effect.Effect...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-46 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/EdgeAgent.ts:217`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 217-228 (`const append = (messages: Message.Message[]) =>`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-47 attribute-every-decision `packages/stories/stories-assistant/fixtures/hello-worker/SPEC.mdl:72`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.80. The likeliest place is lines 72-86 (`decision D-1: The story that runs a real model with goals and the supervisor ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-48 no-trivial-wrappers-over-official-apis `packages/stories/stories-assistant/src/stories/chat/Goals.stories.tsx:49`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.81. The likeliest place is lines 49-55 (`const update = (id: string, state: Goals.State, note?: string) =>`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 5f0a79ad-49 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:530`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.89. The likeliest place is lines 530-541 (`Obj.setParent(agent, project);`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1b4efd0e1ba9d3f0501e9b0b3840d78b58359860`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 49 violations written to fragments, 558 uncertain, 1911 clean, 0 unanswered
- left for an agentic reviewer: 136 batch(es)

```text
requests: 1110 (314 verdicts re-asked with context the model requested)
estimated input tokens: 12152148
billed input tokens: 11454878 (cost $0.4811)
measured chars per token: 3.18
```

## Triage notes

- Resolved: 11 and 21 use `Effect.fnUntraced`; 41 adds `ChatGoals.stories.tsx` (empty and every state).
- Intentional: 20, `latest` holds this harness's own writes until the feed shows them, as its comment says; 43, the goals are a read-only status read-out with no row to focus or select; 48, `update` builds a scripted tool call with optional fields, not a wrapper over an API.
- False positive: 10 and 12 run the real `AgentService`; 32 and 47 sit on attributed entries (D-63/D-64, D-1); 42 is the list's own labelled group, not a styling wrapper; 2, 15, 22 and 28 point at code with no try/catch or hand-wrapped gen at the flagged lines.
- Pre-existing: every other row is on code this PR moved or left as it was on `main`.

