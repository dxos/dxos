---
branch: worktree-pr14833-followup
commit: 757d4081434a5f8f506ff86cb0478fe2a066edc5
base: 7f6439e658ada1ca8ddd6c257a5431dd7ecd5e22
mode: fast
createdAt: 2026-12-11T20:21:14.372Z
isFinalized: true
groups: 432
rules: [atom-lifetime-bound-to-owner, business-logic-out-of-ui, consistent-file-naming-within-folder, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, named-durations-and-budgets, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-invented-theme-tokens, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, one-operation-per-navigation-intent, operations-resolve-database-from-service, per-test-mutable-fixtures, reactive-state-via-atom-bridge, reuse-shared-test-layer, store-events-not-projections, structured-logging-not-console, use-context-scoped-cancellation, workerd-variant-imports-conditioned-barrel]
reviewId: 757d4081434
---

_0 error(s), 55 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 757d4081434-1 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:404
- 757d4081434-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/ai/src/testing/ScriptedScene.ts:438
- 757d4081434-3 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/Call.ts:10
- 757d4081434-4 - resolved - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/CallGuest.ts:1
- 757d4081434-5 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/CallManager.ts:1
- 757d4081434-6 - ignored:intentional - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-guest.ts:107
- 757d4081434-7 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-manager.ts:452
- 757d4081434-8 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-simulation.ts:147
- 757d4081434-9 - ignored:pre-existing - no-invented-theme-tokens - packages/plugins/plugin-calls/src/components/ResponsiveGrid/ResponsiveGridItem.tsx:92
- 757d4081434-10 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/plugins/plugin-calls/src/index.ts:1
- 757d4081434-11 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/types/CallsService.ts:1
- 757d4081434-12 - ignored:pre-existing - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-meeting/dx.config.ts:94
- 757d4081434-13 - resolved - atom-lifetime-bound-to-owner - packages/plugins/plugin-meeting/src/capabilities/call-extension.ts:70
- 757d4081434-14 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64
- 757d4081434-15 - ignored:pre-existing - reuse-shared-test-layer - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64
- 757d4081434-16 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:109
- 757d4081434-17 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:203
- 757d4081434-18 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:267
- 757d4081434-19 - resolved - consistent-file-naming-within-folder - packages/plugins/plugin-meeting/src/stories/DemoTasks.stories.tsx:92
- 757d4081434-20 - ignored:intentional - declare-optional-services-with-noop-layers - packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:292
- 757d4081434-21 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:424
- 757d4081434-22 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:508
- 757d4081434-23 - ignored:intentional - no-try-catch-in-effect-code - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/avatar-call.ts:108
- 757d4081434-24 - resolved - error-messages-carry-context - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/avatar-call.ts:168
- 757d4081434-25 - ignored:intentional - use-context-scoped-cancellation - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/avatar-call.ts:204
- 757d4081434-26 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/AvatarProcess.ts:112
- 757d4081434-27 - resolved - per-test-mutable-fixtures - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/forwarding.test.ts:1
- 757d4081434-28 - resolved - no-try-catch-in-effect-code - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/heygen.ts:141
- 757d4081434-29 - resolved - error-messages-carry-context - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/heygen.ts:177
- 757d4081434-30 - ignored:intentional - use-context-scoped-cancellation - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/stage.ts:76
- 757d4081434-31 - ignored:intentional - no-try-catch-in-effect-code - packages/plugins/plugin-meeting/src/stories/product-demo/avatar/stage.ts:222
- 757d4081434-32 - ignored:intentional - use-context-scoped-cancellation - packages/plugins/plugin-meeting/src/stories/product-demo/cast.ts:82
- 757d4081434-33 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-meeting/src/stories/product-demo/DemoPanels.tsx:212
- 757d4081434-34 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-meeting/src/stories/product-demo/DemoPanels.tsx:314
- 757d4081434-35 - ignored:false-positive - business-logic-out-of-ui - packages/plugins/plugin-meeting/src/stories/product-demo/facts/FactsPanel.tsx:26
- 757d4081434-36 - ignored:out-of-scope - reactive-state-via-atom-bridge - packages/plugins/plugin-meeting/src/stories/product-demo/facts/FactsPanel.tsx:26
- 757d4081434-37 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-meeting/src/stories/product-demo/FakeSpeakerProcess.test.ts:29
- 757d4081434-38 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/stories/product-demo/FakeSpeakerProcess.test.ts:141
- 757d4081434-39 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/stories/product-demo/FakeSpeakerProcess.ts:83
- 757d4081434-40 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-meeting/src/stories/product-demo/kai.ts:40
- 757d4081434-41 - resolved - error-messages-carry-context - packages/plugins/plugin-meeting/src/stories/product-demo/real-call.ts:73
- 757d4081434-42 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/stories/product-demo/seed.ts:37
- 757d4081434-43 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-meeting/src/stories/product-demo/tasks/jobs.ts:141
- 757d4081434-44 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-meeting/src/stories/product-demo/tasks/NotesTasksSkill.ts:1
- 757d4081434-45 - ignored:intentional - use-context-scoped-cancellation - packages/plugins/plugin-meeting/src/stories/product-demo/use-demo.ts:52
- 757d4081434-46 - ignored:intentional - no-try-catch-in-effect-code - packages/plugins/plugin-meeting/src/stories/product-demo/use-demo.ts:157
- 757d4081434-47 - resolved - named-durations-and-budgets - packages/plugins/plugin-meeting/src/stories/product-demo/use-demo.ts:169
- 757d4081434-48 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-meeting/src/stories/product-demo/web-search/script.ts:11
- 757d4081434-49 - resolved - one-operation-per-navigation-intent - packages/plugins/plugin-meeting/src/stories/ProductDemo.stories.tsx:99
- 757d4081434-50 - ignored:false-positive - use-context-scoped-cancellation - packages/plugins/plugin-meeting/src/transcript/agent-status-tracker.ts:45
- 757d4081434-51 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-meeting/src/transcript/AgentActivity.ts:13
- 757d4081434-52 - resolved - store-events-not-projections - packages/plugins/plugin-meeting/src/transcript/AgentStatus.ts:40
- 757d4081434-53 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-meeting/src/transcript/index.ts:1
- 757d4081434-54 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/client/src/calls/calls-service-client.ts:93
- 757d4081434-55 - ignored:out-of-scope - namespace-export-with-internal-hiding - packages/ui/react-ui-audio/src/index.ts:1

