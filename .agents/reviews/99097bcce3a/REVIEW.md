---
branch: worktree-composer-local-coding
commit: 99097bcce3ac6511073db0b6a9ee2541b7edf2db
base: 631f1057bc93f4ad9a5adcc3cc061e46c4b4a509
mode: fast
createdAt: 2026-12-25T13:34:37.250Z
isFinalized: true
groups: 359
rules: [apis-in-structured-blocks, atom-lifetime-bound-to-owner, attribute-every-decision, check-the-platform-first, code-not-in-strings, confirm-in-dialog-notify-in-toast, deferred-callback-owns-its-context, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, errors-extend-base-error, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inject-dependencies-via-constructor, log-fire-and-forget-rejections, machine-written-prompt-text-is-synthetic, minimal-precise-tests, named-durations-and-budgets, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-retries-or-skips-for-flaky-tests, no-sleep-in-test, no-styling-wrapper-divs, no-trivial-wrappers-over-official-apis, no-try-catch-in-effect-code, per-test-mutable-fixtures, retries-via-schedule-with-evidence, state-owned-once, story-for-new-ui-component, test-real-scenario-not-narrower-proxy, use-context-scoped-cancellation]
reviewId: 99097bcce3a
---

_5 error(s), 55 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 99097bcce3a-1 - ignored:pre-existing - apis-in-structured-blocks - packages/core/compute/agent-code-mode/SPEC.mdl:139
- 99097bcce3a-2 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/producer.test.ts:396
- 99097bcce3a-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:532
- 99097bcce3a-4 - ignored:intentional - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:43
- 99097bcce3a-5 - ignored:intentional - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85
- 99097bcce3a-6 - resolved - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:122
- 99097bcce3a-7 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:93
- 99097bcce3a-8 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- 99097bcce3a-9 - ignored:pre-existing - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:641
- 99097bcce3a-10 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:193
- 99097bcce3a-11 - ignored:intentional - state-owned-once - packages/core/compute/assistant/src/harness/Harness.ts:282
- 99097bcce3a-12 - resolved - machine-written-prompt-text-is-synthetic - packages/core/compute/assistant/src/harness/Harness.ts:762
- 99097bcce3a-13 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:29
- 99097bcce3a-14 - resolved - no-sleep-in-test - packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:29
- 99097bcce3a-15 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/harness/thread-scheduler.ts:107
- 99097bcce3a-16 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 99097bcce3a-17 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:174
- 99097bcce3a-18 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:198
- 99097bcce3a-19 - ignored:pre-existing - no-module-level-object-caches - packages/core/compute/assistant/src/session/TrajectoryStore.ts:506
- 99097bcce3a-20 - ignored:pre-existing - attribute-every-decision - packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:615
- 99097bcce3a-21 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/trajectory/Transcript.ts:1
- 99097bcce3a-22 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:885
- 99097bcce3a-23 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/block-info.ts:1
- 99097bcce3a-24 - ignored:pre-existing - inject-dependencies-via-constructor - packages/plugins/plugin-assistant/src/chat-model/block-info.ts:1
- 99097bcce3a-25 - ignored:pre-existing - state-owned-once - packages/plugins/plugin-assistant/src/chat-model/block-info.ts:25
- 99097bcce3a-26 - ignored:false-positive - minimal-precise-tests - packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:397
- 99097bcce3a-27 - ignored:pre-existing - errors-extend-base-error - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177
- 99097bcce3a-28 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393
- 99097bcce3a-29 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561
- 99097bcce3a-30 - ignored:false-positive - log-fire-and-forget-rejections - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609
- 99097bcce3a-31 - ignored:intentional - use-context-scoped-cancellation - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:641
- 99097bcce3a-32 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:729
- 99097bcce3a-33 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1
- 99097bcce3a-34 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/thread.test.ts:398
- 99097bcce3a-35 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:307
- 99097bcce3a-36 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:92
- 99097bcce3a-37 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:750
- 99097bcce3a-38 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:980
- 99097bcce3a-39 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.stories.tsx:24
- 99097bcce3a-40 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatPrompt.stories.tsx:74
- 99097bcce3a-41 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatPrompt.stories.tsx:89
- 99097bcce3a-42 - ignored:pre-existing - check-the-platform-first - packages/plugins/plugin-claude/PLUGIN.mdl:216
- 99097bcce3a-43 - resolved - named-durations-and-budgets - packages/plugins/plugin-dev-shell/src/shell/pick-directory.ts:9
- 99097bcce3a-44 - ignored:intentional - code-not-in-strings - packages/plugins/plugin-dev-shell/src/shell/pick-directory.ts:17
- 99097bcce3a-45 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-dev-shell/src/vite-plugin/agent-host-middleware.ts:47
- 99097bcce3a-46 - ignored:intentional - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-dev-shell/src/vite-plugin/pick-directory.test.ts:51
- 99097bcce3a-47 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77
- 99097bcce3a-48 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-native/PLUGIN.mdl:317
- 99097bcce3a-49 - ignored:pre-existing - no-retries-or-skips-for-flaky-tests - packages/sdk/client-e2e/src/spaces.test.ts:785
- 99097bcce3a-50 - ignored:pre-existing - no-casts - packages/sdk/client-e2e/src/spaces.test.ts:1073
- 99097bcce3a-51 - ignored:pre-existing - no-casts - packages/sdk/client/src/echo/space-proxy.ts:169
- 99097bcce3a-52 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/client/src/echo/space-proxy.ts:457
- 99097bcce3a-53 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/sdk/client/src/echo/space-proxy.ts:481
- 99097bcce3a-54 - ignored:pre-existing - deferred-callback-owns-its-context - packages/sdk/client/src/echo/space-proxy.ts:481
- 99097bcce3a-55 - ignored:pre-existing - log-fire-and-forget-rejections - packages/sdk/client/src/echo/space-proxy.ts:673
- 99097bcce3a-56 - ignored:pre-existing - error-messages-carry-context - packages/sdk/client/src/echo/space-proxy.ts:937
- 99097bcce3a-57 - ignored:pre-existing - no-trivial-wrappers-over-official-apis - packages/stories/stories-assistant/src/stories/chat/Goals.stories.tsx:49
- 99097bcce3a-58 - ignored:false-positive - story-for-new-ui-component - packages/ui/react-ui-form/src/components/fields/DirectoryField.tsx:17
- 99097bcce3a-59 - ignored:intentional - confirm-in-dialog-notify-in-toast - packages/ui/react-ui-form/src/components/fields/TextField.tsx:132
- 99097bcce3a-60 - ignored:pre-existing - no-casts - packages/ui/react-ui-form/src/components/resolve-field.ts:148

