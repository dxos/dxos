---
branch: claude/rtk-participants-b25a5a
commit: 4e6decb7fd759a4e96294dedad0560036f4083b4
base: 6aff9cec4caaa0be2c7fd8b897989fd4a9792dab
mode: fast
createdAt: 2026-12-10T17:56:32.049Z
isFinalized: true
groups: 221
rules: [atom-lifetime-bound-to-owner, business-logic-out-of-ui, consistent-file-naming-within-folder, errors-extend-base-error, extract-non-rendering-logic-from-component, import-as-namespace-is-all-or-nothing, no-styling-wrapper-divs, no-try-catch-in-effect-code, operations-resolve-database-from-service, prefer-branded-types-over-raw-primitives, reactive-state-via-atom-bridge, retries-via-schedule-with-evidence, toolbars-are-menu-actions, use-context-scoped-cancellation, workerd-variant-imports-conditioned-barrel]
reviewId: 4e6decb7fd
---

_1 error(s), 21 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 4e6decb7fd-1 - ignored:pre-existing - workerd-variant-imports-conditioned-barrel - packages/plugins/plugin-calls/dx.config.ts:117
- 4e6decb7fd-2 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/call-manager.ts:83
- 4e6decb7fd-3 - ignored:false-positive - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-manager.ts:371
- 4e6decb7fd-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-simulation.ts:105
- 4e6decb7fd-5 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-calls/src/calls/call-simulation.ts:201
- 4e6decb7fd-6 - ignored:intentional - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/media-service.ts:112
- 4e6decb7fd-7 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/media-service.ts:292
- 4e6decb7fd-8 - resolved - retries-via-schedule-with-evidence - packages/plugins/plugin-calls/src/calls/media-service.ts:292
- 4e6decb7fd-9 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/components/Call/SimulatedCall.stories.tsx:82
- 4e6decb7fd-10 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:104
- 4e6decb7fd-11 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:116
- 4e6decb7fd-12 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:116
- 4e6decb7fd-13 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/components/Participant/ParticipantGrid.tsx:23
- 4e6decb7fd-14 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-calls/src/types/CallsService.ts:1
- 4e6decb7fd-15 - ignored:false-positive - errors-extend-base-error - packages/plugins/plugin-calls/src/types/CallsService.ts:22
- 4e6decb7fd-16 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:178
- 4e6decb7fd-17 - ignored:pre-existing - toolbars-are-menu-actions - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:228
- 4e6decb7fd-18 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:352
- 4e6decb7fd-19 - ignored:intentional - prefer-branded-types-over-raw-primitives - packages/plugins/plugin-meeting/src/types/MeetingActivity.ts:16
- 4e6decb7fd-20 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-meeting/src/types/MeetingOperation.ts:17
- 4e6decb7fd-21 - ignored:pre-existing - operations-resolve-database-from-service - packages/plugins/plugin-meeting/src/types/MeetingOperation.ts:29
- 4e6decb7fd-22 - ignored:false-positive - no-try-catch-in-effect-code - packages/sdk/client/src/calls/calls-service-client.ts:88

## Issues

# WARN 4e6decb7fd-1 workerd-variant-imports-conditioned-barrel `packages/plugins/plugin-calls/dx.config.ts:117`

System One judges this a likely violation of `workerd-variant-imports-conditioned-barrel` (A plugin's workerd build is the `dx.config.ts` modules scoped by `environments` plus a workerd-conditioned `#operations`, never a hand-picked capability module), p=0.84. The likeliest place is lines 117-128 (`},`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-2 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/call-manager.ts:83`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 83-94 (`private readonly _stateAtom = Atom.make<GlobalState>({`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-3 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-manager.ts:371`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 371-382 (`if (generation === this.#joinGeneration) {`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-4 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-simulation.ts:105`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 105-116 (`}`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-5 use-context-scoped-cancellation `packages/plugins/plugin-calls/src/calls/call-simulation.ts:201`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 201-212 (`let next = 0;`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-6 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/media-service.ts:112`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.96. The likeliest place is lines 112-123 (`readonly activities = Atom.make<Readonly<Record<string, ActivityPayload>>>({}...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-7 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/media-service.ts:292`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 292-303 (`for (let attempt = 1; ; attempt++) {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-8 retries-via-schedule-with-evidence `packages/plugins/plugin-calls/src/calls/media-service.ts:292`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.88. The likeliest place is lines 292-303 (`for (let attempt = 1; ; attempt++) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-9 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/components/Call/SimulatedCall.stories.tsx:82`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.91. The likeliest place is lines 82-93 (`const live = () => {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-10 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:104`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.88. The likeliest place is lines 104-115 (`const LobbyToolbar = ({ roomId, participants, ...props }: LobbyToolbarProps) ...`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-11 business-logic-out-of-ui `packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:116`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.84. The likeliest place is lines 116-127 (`.peek(roomId)`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-12 reactive-state-via-atom-bridge `packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:116`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.86. The likeliest place is lines 116-127 (`.peek(roomId)`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-13 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/components/Participant/ParticipantGrid.tsx:23`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 23-34 (`export const ParticipantGrid = ({ classNames, self, users, fullscreen, debug ...`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-14 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-calls/src/types/CallsService.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-21 (`import * as Schema from 'effect/Schema';`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 4e6decb7fd-15 errors-extend-base-error `packages/plugins/plugin-calls/src/types/CallsService.ts:22`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.80. The likeliest place is lines 22-37 (`export class NotSupportedError extends BaseError.extend(`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-16 no-styling-wrapper-divs `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:178`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.88. The likeliest place is lines 178-189 (`<div className='grid h-dvh w-dvw grid-cols-2 divide-x divide-separator'>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-17 toolbars-are-menu-actions `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:228`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.83. The likeliest place is lines 228-244 (`};`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-18 consistent-file-naming-within-folder `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:352`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 352-358 (`export const Default: Story = {`, location confidence 0.59). Judged with added `package, siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-19 prefer-branded-types-over-raw-primitives `packages/plugins/plugin-meeting/src/types/MeetingActivity.ts:16`

System One judges this a likely violation of `prefer-branded-types-over-raw-primitives` (Type a domain value with its existing branded type, not a raw string), p=0.81. The likeliest place is lines 16-19 (`export const MeetingPayload = Schema.Struct({`, location confidence 0.81). Judged with added `importers, imports` context after a first pass of 0.63. This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-20 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-meeting/src/types/MeetingOperation.ts:17`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 17-28 (`export const Create = Operation.make({`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-21 operations-resolve-database-from-service `packages/plugins/plugin-meeting/src/types/MeetingOperation.ts:29`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.98. The likeliest place is lines 29-36 (`db: Schema.optional(Database.Database),`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4e6decb7fd-22 no-try-catch-in-effect-code `packages/sdk/client/src/calls/calls-service-client.ts:88`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 88-99 (`let session: string;`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `6aff9cec4caaa0be2c7fd8b897989fd4a9792dab`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 22 violations written to fragments, 315 uncertain, 1356 clean, 0 unanswered
- left for an agentic reviewer: 87 batch(es)

```text
requests: 715 (214 verdicts re-asked with context the model requested)
estimated input tokens: 4631416
billed input tokens: 4357326 (cost $0.1830)
measured chars per token: 3.19
```