## Issues

# WARN 757d4081434-1 effect-fn-not-hand-wrapped-gen `packages/core/compute/ai/src/testing/ScriptedLanguageModel.ts:404`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 404-415 (`}),`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-2 no-try-catch-in-effect-code `packages/core/compute/ai/src/testing/ScriptedScene.ts:438`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 438-449 (`return failure(`Conversation "${name}": ${error instanceof Error ? error.mess...`, location confidence 0.68). Judged with added `test` context after a first pass of 0.64. This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-3 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/Call.ts:10`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.88. The likeliest place is lines 10-13 (`export const { Root, Viewport, Audio, Grid, Toolbar } = Call;`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-4 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/CallGuest.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.87. The likeliest place is lines 1-8 (`export { CallGuest, type CallGuestOptions, type CallGuestTracks, guestPartici...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-5 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/CallManager.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-12 (`export { CallManager, type GlobalState } from './calls/call-manager.ts';`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-6 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-guest.ts:107`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 107-118 (`async #enter({ authToken, participantId, name, audioTrack, videoTrack }: Omit...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-7 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-manager.ts:452`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 452-463 (`this.#updateOwn({ joined: false });`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-8 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-simulation.ts:147`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 147-158 (`throw err;`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-9 no-invented-theme-tokens `packages/plugins/plugin-calls/src/components/ResponsiveGrid/ResponsiveGridItem.tsx:92`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.85. The likeliest place is lines 92-103 (`className={mx(`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-10 namespace-export-with-internal-hiding `packages/plugins/plugin-calls/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.80. The likeliest place is lines 1-13 (`export * as CallsPlugin from '#meta';`, location confidence 1.00). Judged with added `imports, public-api, siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-11 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/types/CallsService.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-22 (`import * as Schema from 'effect/Schema';`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-12 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-meeting/dx.config.ts:94`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.80. The likeliest place is lines 94-105 (`},`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-13 atom-lifetime-bound-to-owner `packages/plugins/plugin-meeting/src/capabilities/call-extension.ts:70`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 70-81 (`if (!registry.get(callManager.joinedAtom)) {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-14 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 64-75 (`const makeLayer = (calls: CallsService.Client) =>`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-15 reuse-shared-test-layer `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.82. The likeliest place is lines 64-75 (`const makeLayer = (calls: CallsService.Client) =>`, location confidence 0.50). Judged with added `siblings, similar` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:109`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 109-121 (`const untilEnded = (handle: Process.Process) =>`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-17 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:203`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.98. The likeliest place is lines 203-214 (`for (let turn = 0; turn < 200 && calls.record.meetingIds.length < 3; turn++) {`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-18 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:267`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 267-278 (`const awaitHandOffs = Effect.gen(function* () {`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-19 consistent-file-naming-within-folder `packages/plugins/plugin-meeting/src/stories/DemoTasks.stories.tsx:92`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 92-109 (`const meta = {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-20 declare-optional-services-with-noop-layers `packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:292`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.90. The likeliest place is lines 292-303 (`const optionalService = <Tag extends Context.Key<any, any>>(tag: Tag) =>`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-21 flat-layer-composition `packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:424`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 424-435 (`{ entities },`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-22 structured-logging-not-console `packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:508`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.96. The likeliest place is lines 508-514 (`console.log('annotated', count, 'of', messages.length, 'new messages');`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-23 no-try-catch-in-effect-code `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/avatar-call.ts:108`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 108-119 (`line: {`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-24 error-messages-carry-context `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/avatar-call.ts:168`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 168-179 (`await callManager`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-25 use-context-scoped-cancellation `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/avatar-call.ts:204`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.90. The likeliest place is lines 204-215 (`const done = () => {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-26 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/AvatarProcess.ts:112`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 112-123 (`export const make = (stage: Stage) =>`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-27 per-test-mutable-fixtures `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/forwarding.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.83. The likeliest place is lines 1-13 (`import { describe, test } from 'vitest';`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-28 no-try-catch-in-effect-code `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/heygen.ts:141`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 141-152 (`} catch {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-29 error-messages-carry-context `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/heygen.ts:177`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.82. The likeliest place is lines 177-188 (`const timer = setTimeout(() => reject(new Error('The avatar did not appear in...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-30 use-context-scoped-cancellation `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/stage.ts:76`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.83. The likeliest place is lines 76-87 (`if (context && player.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && pla...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-31 no-try-catch-in-effect-code `packages/plugins/plugin-meeting/src/stories/product-demo/avatar/stage.ts:222`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 222-233 (`log.warn('avatar session not opened', { number, error });`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-32 use-context-scoped-cancellation `packages/plugins/plugin-meeting/src/stories/product-demo/cast.ts:82`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.84. The likeliest place is lines 82-93 (`};`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-33 extract-non-rendering-logic-from-component `packages/plugins/plugin-meeting/src/stories/product-demo/DemoPanels.tsx:212`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.87. The likeliest place is lines 212-223 (`const MeetingArticle = ({ object, attendableId }: ModuleContainer.ResolvedCel...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-34 no-styling-wrapper-divs `packages/plugins/plugin-meeting/src/stories/product-demo/DemoPanels.tsx:314`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 314-327 (`const DemoSkeleton = ({ state, boundaries }: Pick<DemoContextValue, 'state' |...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-35 business-logic-out-of-ui `packages/plugins/plugin-meeting/src/stories/product-demo/facts/FactsPanel.tsx:26`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.87. The likeliest place is lines 26-37 (`const useFacts = (spaceId: SpaceId): readonly Fact.Fact[] => {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-36 reactive-state-via-atom-bridge `packages/plugins/plugin-meeting/src/stories/product-demo/facts/FactsPanel.tsx:26`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.96. The likeliest place is lines 26-37 (`const useFacts = (spaceId: SpaceId): readonly Fact.Fact[] => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-37 flat-layer-composition `packages/plugins/plugin-meeting/src/stories/product-demo/FakeSpeakerProcess.test.ts:29`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 29-44 (`const layer = ProcessOperationInvoker.layer.pipe(`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-38 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/stories/product-demo/FakeSpeakerProcess.test.ts:141`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 141-152 (`const spawn = (stage: FakeSpeakerProcess.Stage) =>`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-39 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/stories/product-demo/FakeSpeakerProcess.ts:83`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 83-94 (`export const make = (stage: Stage) =>`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-40 operations-resolve-database-from-service `packages/plugins/plugin-meeting/src/stories/product-demo/kai.ts:40`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.84. The likeliest place is lines 40-45 (`export type JobContext = { readonly db: Database.Database; readonly world: Wo...`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-41 error-messages-carry-context `packages/plugins/plugin-meeting/src/stories/product-demo/real-call.ts:73`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.89. The likeliest place is lines 73-84 (`const meetingId = await EffectEx.runAndForwardErrors(`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-42 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/stories/product-demo/seed.ts:37`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 37-48 (`export const addAnnotateNouns = (feed: Feed.Feed) =>`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-43 operations-resolve-database-from-service `packages/plugins/plugin-meeting/src/stories/product-demo/tasks/jobs.ts:141`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 141-148 (`const madeTask =`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-44 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-meeting/src/stories/product-demo/tasks/NotesTasksSkill.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-17 (`import * as Operation from '@dxos/compute/Operation';`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-45 use-context-scoped-cancellation `packages/plugins/plugin-meeting/src/stories/product-demo/use-demo.ts:52`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 52-59 (`export type UseDemoOptions = DemoArgs & {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-46 no-try-catch-in-effect-code `packages/plugins/plugin-meeting/src/stories/product-demo/use-demo.ts:157`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 157-168 (`if (closed.current.has(call)) {`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-47 named-durations-and-budgets `packages/plugins/plugin-meeting/src/stories/product-demo/use-demo.ts:169`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.82. The likeliest place is lines 169-180 (`}, [admitted, call, client, demo, identity, invokePromise, registry]);`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-48 namespace-brand-key-prefixing `packages/plugins/plugin-meeting/src/stories/product-demo/web-search/script.ts:11`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.88. The likeliest place is lines 11-19 (`export type SearchResult = {`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-49 one-operation-per-navigation-intent `packages/plugins/plugin-meeting/src/stories/ProductDemo.stories.tsx:99`