## Issues

# WARN 99097bcce3a-1 apis-in-structured-blocks `packages/core/compute/agent-code-mode/SPEC.mdl:139`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.83. The likeliest place is lines 139-150 (`| `query`, `make`, `add`, `update`, `remove`, `ref`, `flush`  | sandbox | the...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-2 code-not-in-strings `packages/core/compute/agent-code-mode/src/producer.test.ts:396`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.84. The likeliest place is lines 396-401 (``const AddNote = yield* Database.resolve('${keyOf(AddNote)}');\n` +`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-3 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:532`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 532-542 (`const tryParseJson = (text: string): unknown => {`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-4 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:43`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 43-54 (`const scripted =`, location confidence 0.38). Judged with added `imports, test` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-5 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:85`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 85-96 (`const makeConversation = Effect.gen(function* () {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-6 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/harness-threads.test.ts:122`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 122-133 (`const text = promptText(request.prompt);`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-7 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:93`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 93-98 (`const delegationRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-8 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 194-205 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-9 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:641`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 641-664 (`decision D-1: One harness in `@dxos/assistant` owns the whole agent loop. It ...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-10 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:193`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 193-218 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-11 state-owned-once `packages/core/compute/assistant/src/harness/Harness.ts:282`

System One judges this a likely violation of `state-owned-once` (Track state on the record that owns it, not in a side-table), p=0.81. The likeliest place is lines 282-293 (`let postOwners = yield* PostOwnersCell.get;`, location confidence 0.54). Judged with added `diff, imports, siblings` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-12 machine-written-prompt-text-is-synthetic `packages/core/compute/assistant/src/harness/Harness.ts:762`

