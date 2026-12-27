---
branch: claude/calls-services
commit: a1fe958b1c2d17269e4c6a049646f3667bd21a01
base: 2043b95ad934194ec554b4c8d56abc630f0716e2
mode: fast
createdAt: 2026-12-09T18:47:16.978Z
isFinalized: true
groups: 167
rules: [atom-lifetime-bound-to-owner, error-messages-carry-context, errors-extend-base-error, extract-non-rendering-logic-from-component, import-as-namespace-is-all-or-nothing, namespace-export-with-internal-hiding, no-sleep-in-test, no-try-catch-in-effect-code, reactive-state-via-atom-bridge, retries-via-schedule-with-evidence, use-context-scoped-cancellation, workerd-variant-imports-conditioned-barrel]
reviewId: a1fe958b1c
---

_1 error(s), 21 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a1fe958b1c-1 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/common/av/src/index.ts:1
- a1fe958b1c-2 - ignored:false-positive - no-try-catch-in-effect-code - packages/common/av/src/realtime-kit-session.ts:48
- a1fe958b1c-3 - ignored:pre-existing - use-context-scoped-cancellation - packages/common/av/src/SpeakingMonitor.ts:32
- a1fe958b1c-4 - ignored:pre-existing - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-calls/dx.config.ts:117
- a1fe958b1c-5 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/CallManager.ts:1
- a1fe958b1c-6 - ignored:false-positive - no-sleep-in-test - packages/plugins/plugin-calls/src/calls/call-manager.test.ts:133
- a1fe958b1c-7 - resolved - error-messages-carry-context - packages/plugins/plugin-calls/src/calls/call-manager.test.ts:255
- a1fe958b1c-8 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/call-manager.ts:78
- a1fe958b1c-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-manager.ts:354
- a1fe958b1c-10 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-calls/src/calls/call-manager.ts:546
- a1fe958b1c-11 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-simulation.ts:100
- a1fe958b1c-12 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-calls/src/calls/call-simulation.ts:196
- a1fe958b1c-13 - resolved - use-context-scoped-cancellation - packages/plugins/plugin-calls/src/calls/local-calls-service.test.ts:88
- a1fe958b1c-14 - resolved - no-sleep-in-test - packages/plugins/plugin-calls/src/calls/local-calls-service.test.ts:88
- a1fe958b1c-15 - resolved - no-sleep-in-test - packages/plugins/plugin-calls/src/calls/media-service.browser.test.ts:220
- a1fe958b1c-16 - ignored:intentional - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/media-service.ts:64
- a1fe958b1c-17 - ignored:false-positive - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/media-service.ts:124
- a1fe958b1c-18 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:13
- a1fe958b1c-19 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:43
- a1fe958b1c-20 - ignored:intentional - reactive-state-via-atom-bridge - packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:43
- a1fe958b1c-21 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/types/CallsService.ts:1
- a1fe958b1c-22 - ignored:false-positive - errors-extend-base-error - packages/plugins/plugin-calls/src/types/CallsService.ts:22

## Issues

# WARN a1fe958b1c-1 namespace-export-with-internal-hiding `packages/common/av/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.90. The likeliest place is lines 1-8 (`export * from './SpeakingMonitor.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-2 no-try-catch-in-effect-code `packages/common/av/src/realtime-kit-session.ts:48`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 48-59 (`async #leave(): Promise<void> {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-3 use-context-scoped-cancellation `packages/common/av/src/SpeakingMonitor.ts:32`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.87. The likeliest place is lines 32-43 (`interval = window.setInterval(() => {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-4 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-calls/dx.config.ts:117`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.83. The likeliest place is lines 117-128 (`},`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-5 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/CallManager.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-15 (`export { CallManager, type GlobalState } from './calls/call-manager.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-6 no-sleep-in-test `packages/plugins/plugin-calls/src/calls/call-manager.test.ts:133`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 133-144 (`'meeting-1',`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-7 error-messages-carry-context `packages/plugins/plugin-calls/src/calls/call-manager.test.ts:255`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.88. The likeliest place is lines 255-268 (`if (options.meetingId !== undefined && options.meetingId === unreachable) {`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-8 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/call-manager.ts:78`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.87. The likeliest place is lines 78-89 (`private readonly _stateAtom = Atom.make<GlobalState>({`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-9 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-manager.ts:354`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 354-365 (`this._swarmSynchronizer.setJoined(true);`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-10 retries-via-schedule-with-evidence `packages/plugins/plugin-calls/src/calls/call-manager.ts:546`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.92. The likeliest place is lines 546-557 (`await this._switchMeeting(generation, roomId, agreed);`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-11 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-simulation.ts:100`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 100-111 (`}`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-12 use-context-scoped-cancellation `packages/plugins/plugin-calls/src/calls/call-simulation.ts:196`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.82. The likeliest place is lines 196-207 (`let next = 0;`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-13 use-context-scoped-cancellation `packages/plugins/plugin-calls/src/calls/local-calls-service.test.ts:88`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 88-94 (`const untilListening = (listening: () => boolean) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-14 no-sleep-in-test `packages/plugins/plugin-calls/src/calls/local-calls-service.test.ts:88`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.96. The likeliest place is lines 88-94 (`const untilListening = (listening: () => boolean) =>`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-15 no-sleep-in-test `packages/plugins/plugin-calls/src/calls/media-service.browser.test.ts:220`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 220-233 (`await media.setAudio(true);`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-16 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/media-service.ts:64`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.96. The likeliest place is lines 64-75 (`export class MediaServiceImpl extends Resource implements MediaService.Service {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-17 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/media-service.ts:124`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 124-135 (`@synchronized`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-18 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:13`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.82. The likeliest place is lines 13-24 (`import * as UiHooks from '@dxos/react-ui/Hooks';`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-19 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:43`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.91. The likeliest place is lines 43-54 (`if (!showStats || !connected || !manager) {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-20 reactive-state-via-atom-bridge `packages/plugins/plugin-calls/src/containers/CallDebugPanel/CallDebugPanel.tsx:43`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.86. The likeliest place is lines 43-54 (`if (!showStats || !connected || !manager) {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN a1fe958b1c-21 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/types/CallsService.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-21 (`import * as Schema from 'effect/Schema';`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a1fe958b1c-22 errors-extend-base-error `packages/plugins/plugin-calls/src/types/CallsService.ts:22`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.80. The likeliest place is lines 22-30 (`export class NotSupportedError extends BaseError.extend(`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `2043b95ad934194ec554b4c8d56abc630f0716e2`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 22 violations written to fragments, 247 uncertain, 1041 clean, 0 unanswered
- left for an agentic reviewer: 84 batch(es)

```text
requests: 556 (175 verdicts re-asked with context the model requested)
estimated input tokens: 3479576
billed input tokens: 3296183 (cost $0.1384)
measured chars per token: 3.17
```
