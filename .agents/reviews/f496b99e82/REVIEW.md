---
branch: claude/calls-review-fixes-62991a
commit: f496b99e82a5f485dd6659a40cf946a94de76dc4
base: 1f7cddc3a6ec3aaa8918d58030073c74952fbcfa
mode: fast
createdAt: 2026-12-10T16:19:49.008Z
isFinalized: true
groups: 91
rules: [atom-lifetime-bound-to-owner, bounded-live-state, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, inject-dependencies-via-constructor, no-module-level-object-caches, no-sleep-in-test, no-try-catch-in-effect-code, retries-via-schedule-with-evidence, reuse-shared-test-layer]
reviewId: f496b99e82
---

_2 error(s), 16 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- f496b99e82-1 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/call-manager.ts:80
- f496b99e82-2 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-manager.ts:356
- f496b99e82-3 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-calls/src/calls/call-manager.ts:548
- f496b99e82-4 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-calls/src/calls/edge-calls-service.test.ts:118
- f496b99e82-5 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:293
- f496b99e82-6 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:341
- f496b99e82-7 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/media-service.ts:64
- f496b99e82-8 - ignored:pre-existing - consistent-private-field-convention - packages/plugins/plugin-calls/src/calls/media-service.ts:76
- f496b99e82-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/media-service.ts:136
- f496b99e82-10 - ignored:false-positive - errors-extend-base-error - packages/plugins/plugin-calls/src/types/CallsService.ts:22
- f496b99e82-11 - ignored:pre-existing - reuse-shared-test-layer - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:48
- f496b99e82-12 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:63
- f496b99e82-13 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:99
- f496b99e82-14 - ignored:pre-existing - no-sleep-in-test - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:202
- f496b99e82-15 - ignored:pre-existing - bounded-live-state - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193
- f496b99e82-16 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193
- f496b99e82-17 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:34
- f496b99e82-18 - ignored:pre-existing - inject-dependencies-via-constructor - packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:34

## Issues

# WARN f496b99e82-1 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/call-manager.ts:80`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.86. The likeliest place is lines 80-91 (`private readonly _stateAtom = Atom.make<GlobalState>({`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-2 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-manager.ts:356`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 356-367 (`this._swarmSynchronizer.setJoined(true);`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-3 retries-via-schedule-with-evidence `packages/plugins/plugin-calls/src/calls/call-manager.ts:548`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.91. The likeliest place is lines 548-559 (`async #moveToAgreed(generation: number, roomId: string, agreed: string, curre...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-4 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-calls/src/calls/edge-calls-service.test.ts:118`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 118-128 (`const until = (condition: () => boolean) =>`, location confidence 0.82). Judged with added `test` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-5 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:293`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 293-304 (`const nextSignal = (connection: number, timeout: Duration.Duration) =>`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-6 retries-via-schedule-with-evidence `packages/plugins/plugin-calls/src/calls/edge-calls-service.ts:341`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.87. The likeliest place is lines 341-352 (`let backoff = RESUME_BACKOFF;`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-7 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/media-service.ts:64`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.96. The likeliest place is lines 64-75 (`export class MediaServiceImpl extends Resource implements MediaService.Service {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-8 consistent-private-field-convention `packages/plugins/plugin-calls/src/calls/media-service.ts:76`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.80. The likeliest place is lines 76-87 (`pulledVideoStreams: {},`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-9 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/media-service.ts:136`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 136-147 (`try {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# ERROR f496b99e82-10 errors-extend-base-error `packages/plugins/plugin-calls/src/types/CallsService.ts:22`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.83. The likeliest place is lines 22-31 (`export class NotSupportedError extends BaseError.extend(`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-11 reuse-shared-test-layer `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:48`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.81. The likeliest place is lines 48-62 (`const fakeCalls = (events: Events) => {`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-12 flat-layer-composition `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:63`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 63-74 (`const makeLayer = (calls: CallsService.Client) =>`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-13 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:99`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 99-107 (`const spawn = (meeting: Meeting.Meeting, options?: MeetingParticipantProcess....`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-14 no-sleep-in-test `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.test.ts:202`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.98. The likeliest place is lines 202-213 (`for (let turn = 0; turn < 200 && calls.record.meetingIds.length < 3; turn++) {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# ERROR f496b99e82-15 bounded-live-state `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.81. The likeliest place is lines 193-204 (`const accept = (event: CallsService.TranscriptEvent) =>`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts:193`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 193-204 (`const accept = (event: CallsService.TranscriptEvent) =>`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-17 no-module-level-object-caches `packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:34`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.80. The likeliest place is lines 34-39 (`const listeners = new Map<string, Listener>();`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN f496b99e82-18 inject-dependencies-via-constructor `packages/plugins/plugin-meeting/src/process/ParticipantControl.ts:34`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.88. The likeliest place is lines 34-39 (`const listeners = new Map<string, Listener>();`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1f7cddc3a6ec3aaa8918d58030073c74952fbcfa`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 18 violations written to fragments, 322 uncertain, 263 clean, 0 unanswered
- left for an agentic reviewer: 72 batch(es)

```text
requests: 338 (222 verdicts re-asked with context the model requested)
estimated input tokens: 3156957
billed input tokens: 3073647 (cost $0.1291)
measured chars per token: 3.08
```
