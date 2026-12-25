---
branch: worktree-direct-transcription
commit: 2ebb8b873152b03e6ea525de3c2213a47ed4d5b1
base: 0665bc91ff00eab85388084411ef9dba60fe7d2d
mode: fast
createdAt: 2026-12-24T16:32:45.230Z
isFinalized: true
groups: 673
rules: [assistant-stories-offer-prompt-suggestions, attribute-every-decision, code-not-in-strings, consistent-file-naming-within-folder, declare-optional-services-with-noop-layers, dont-leak-internal-api-through-public-surface, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, log-fire-and-forget-rejections, minimal-precise-tests, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-mixed-promise-effect-lifecycle, no-precision-loss-on-generic-refactor, no-retries-or-skips-for-flaky-tests, no-sleep-in-test, no-startup-permission-prompts, no-styling-wrapper-divs, no-try-catch-in-effect-code, operations-resolve-database-from-service, retries-via-schedule-with-evidence, reuse-shared-test-layer, schema-points-by-ref-not-id, test-real-scenario-not-narrower-proxy, toolbars-are-menu-actions, use-context-scoped-cancellation]
reviewId: 2ebb8b87315
---

_5 error(s), 71 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 2ebb8b87315-1 - ignored:pre-existing - use-context-scoped-cancellation - packages/common/av/src/SpeakingMonitor.ts:122
- 2ebb8b87315-2 - ignored:intentional - namespace-export-with-internal-hiding - packages/core/compute/ai/src/index.ts:25
- 2ebb8b87315-3 - ignored:false-positive - flat-layer-composition - packages/core/compute/ai/src/protocol/TranscriptionProtocolClient.test.ts:153
- 2ebb8b87315-4 - ignored:false-positive - flat-layer-composition - packages/core/compute/ai/src/protocol/TranscriptionProtocolClient.ts:173
- 2ebb8b87315-5 - ignored:false-positive - declare-optional-services-with-noop-layers - packages/core/compute/compute-runtime/src/edge-services/transcription.ts:18
- 2ebb8b87315-6 - ignored:false-positive - attribute-every-decision - packages/core/compute/pipeline-transcription/docs/TRANSCRIPTION.mdl:503
- 2ebb8b87315-7 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/pipeline-transcription/src/asr/pipeline.test.ts:12
- 2ebb8b87315-8 - ignored:false-positive - log-fire-and-forget-rejections - packages/core/compute/pipeline-transcription/src/asr/pipeline.ts:91
- 2ebb8b87315-9 - ignored:intentional - namespace-export-with-internal-hiding - packages/core/compute/pipeline-transcription/src/index.ts:1
- 2ebb8b87315-10 - ignored:pre-existing - flat-layer-composition - packages/core/compute/pipeline-transcription/src/meeting/EntityStage.ts:149
- 2ebb8b87315-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/pipeline-transcription/src/meeting/summary-edit.test.ts:76
- 2ebb8b87315-12 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/pipeline-transcription/src/meeting/summary-rewrite.test.ts:376
- 2ebb8b87315-13 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/pipeline-transcription/src/meeting/TranscriptFeed.ts:1
- 2ebb8b87315-14 - ignored:pre-existing - operations-resolve-database-from-service - packages/core/compute/pipeline-transcription/src/runtime/dispatch.ts:30
- 2ebb8b87315-15 - ignored:pre-existing - no-casts - packages/core/compute/pipeline-transcription/src/runtime/PipelineRuntime.test.ts:52
- 2ebb8b87315-16 - ignored:pre-existing - no-casts - packages/core/compute/pipeline-transcription/src/stages/correction-llm.test.ts:27
- 2ebb8b87315-17 - ignored:false-positive - namespace-brand-key-prefixing - packages/core/compute/pipeline-transcription/src/stages/correction-llm.ts:39
- 2ebb8b87315-18 - ignored:false-positive - namespace-brand-key-prefixing - packages/core/compute/pipeline-transcription/src/stages/correction.ts:59
- 2ebb8b87315-19 - ignored:false-positive - namespace-brand-key-prefixing - packages/core/compute/pipeline-transcription/src/testing/scripted-transcriber.ts:74
- 2ebb8b87315-20 - ignored:pre-existing - no-retries-or-skips-for-flaky-tests - packages/core/mesh/edge-client/src/edge-http-client.test.ts:17
- 2ebb8b87315-21 - ignored:pre-existing - no-casts - packages/core/mesh/edge-client/src/edge-http-client.test.ts:603
- 2ebb8b87315-22 - ignored:pre-existing - dont-leak-internal-api-through-public-surface - packages/core/mesh/edge-client/src/edge-http-client.ts:288
- 2ebb8b87315-23 - ignored:pre-existing - no-casts - packages/core/mesh/edge-client/src/edge-http-client.ts:721
- 2ebb8b87315-24 - ignored:false-positive - flat-layer-composition - packages/core/mesh/edge-client/src/edge-http-client.ts:1129
- 2ebb8b87315-25 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-assistant/src/capabilities/ai-service.ts:57
- 2ebb8b87315-26 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:23
- 2ebb8b87315-27 - ignored:intentional - namespace-export-with-internal-hiding - packages/plugins/plugin-client/src/index.ts:1
- 2ebb8b87315-28 - ignored:intentional - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-client/src/index.ts:1
- 2ebb8b87315-29 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-deck/src/containers/Sidebar/ComplementarySidebar.tsx:106
- 2ebb8b87315-30 - ignored:pre-existing - toolbars-are-menu-actions - packages/plugins/plugin-deck/src/containers/Sidebar/ComplementarySidebar.tsx:238
- 2ebb8b87315-31 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-meeting-recorder/src/operations/start.ts:24
- 2ebb8b87315-32 - ignored:pre-existing - no-startup-permission-prompts - packages/plugins/plugin-meeting-recorder/src/recorder/session.ts:58
- 2ebb8b87315-33 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-meeting-recorder/src/recorder/session.ts:118
- 2ebb8b87315-34 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/extraction/annotate-nouns.script.ts:39
- 2ebb8b87315-35 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/extraction/meeting-notes.script.ts:40
- 2ebb8b87315-36 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:125
- 2ebb8b87315-37 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:246
- 2ebb8b87315-38 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64
- 2ebb8b87315-39 - ignored:pre-existing - reuse-shared-test-layer - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64
- 2ebb8b87315-40 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:102
- 2ebb8b87315-41 - ignored:pre-existing - minimal-precise-tests - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:181
- 2ebb8b87315-42 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:181
- 2ebb8b87315-43 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-meeting/src/transcript/agent-status-tracker.ts:82
- 2ebb8b87315-44 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/transcript/agent-watcher.test.ts:486
- 2ebb8b87315-45 - resolved - no-sleep-in-test - packages/plugins/plugin-meeting/src/transcript/transcript-sink.test.ts:28
- 2ebb8b87315-46 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-transcription/src/capabilities/transcription-driver.tsx:124
- 2ebb8b87315-47 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-transcription/src/components/Mic/Mic.tsx:71
- 2ebb8b87315-48 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-transcription/src/stories/Transcription.stories.tsx:43
- 2ebb8b87315-49 - ignored:pre-existing - consistent-file-naming-within-folder - packages/plugins/plugin-transcription/src/stories/Transcription.stories.tsx:70
- 2ebb8b87315-50 - ignored:intentional - extract-non-rendering-logic-from-component - packages/plugins/plugin-transcription/src/stories/TranscriptionInCall.stories.tsx:219
- 2ebb8b87315-51 - ignored:pre-existing - no-casts - packages/plugins/plugin-transcription/src/testing/decorators.ts:23
- 2ebb8b87315-52 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-transcription/src/testing/decorators.ts:23
- 2ebb8b87315-53 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-transcription/src/transcription-manager.ts:98
- 2ebb8b87315-54 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-transcription/src/types/TranscriptOperation.ts:1
- 2ebb8b87315-55 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-transcription/src/types/TranscriptOperation.ts:14
- 2ebb8b87315-56 - ignored:pre-existing - no-try-catch-in-effect-code - packages/sdk/client/src/calls/calls-service-client.ts:186
- 2ebb8b87315-57 - ignored:pre-existing - schema-points-by-ref-not-id - packages/sdk/types/src/types/ContentBlock.ts:449
- 2ebb8b87315-58 - ignored:pre-existing - assistant-stories-offer-prompt-suggestions - packages/stories/stories-assistant/src/stories/chat/Connectors.stories.tsx:42
- 2ebb8b87315-59 - ignored:pre-existing - log-fire-and-forget-rejections - packages/stories/stories-brain/src/stories/Pipeline.stories.tsx:290
- 2ebb8b87315-60 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-meeting/src/stories/EntityExtraction.stories.tsx:242
- 2ebb8b87315-61 - ignored:pre-existing - no-try-catch-in-effect-code - packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:115
- 2ebb8b87315-62 - ignored:pre-existing - use-context-scoped-cancellation - packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:115
- 2ebb8b87315-63 - ignored:pre-existing - no-try-catch-in-effect-code - packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:182
- 2ebb8b87315-64 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:242
- 2ebb8b87315-65 - ignored:false-positive - extract-non-rendering-logic-from-component - packages/ui/react-ui-audio/src/components/AudioTimeline/AudioTimeline.tsx:86
- 2ebb8b87315-66 - ignored:false-positive - no-try-catch-in-effect-code - packages/ui/react-ui-transcription/src/capture/audio-queue.ts:24
- 2ebb8b87315-67 - ignored:false-positive - retries-via-schedule-with-evidence - packages/ui/react-ui-transcription/src/capture/direct-transcriber.test.ts:81
- 2ebb8b87315-68 - ignored:false-positive - no-try-catch-in-effect-code - packages/ui/react-ui-transcription/src/capture/direct-transcriber.ts:167
- 2ebb8b87315-69 - ignored:intentional - retries-via-schedule-with-evidence - packages/ui/react-ui-transcription/src/capture/direct-transcriber.ts:251
- 2ebb8b87315-70 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/ui/react-ui-transcription/src/capture/direct-transcriber.ts:251
- 2ebb8b87315-71 - ignored:intentional - code-not-in-strings - packages/ui/react-ui-transcription/src/capture/pcm-capture.ts:8
- 2ebb8b87315-72 - ignored:false-positive - no-try-catch-in-effect-code - packages/ui/react-ui-transcription/src/capture/realtime-kit-transcriber.ts:98
- 2ebb8b87315-73 - ignored:pre-existing - use-context-scoped-cancellation - packages/ui/react-ui-transcription/src/components/Transcription/transcription-extension.ts:91
- 2ebb8b87315-74 - ignored:intentional - no-precision-loss-on-generic-refactor - packages/ui/react-ui-transcription/src/components/Transcription/Transcription.tsx:39
- 2ebb8b87315-75 - ignored:false-positive - no-try-catch-in-effect-code - packages/ui/react-ui-transcription/src/hooks/useLiveTranscription.ts:91
- 2ebb8b87315-76 - ignored:pre-existing - no-try-catch-in-effect-code - packages/ui/react-ui-transcription/src/hooks/useRecordingPipeline.ts:137