System One judges this a likely violation of `one-operation-per-navigation-intent` (One operation call carries a navigation intent; don't chain operations that race), p=0.87. The likeliest place is lines 99-110 (`const ProductDemo = ({ kind }: StoryArgs) => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-50 use-context-scoped-cancellation `packages/plugins/plugin-meeting/src/transcript/agent-status-tracker.ts:45`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.85. The likeliest place is lines 45-56 (`reset(): void {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-51 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-meeting/src/transcript/AgentActivity.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 13-27 (`import * as Addressing from '../process/Addressing.ts';`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-52 store-events-not-projections `packages/plugins/plugin-meeting/src/transcript/AgentStatus.ts:40`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.96. The likeliest place is lines 40-51 (`export const handOff = (state: State, prompt: Trajectory.Event, now: number):...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-53 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-meeting/src/transcript/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-10 (`export * from './agent-status-tracker.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-54 no-try-catch-in-effect-code `packages/sdk/client/src/calls/calls-service-client.ts:93`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 93-104 (`async countMeetingParticipants(ctx: Context, meetingId: string): Promise<numb...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 757d4081434-55 namespace-export-with-internal-hiding `packages/ui/react-ui-audio/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.97. The likeliest place is lines 1-8 (`export * from './components/index.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7f6439e658ada1ca8ddd6c257a5431dd7ecd5e22`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 55 violations written to fragments, 649 uncertain, 3393 clean, 0 unanswered
- left for an agentic reviewer: 128 batch(es)

```text
requests: 1644 (360 verdicts re-asked with context the model requested)
estimated input tokens: 11251605
billed input tokens: 10382099 (cost $0.4360)
measured chars per token: 3.25
```

### Resolution notes

Why each dismissed row was dismissed, by reason.

- **pre-existing** (1, 2, 5, 7, 8, 9, 10, 12, 14-18, 54): the flagged lines are not in `git diff origin/main...HEAD`;
  the PR touched other lines of those files.
- **false-positive**
  - 3, 11, 44, 51, 53: the namespace modules agree on directive, filename, re-export and import sites, and no member
    carries the namespace's name.
  - 21: the two `provideService` calls supply values resolved per run (`memory.value`, `ai.value`), not layers.
  - 35: `useFacts` reads a store; it holds no sync or integration logic.
  - 37: the test layer is one module-level value; `provideMerge` builds it and nothing is provided twice.
  - 40, 43: `JobContext.db` is the scripted model's context in a story, not an operation's input.
  - 48: `type: 'web_search_result'` is the provider's wire tag, not a brand or annotation key.
  - 50: the tracker clears its timer on every update and on `reset()`, which the module's finalizer calls.
- **intentional**
  - 6: clean-up and rethrow in a Promise-based class over the RealtimeKit SDK, as `CallManager.join` beside it;
    nothing is swallowed.
  - 20: the script's operation has no layer of its own to declare the service on, and listing memory or the model in
    `services` fails the run where the space has neither (the comment at the read says so).
  - 22: a script's output channel is `console`; plugin-script's module map (`runtime/modules.ts`) offers no
    `@dxos/log`.
  - 23, 25, 30, 31, 32, 45, 46: Promise-based story harness with no `Context` or Effect runtime of its own; each timer
    is cleared by the call's own `close`, and each catch logs or reports the failure instead of hiding it.
  - 26, 39: the story processes keep the handler shape of the product process they stand beside
    (`MeetingParticipantProcess.ts`, `withDurableHandler((ctx) => Effect.gen(...))`).
  - 34: the skeleton repeats `ModuleContainer`'s own grid markup class for class, so no cell moves when the real grid
    replaces it.
- **out-of-scope**
  - 36: `useFacts` copies plugin-brain's `FactsCompanion/use-facts.ts`; the atom bridge belongs there, for both.
  - 55: the barrel was wildcard-only before this PR, which added one line in the same shape; an explicit surface is a
    change to the whole barrel.

Notes on rows marked resolved:

- 4: the facade's types are now `CallGuest.Options` and `CallGuest.Tracks`; the class stays `CallGuest.CallGuest`, as
  `CallManager.CallManager` beside it.
- 49: `SwitchWorkspace` then `Open` became one `Open({ subject, workspace })`; `UpdateCompanion` stays, since it is
  a different intent.
- Not an issue of this run, found while checking: `@dxos/react-ui-audio` declared a `./sound` export that
  `vite.config.ts` had no build entry for; the entry was added.