System One judges this a likely violation of `machine-written-prompt-text-is-synthetic` (Text the reader did not write goes into a conversation as synthetic), p=0.82. The likeliest place is lines 762-785 (`: began?.request !== undefined`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-13 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 29-40 (`ran.push([Message.extractText(message), thread]);`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-14 no-sleep-in-test `packages/core/compute/assistant/src/harness/thread-scheduler.test.ts:29`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.97. The likeliest place is lines 29-40 (`ran.push([Message.extractText(message), thread]);`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-15 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/harness/thread-scheduler.ts:107`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 107-118 (`export const runLanes = <R>(`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 99097bcce3a-16 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-17 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:174`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.89. The likeliest place is lines 174-185 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-18 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:198`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 198-209 (`Layer.provide(Operation.withInvocationOptions({ conversation: Obj.getURI(this...`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-19 no-module-level-object-caches `packages/core/compute/assistant/src/session/TrajectoryStore.ts:506`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 506-522 (`export const toMessage = (entry: Reducer.PromptEntry): Message.Message => {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-20 attribute-every-decision `packages/core/compute/compute/docs/trajectory/LIGHT-THREADS.mdl:615`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.81. The likeliest place is lines 615-638 (`- A second feed per thread; loses the shared history and doubles the cache.`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-21 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/trajectory/Transcript.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import { type ContentBlock } from '@dxos/types';`, location confidence 0.62). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-22 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:885`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.82. The likeliest place is lines 885-901 (`date: 2026-10-21`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-23 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/block-info.ts:1`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.93. The likeliest place is lines 1-18 (`import { FeedProtocol } from '@dxos/protocols';`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-24 inject-dependencies-via-constructor `packages/plugins/plugin-assistant/src/chat-model/block-info.ts:1`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.80. The likeliest place is lines 1-18 (`import { FeedProtocol } from '@dxos/protocols';`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-25 state-owned-once `packages/plugins/plugin-assistant/src/chat-model/block-info.ts:25`

System One judges this a likely violation of `state-owned-once` (Track state on the record that owns it, not in a side-table), p=0.82. The likeliest place is lines 25-32 (`export const recordBlock = (message: Message.Message, block: string | undefin...`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-26 minimal-precise-tests `packages/plugins/plugin-assistant/src/chat-model/chat-model.scripted.node.test.ts:397`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.81. The likeliest place is lines 397-420 (`it.live(`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 99097bcce3a-27 errors-extend-base-error `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:177`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.95. The likeliest place is lines 177-191 (`export class AiUsageQuotaError extends Error {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-28 atom-lifetime-bound-to-owner `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:393`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.92. The likeliest place is lines 393-416 (`public readonly retryable = Atom.make<boolean>(false);`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-29 flat-layer-composition `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:561`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 561-584 (`return this._runtime.runPromise(`, location confidence 0.37). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-30 log-fire-and-forget-rejections `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:609`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.90. The likeliest place is lines 609-632 (`sendNow(id: string): Promise<void> {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-31 use-context-scoped-cancellation `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:641`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.87. The likeliest place is lines 641-652 (`const { idle } = this.#outbox;`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-32 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/chat-model/chat-model.ts:729`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 729-752 (`async request(requestProp: ChatRequest, submission?: PromptSubmission): Promi...`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-33 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 1-21 (`import { describe, test } from 'vitest';`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-34 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/thread.test.ts:398`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.82. The likeliest place is lines 398-414 (`describe('resolveRewind', () => {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-35 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:307`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 307-315 (`const deliveryRows = new WeakMap<`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-36 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:92`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 92-108 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-37 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:750`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 750-773 (`useEffect(() => {`, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-38 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:980`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 980-1011 (`const ChatContextDrawer = () => {`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-39 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatGoals.stories.tsx:24`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.85. The likeliest place is lines 24-35 (`const meta = {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-40 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatPrompt.stories.tsx:74`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 74-88 (`return (`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-41 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-assistant/src/components/ChatPrompt/ChatPrompt.stories.tsx:89`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 89-100 (`const meta = {`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-42 check-the-platform-first `packages/plugins/plugin-claude/PLUGIN.mdl:216`

System One judges this a likely violation of `check-the-platform-first` (Prefer what the platform provides, and record how mature it is), p=0.82. The likeliest place is lines 216-239 (`429, where the server says it did not act, is retried`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-43 named-durations-and-budgets `packages/plugins/plugin-dev-shell/src/shell/pick-directory.ts:9`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.80. The likeliest place is lines 9-16 (`const DIALOG_TIMEOUT_MS = 600_000;`, location confidence 1.00). Judged with added `siblings` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-44 code-not-in-strings `packages/plugins/plugin-dev-shell/src/shell/pick-directory.ts:17`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 17-28 (`const PICK_DIRECTORY_SCRIPT = ``, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-45 code-not-in-strings `packages/plugins/plugin-dev-shell/src/vite-plugin/agent-host-middleware.ts:47`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.95. The likeliest place is lines 47-58 (`const { AgentSidecar } = await import(process.env.DX_AGENT_HOST_MODULE);`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-46 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-dev-shell/src/vite-plugin/pick-directory.test.ts:51`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 51-65 (`answer('for last; do :; done; printf "%s/\\n" "$last"');`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-47 no-sleep-in-test `packages/plugins/plugin-dev-shell/src/vite-plugin/shell-middleware.test.ts:77`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.87. The likeliest place is lines 77-88 (`test('kills a script that outruns its timeout, and the group it spawned', asy...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-48 attribute-every-decision `packages/plugins/plugin-native/PLUGIN.mdl:317`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 317-328 (`rejected: a total download budget — a large update on a slow connection would...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-49 no-retries-or-skips-for-flaky-tests `packages/sdk/client-e2e/src/spaces.test.ts:785`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.93. The likeliest place is lines 785-808 (`test('import space archive', { timeout: 3_000, retry: 1 }, async () => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 99097bcce3a-50 no-casts `packages/sdk/client-e2e/src/spaces.test.ts:1073`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 1073-1096 (`exported.feeds![0].messages.map((msg) => Obj.fromJSON(msg, { refResolver })),`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 99097bcce3a-51 no-casts `packages/sdk/client/src/echo/space-proxy.ts:169`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 169-192 (`private readonly _db!: DatabaseImpl;`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-52 no-try-catch-in-effect-code `packages/sdk/client/src/echo/space-proxy.ts:457`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 457-480 (`this._ctx = new Context({ parent: ctx });`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-53 retries-via-schedule-with-evidence `packages/sdk/client/src/echo/space-proxy.ts:481`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.87. The likeliest place is lines 481-504 (`scheduleTask(this._ctx, () => this._retryInitialization(ctx), delay);`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-54 deferred-callback-owns-its-context `packages/sdk/client/src/echo/space-proxy.ts:481`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.88. The likeliest place is lines 481-504 (`scheduleTask(this._ctx, () => this._retryInitialization(ctx), delay);`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-55 log-fire-and-forget-rejections `packages/sdk/client/src/echo/space-proxy.ts:673`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.87. The likeliest place is lines 673-696 (`}`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-56 error-messages-carry-context `packages/sdk/client/src/echo/space-proxy.ts:937`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 937-953 (`}`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-57 no-trivial-wrappers-over-official-apis `packages/stories/stories-assistant/src/stories/chat/Goals.stories.tsx:49`

System One judges this a likely violation of `no-trivial-wrappers-over-official-apis` (Do not extract a helper that only forwards to an official API), p=0.82. The likeliest place is lines 49-55 (`const update = (id: string, state: Goals.State, note?: string) =>`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-58 story-for-new-ui-component `packages/ui/react-ui-form/src/components/fields/DirectoryField.tsx:17`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 17-26 (`export const DirectoryField = ({ action, ...props }: FormFieldRendererProps<s...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 99097bcce3a-59 confirm-in-dialog-notify-in-toast `packages/ui/react-ui-form/src/components/fields/TextField.tsx:132`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.89. The likeliest place is lines 132-145 (`disabled={!!readonly}`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 99097bcce3a-60 no-casts `packages/ui/react-ui-form/src/components/resolve-field.ts:148`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.91. The likeliest place is lines 148-160 (`if (SchemaEx.isNestedType(type)) {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `631f1057bc93f4ad9a5adcc3cc061e46c4b4a509`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 60 violations written to fragments, 770 uncertain, 2204 clean, 0 unanswered
- left for an agentic reviewer: 152 batch(es)

```text
requests: 1334 (450 verdicts re-asked with context the model requested)
estimated input tokens: 14655903
billed input tokens: 13998211 (cost $0.5879)
measured chars per token: 3.14
```

### Dismissals

Every `ignored:pre-existing` row points at a line this PR did not add or change, checked with `git diff` against the merge-base.

- 99097bcce3a-4, 99097bcce3a-46: turns and the folder dialog are scripted on purpose, to hold them at moments a real model or dialog cannot be held at; the harness, the feed and the shell are the real ones.
- 99097bcce3a-5: the helper builds a harness per conversation, and the test ends one and opens another on the same storage.
- 99097bcce3a-11: the owner must survive a restart, which forgets the thread the message was for, and the message format has no field for it.
- 99097bcce3a-26: the presses it covers (three different prompts) fail in another way than the repeated press of the test beside it.
- 99097bcce3a-30: the promise is returned to the caller, who handles the rejection; only the internal chain ignores it.
- 99097bcce3a-31: the class has no `Context`; the timer ends with the wait, after 10 seconds at most.
- 99097bcce3a-44: the browser sends the script to the dev server's shell, so there is no file on that side to run.
- 99097bcce3a-58: the `Directory` stories in `Form.stories.tsx` show the field.
- 99097bcce3a-59: the error belongs to one field, and a form shows field errors under the field.