## Issues

# WARN 2ebb8b87315-1 use-context-scoped-cancellation `packages/common/av/src/SpeakingMonitor.ts:122`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.85. The likeliest place is lines 122-133 (`}, NOT_SPEAKING_AFTER);`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-2 namespace-export-with-internal-hiding `packages/core/compute/ai/src/index.ts:25`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.91. The likeliest place is lines 25-32 (`EdgeResolver,`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-3 flat-layer-composition `packages/core/compute/ai/src/protocol/TranscriptionProtocolClient.test.ts:153`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 153-164 (`const liveLayer = (servers: Server[], respond: (server: Server, message: unkn...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-4 flat-layer-composition `packages/core/compute/ai/src/protocol/TranscriptionProtocolClient.ts:173`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 173-184 (`export const layer = (`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-5 declare-optional-services-with-noop-layers `packages/core/compute/compute-runtime/src/edge-services/transcription.ts:18`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.95. The likeliest place is lines 18-30 (`export const transcription = Service.provide(TranscriptionService.Transcripti...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-6 attribute-every-decision `packages/core/compute/pipeline-transcription/docs/TRANSCRIPTION.mdl:503`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.80. The likeliest place is lines 503-526 (`decision D-2: The WebSocket goes through a new ai-service route, `/ai/v1/tran...`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-7 test-real-scenario-not-narrower-proxy `packages/core/compute/pipeline-transcription/src/asr/pipeline.test.ts:12`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 12-23 (`describe('runAsrPipeline', () => {`, location confidence 0.92). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-8 log-fire-and-forget-rejections `packages/core/compute/pipeline-transcription/src/asr/pipeline.ts:91`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.94. The likeliest place is lines 91-102 (`stop: () => transcriber.stop(),`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-9 namespace-export-with-internal-hiding `packages/core/compute/pipeline-transcription/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.98. The likeliest place is lines 1-11 (`export * from './asr/index.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-10 flat-layer-composition `packages/core/compute/pipeline-transcription/src/meeting/EntityStage.ts:149`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 149-160 (`).pipe(`, location confidence 0.33). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/pipeline-transcription/src/meeting/summary-edit.test.ts:76`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 76-87 (`user: request.text,`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-12 error-messages-carry-context `packages/core/compute/pipeline-transcription/src/meeting/summary-rewrite.test.ts:376`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 376-390 (`: [],`, location confidence 0.38). Judged with added `diff, test` context after a first pass of 0.57. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-13 import-as-namespace-is-all-or-nothing `packages/core/compute/pipeline-transcription/src/meeting/TranscriptFeed.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-12 (`import * as Cause from 'effect/Cause';`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-14 operations-resolve-database-from-service `packages/core/compute/pipeline-transcription/src/runtime/dispatch.ts:30`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.87. The likeliest place is lines 30-34 (`export const makeEchoCommit =`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2ebb8b87315-15 no-casts `packages/core/compute/pipeline-transcription/src/runtime/PipelineRuntime.test.ts:52`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.82. The likeliest place is lines 52-63 (`const slow: Stage<{ window: any[] }> = {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2ebb8b87315-16 no-casts `packages/core/compute/pipeline-transcription/src/stages/correction-llm.test.ts:27`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 27-39 (`const mockAiService = (object: unknown): Layer.Layer<AiService.AiService> =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-17 namespace-brand-key-prefixing `packages/core/compute/pipeline-transcription/src/stages/correction-llm.ts:39`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.83. The likeliest place is lines 39-44 (`return line && line.text !== corrected ? [{ _tag: 'correction', utterance: li...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-18 namespace-brand-key-prefixing `packages/core/compute/pipeline-transcription/src/stages/correction.ts:59`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.85. The likeliest place is lines 59-66 (`Effect.sync(() =>`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-19 namespace-brand-key-prefixing `packages/core/compute/pipeline-transcription/src/testing/scripted-transcriber.ts:74`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.80. The likeliest place is lines 74-85 (`if (!this.#running) {`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-20 no-retries-or-skips-for-flaky-tests `packages/core/mesh/edge-client/src/edge-http-client.test.ts:17`

