---
branch: claude/meeting-participant-process-f507cd
commit: 1c4be188e32f0970597eb0cf0b55df09ad69fb2c
base: f82fd9c2f919dafbbc23146906ada1ff4b884e94
mode: fast
createdAt: 2026-12-09T23:44:41.974Z
isFinalized: true
groups: 120
rules: [bounded-live-state, business-logic-out-of-ui, consistent-file-naming-within-folder, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, inject-dependencies-via-constructor, namespace-export-with-internal-hiding, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, retries-via-schedule-with-evidence, reuse-shared-test-layer, toolbars-are-menu-actions]
reviewId: 1c4be188e3
---

_1 error(s), 22 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 1c4be188e3-1 - ignored:false-positive - error-messages-carry-context - packages/plugins/plugin-calls/src/calls/edge-calls-service.test.ts:118
- 1c4be188e3-2 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:293
- 1c4be188e3-3 - ignored:intentional - retries-via-schedule-with-evidence - packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:341
- 1c4be188e3-4 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/EdgeCallsService.ts:1
- 1c4be188e3-5 - ignored:intentional - namespace-export-with-internal-hiding - packages/plugins/plugin-calls/src/index.ts:1
- 1c4be188e3-6 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/index.ts:1
- 1c4be188e3-7 - ignored:intentional - namespace-export-with-internal-hiding - packages/plugins/plugin-meeting/src/index.ts:1
- 1c4be188e3-8 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-meeting/src/index.ts:1
- 1c4be188e3-9 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/operations/set-transcription.ts:85
- 1c4be188e3-10 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-meeting/src/process/index.ts:1
- 1c4be188e3-11 - ignored:intentional - reuse-shared-test-layer - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:61
- 1c4be188e3-12 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:61
- 1c4be188e3-13 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:97
- 1c4be188e3-14 - ignored:intentional - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:200
- 1c4be188e3-15 - ignored:intentional - bounded-live-state - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193
- 1c4be188e3-16 - ignored:intentional - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193
- 1c4be188e3-17 - ignored:intentional - no-module-level-object-caches - packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:33
- 1c4be188e3-18 - ignored:intentional - inject-dependencies-via-constructor - packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:33
- 1c4be188e3-19 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:178
- 1c4be188e3-20 - ignored:pre-existing - toolbars-are-menu-actions - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:228
- 1c4be188e3-21 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:352
- 1c4be188e3-22 - ignored:intentional - extract-non-rendering-logic-from-component - packages/plugins/plugin-meeting/src/stories/ProcessTracePanel.tsx:25
- 1c4be188e3-23 - ignored:intentional - business-logic-out-of-ui - packages/plugins/plugin-meeting/src/stories/ProcessTracePanel.tsx:25

## Issues

# WARN 1c4be188e3-1 error-messages-carry-context `packages/plugins/plugin-calls/src/calls/edge-calls-service.test.ts:118`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 118-128 (`const until = (condition: () => boolean) =>`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-2 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:293`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 293-304 (`const nextSignal = (connection: number, timeout: Duration.Duration) =>`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-3 retries-via-schedule-with-evidence `packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:341`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.88. The likeliest place is lines 341-352 (`let backoff = RESUME_BACKOFF;`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-4 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/EdgeCallsService.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.89. The likeliest place is lines 1-12 (`export {`, location confidence 0.02). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-5 namespace-export-with-internal-hiding `packages/plugins/plugin-calls/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.87. The likeliest place is lines 1-11 (`export * as CallsPlugin from '#meta';`, location confidence 1.00). Judged with added `imports, public-api, siblings` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-6 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.88. The likeliest place is lines 1-11 (`export * as CallsPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-7 namespace-export-with-internal-hiding `packages/plugins/plugin-meeting/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.87. The likeliest place is lines 1-8 (`export * as MeetingPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-8 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-meeting/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.87. The likeliest place is lines 1-8 (`export * as MeetingPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-9 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/operations/set-transcription.ts:85`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 85-96 (`}`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-10 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-meeting/src/process/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 1-6 (`export * as MeetingParticipantProcess from './MeetingParticipantProcess.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-11 reuse-shared-test-layer `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:61`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.80. The likeliest place is lines 61-72 (`const makeLayer = (calls: CallsService.Client) =>`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-12 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:61`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 61-72 (`const makeLayer = (calls: CallsService.Client) =>`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-13 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:97`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 97-105 (`const spawn = (meeting: Meeting.Meeting, options?: MeetingParticipantProcess....`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-14 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:200`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.98. The likeliest place is lines 200-211 (`for (let turn = 0; turn < 200 && calls.record.meetingIds.length < 3; turn++) {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 1c4be188e3-15 bounded-live-state `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.84. The likeliest place is lines 193-204 (`const accept = (event: CallsService.TranscriptEvent) =>`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 193-204 (`const accept = (event: CallsService.TranscriptEvent) =>`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-17 no-module-level-object-caches `packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:33`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.82. The likeliest place is lines 33-38 (`const listeners = new Map<string, Listener>();`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-18 inject-dependencies-via-constructor `packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:33`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.93. The likeliest place is lines 33-38 (`const listeners = new Map<string, Listener>();`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-19 no-styling-wrapper-divs `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:178`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.88. The likeliest place is lines 178-189 (`<div className='grid h-dvh w-dvw grid-cols-2 divide-x divide-separator'>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-20 toolbars-are-menu-actions `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:228`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.80. The likeliest place is lines 228-244 (`};`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-21 consistent-file-naming-within-folder `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:352`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 352-358 (`export const Default: Story = {`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-22 extract-non-rendering-logic-from-component `packages/plugins/plugin-meeting/src/stories/ProcessTracePanel.tsx:25`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.92. The likeliest place is lines 25-36 (`export const ProcessTracePanel = ({ space }: { space: Space }) => {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 1c4be188e3-23 business-logic-out-of-ui `packages/plugins/plugin-meeting/src/stories/ProcessTracePanel.tsx:25`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.87. The likeliest place is lines 25-36 (`export const ProcessTracePanel = ({ space }: { space: Space }) => {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `f82fd9c2f919dafbbc23146906ada1ff4b884e94`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 23 violations written to fragments, 326 uncertain, 352 clean, 0 unanswered
- left for an agentic reviewer: 88 batch(es)

```text
requests: 405 (199 verdicts re-asked with context the model requested)
estimated input tokens: 3141798
billed input tokens: 2932695 (cost $0.1232)
measured chars per token: 3.21
```

## Triage notes

- 2, 9, 13, 16: local closures over one listener's or one handler's state, defined inside the `Effect.gen` that owns that state; the rule's target is standalone functions.
- 3: the reconnect loop refreshes the agent grant between attempts and counts refused tokens; a `Schedule` would hide that state.
- 5, 7: the barrels follow the packages' existing `export * as <Namespace>` pattern (e.g. `CallsPlugin`, `CallsService`).
- 11, 12, 13, 14: the process tests run the real process manager with real alarms (`it.live`), so they wait on wall-clock state; the shared compute-runtime test layer has no participant-process wiring.
- 15: `PendingCell` holds only lines whose append failed, drained in order on every append and alarm; the process cannot end while it is non-empty, and `SeenCell` is bounded at 500.
- 17, 18: `ParticipantControl`'s maps are the app's listener registry by call room, like `TranscriptionRequests` in `set-transcription.ts`; they hold no object caches.
- 19, 22, 23: story-only code (`Meeting.stories.tsx`, `ProcessTracePanel.tsx`).
- 20: the invite toolbar predates this PR.