System One judges this a likely violation of `no-retries-or-skips-for-flaky-tests` (Fix a flaky test's cause; don't add retries, CI skips, or lean on quarantine), p=0.89. The likeliest place is lines 17-42 (`const DEV_SERVER = 'https://dev.dxos.network';`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2ebb8b87315-21 no-casts `packages/core/mesh/edge-client/src/edge-http-client.test.ts:603`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 603-629 (`const fetchMock = vi.fn(async (input: any, init?: RequestInit) => {`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-22 dont-leak-internal-api-through-public-surface `packages/core/mesh/edge-client/src/edge-http-client.ts:288`

System One judges this a likely violation of `dont-leak-internal-api-through-public-surface` (Keep implementation details out of a package's public entry point), p=0.80. The likeliest place is lines 288-312 (`export type EdgeAiService =`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2ebb8b87315-23 no-casts `packages/core/mesh/edge-client/src/edge-http-client.ts:721`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 721-744 (`public async uploadFunction(`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-24 flat-layer-composition `packages/core/mesh/edge-client/src/edge-http-client.ts:1129`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 1129-1152 (`};`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-25 flat-layer-composition `packages/plugins/plugin-assistant/src/capabilities/ai-service.ts:57`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 57-68 (`aiServiceLayer = Layer.effect(AiService.AiService, Effect.map(AiService.AiSer...`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-26 flat-layer-composition `packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:23`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 23-34 (`const edgeModelResolver = Capability.makeModule(`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-27 namespace-export-with-internal-hiding `packages/plugins/plugin-client/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.81. The likeliest place is lines 1-9 (`export * as ClientPlugin from '#meta';`, location confidence 1.00). Judged with added `imports, public-api, siblings` context after a first pass of 0.72. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-28 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-client/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.86. The likeliest place is lines 1-9 (`export * as ClientPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-29 no-styling-wrapper-divs `packages/plugins/plugin-deck/src/containers/Sidebar/ComplementarySidebar.tsx:106`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.87. The likeliest place is lines 106-117 (`'grid grid-cols-1 grid-rows-[1fr_min-content] dx-r0-surface dx-contain-layout...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-30 toolbars-are-menu-actions `packages/plugins/plugin-deck/src/containers/Sidebar/ComplementarySidebar.tsx:238`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.85. The likeliest place is lines 238-249 (`<Toolbar.Root size='lg' style={iconSize(5)} classNames='h-(--dx-rail-content)...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-31 operations-resolve-database-from-service `packages/plugins/plugin-meeting-recorder/src/operations/start.ts:24`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.96. The likeliest place is lines 24-35 (`const handler: Operation.WithHandler<typeof MeetingRecorderOperation.Start> =...`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-32 no-startup-permission-prompts `packages/plugins/plugin-meeting-recorder/src/recorder/session.ts:58`

System One judges this a likely violation of `no-startup-permission-prompts` (A plugin that asks for a browser permission at startup is never enabled by default), p=0.82. The likeliest place is lines 58-69 (`}`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-33 no-try-catch-in-effect-code `packages/plugins/plugin-meeting-recorder/src/recorder/session.ts:118`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 118-129 (`log.warn('system audio unavailable; recording the microphone only', { err });`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-34 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/extraction/annotate-nouns.script.ts:39`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 39-50 (`const workspace = yield* Workspace.load();`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-35 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/extraction/meeting-notes.script.ts:40`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 40-51 (`export default MeetingNotes.pipe(`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-36 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:125`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 125-136 (`const makeLayer = (calls: CallsService.Client, agent?: Agent.ServiceApi) =>`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-37 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.agent.test.ts:246`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.80. The likeliest place is lines 246-257 (`const handle = yield* spawn(meeting, { listenWindowMs: 400 });`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-38 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 64-75 (`const makeLayer = (calls: CallsService.Client) =>`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-39 reuse-shared-test-layer `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:64`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.81. The likeliest place is lines 64-75 (`const makeLayer = (calls: CallsService.Client) =>`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-40 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:102`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 102-110 (`const spawn = (meeting: Meeting.Meeting, options?: MeetingParticipantProcess....`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-41 minimal-precise-tests `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:181`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.80. The likeliest place is lines 181-192 (`for (let turn = 0; turn < 200 && (yield* feedEntries(feed)).length === 0; tur...`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-42 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:181`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.98. The likeliest place is lines 181-192 (`for (let turn = 0; turn < 200 && (yield* feedEntries(feed)).length === 0; tur...`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-43 use-context-scoped-cancellation `packages/plugins/plugin-meeting/src/transcript/agent-status-tracker.ts:82`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.80. The likeliest place is lines 82-96 (`} else {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-44 no-sleep-in-test `packages/plugins/plugin-meeting/src/transcript/agent-watcher.test.ts:486`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.90. The likeliest place is lines 486-497 (`watcher.setMeetings([]);`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-45 no-sleep-in-test `packages/plugins/plugin-meeting/src/transcript/transcript-sink.test.ts:28`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.88. The likeliest place is lines 28-39 (`delay /= 2;`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-46 extract-non-rendering-logic-from-component `packages/plugins/plugin-transcription/src/capabilities/transcription-driver.tsx:124`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.92. The likeliest place is lines 124-135 (`const streamer = new PendingTextStreamer(editorPendingTextSink(entry.view), {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-47 extract-non-rendering-logic-from-component `packages/plugins/plugin-transcription/src/components/Mic/Mic.tsx:71`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.89. The likeliest place is lines 71-82 (`if (!cancelled) {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-48 extract-non-rendering-logic-from-component `packages/plugins/plugin-transcription/src/stories/Transcription.stories.tsx:43`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 43-54 (`const index = next.current;`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-49 consistent-file-naming-within-folder `packages/plugins/plugin-transcription/src/stories/Transcription.stories.tsx:70`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 70-78 (`const meta = {`, location confidence 0.34). Judged with added `package, siblings` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-50 extract-non-rendering-logic-from-component `packages/plugins/plugin-transcription/src/stories/TranscriptionInCall.stories.tsx:219`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 219-230 (`const FileStory = () => {`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2ebb8b87315-51 no-casts `packages/plugins/plugin-transcription/src/testing/decorators.ts:23`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.98. The likeliest place is lines 23-34 (`export const enableQueryIndexes = (services: { QueryService?: any }) =>`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-52 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-transcription/src/testing/decorators.ts:23`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 23-34 (`export const enableQueryIndexes = (services: { QueryService?: any }) =>`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-53 no-try-catch-in-effect-code `packages/plugins/plugin-transcription/src/transcription-manager.ts:98`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 98-109 (`} catch (err) {`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-54 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-transcription/src/types/TranscriptOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-13 (`import * as Schema from 'effect/Schema';`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-55 operations-resolve-database-from-service `packages/plugins/plugin-transcription/src/types/TranscriptOperation.ts:14`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.98. The likeliest place is lines 14-28 (`export const Create = Operation.make({`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-56 no-try-catch-in-effect-code `packages/sdk/client/src/calls/calls-service-client.ts:186`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 186-197 (`Schema.NullOr(ActiveSession),`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-57 schema-points-by-ref-not-id `packages/sdk/types/src/types/ContentBlock.ts:449`

System One judges this a likely violation of `schema-points-by-ref-not-id` (A schema field that points at another object is a Ref, not its id), p=0.86. The likeliest place is lines 449-464 (`const Anchor = Schema.TaggedStruct('anchor', {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-58 assistant-stories-offer-prompt-suggestions `packages/stories/stories-assistant/src/stories/chat/Connectors.stories.tsx:42`

System One judges this a likely violation of `assistant-stories-offer-prompt-suggestions` (A story with a live assistant chat offers the prompts it is meant to be driven with), p=0.83. The likeliest place is lines 42-53 (`export const Default: Story = {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-59 log-fire-and-forget-rejections `packages/stories/stories-brain/src/stories/Pipeline.stories.tsx:290`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.95. The likeliest place is lines 290-301 (`const handleLoadDataset = useCallback(`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-60 consistent-file-naming-within-folder `packages/stories/stories-meeting/src/stories/EntityExtraction.stories.tsx:242`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 242-245 (`export const Default: Story = {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-61 no-try-catch-in-effect-code `packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:115`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 115-126 (`});`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-62 use-context-scoped-cancellation `packages/stories/stories-meeting/src/stories/product-demo/avatar/avatar-call.ts:115`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.88. The likeliest place is lines 115-126 (`});`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-63 no-try-catch-in-effect-code `packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:182`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 182-193 (`setStatus('ready');`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-64 no-mixed-promise-effect-lifecycle `packages/stories/stories-meeting/src/stories/product-demo/use-demo.ts:242`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 242-253 (`await call.close();`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-65 extract-non-rendering-logic-from-component `packages/ui/react-ui-audio/src/components/AudioTimeline/AudioTimeline.tsx:86`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.93. The likeliest place is lines 86-97 (`const power = samples.reduce((sum, sample) => sum + sample * sample, 0) / sam...`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-66 no-try-catch-in-effect-code `packages/ui/react-ui-transcription/src/capture/audio-queue.ts:24`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 24-35 (`.createMediaStreamSource(new MediaStream([track]))`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-67 retries-via-schedule-with-evidence `packages/ui/react-ui-transcription/src/capture/direct-transcriber.test.ts:81`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.83. The likeliest place is lines 81-92 (`lost.wake();`, location confidence 0.08). Judged with added `test` context after a first pass of 0.16. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-68 no-try-catch-in-effect-code `packages/ui/react-ui-transcription/src/capture/direct-transcriber.ts:167`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 167-178 (`async flush(): Promise<void> {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-69 retries-via-schedule-with-evidence `packages/ui/react-ui-transcription/src/capture/direct-transcriber.ts:251`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.91. The likeliest place is lines 251-262 (`#connectUntilDone(take: Take): Effect.Effect<void> {`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-70 effect-fn-not-hand-wrapped-gen `packages/ui/react-ui-transcription/src/capture/direct-transcriber.ts:251`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 251-262 (`#connectUntilDone(take: Take): Effect.Effect<void> {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-71 code-not-in-strings `packages/ui/react-ui-transcription/src/capture/pcm-capture.ts:8`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.96. The likeliest place is lines 8-19 (`const CAPTURE_WORKLET = `registerProcessor('dxos-pcm-capture', class extends ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-72 no-try-catch-in-effect-code `packages/ui/react-ui-transcription/src/capture/realtime-kit-transcriber.ts:98`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 98-109 (`try {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-73 use-context-scoped-cancellation `packages/ui/react-ui-transcription/src/components/Transcription/transcription-extension.ts:91`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.83. The likeliest place is lines 91-102 (`setTimeout(() => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-74 no-precision-loss-on-generic-refactor `packages/ui/react-ui-transcription/src/components/Transcription/Transcription.tsx:39`

System One judges this a likely violation of `no-precision-loss-on-generic-refactor` (A refactor must not widen a typed API's precision), p=0.80. The likeliest place is lines 39-44 (`export type TranscriptionProps = {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-75 no-try-catch-in-effect-code `packages/ui/react-ui-transcription/src/hooks/useLiveTranscription.ts:91`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 91-102 (`} catch (err) {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2ebb8b87315-76 no-try-catch-in-effect-code `packages/ui/react-ui-transcription/src/hooks/useRecordingPipeline.ts:137`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 137-148 (`let cancelled = false;`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0665bc91ff00eab85388084411ef9dba60fe7d2d`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 76 violations written to fragments, 992 uncertain, 5693 clean, 0 unanswered
- left for an agentic reviewer: 172 batch(es)

```text
requests: 2692 (633 verdicts re-asked with context the model requested)
estimated input tokens: 17573685
billed input tokens: 16375119 (cost $0.6878)
measured chars per token: 3.22
```
