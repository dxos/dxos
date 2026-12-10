---
branch: claude/rtk-participants-b25a5a
commit: 84cd6f3f5058ba2e7f07a91047e694a7a10a0c6f
base: 1f7cddc3a6ec3aaa8918d58030073c74952fbcfa
mode: fast
createdAt: 2026-12-10T16:52:54.373Z
isFinalized: true
groups: 166
rules: [atom-lifetime-bound-to-owner, business-logic-out-of-ui, consistent-file-naming-within-folder, extract-non-rendering-logic-from-component, no-styling-wrapper-divs, no-try-catch-in-effect-code, reactive-state-via-atom-bridge, toolbars-are-menu-actions, use-context-scoped-cancellation]
reviewId: 84cd6f3f50
---

_0 error(s), 15 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 84cd6f3f50-1 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/call-manager.ts:79
- 84cd6f3f50-2 - ignored:false-positive - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-manager.ts:415
- 84cd6f3f50-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/call-simulation.ts:102
- 84cd6f3f50-4 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-calls/src/calls/call-simulation.ts:198
- 84cd6f3f50-5 - ignored:intentional - atom-lifetime-bound-to-owner - packages/plugins/plugin-calls/src/calls/media-service.ts:104
- 84cd6f3f50-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-calls/src/calls/media-service.ts:176
- 84cd6f3f50-7 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/components/Call/SimulatedCall.stories.tsx:82
- 84cd6f3f50-8 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-calls/src/components/Call/SimulatedCall.stories.tsx:171
- 84cd6f3f50-9 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:104
- 84cd6f3f50-10 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:104
- 84cd6f3f50-11 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:116
- 84cd6f3f50-12 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:178
- 84cd6f3f50-13 - ignored:pre-existing - toolbars-are-menu-actions - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:228
- 84cd6f3f50-14 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:352
- 84cd6f3f50-15 - ignored:false-positive - no-try-catch-in-effect-code - packages/sdk/client/src/calls/calls-service-client.ts:88

## Issues

# WARN 84cd6f3f50-1 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/call-manager.ts:79`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.91. The likeliest place is lines 79-90 (`private readonly _stateAtom = Atom.make<GlobalState>({`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-2 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-manager.ts:415`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 415-426 (`} catch (error) {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-3 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/call-simulation.ts:102`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 102-113 (`}`, location confidence 0.96). Judged with added `package` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-4 use-context-scoped-cancellation `packages/plugins/plugin-calls/src/calls/call-simulation.ts:198`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.82. The likeliest place is lines 198-209 (`let next = 0;`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-5 atom-lifetime-bound-to-owner `packages/plugins/plugin-calls/src/calls/media-service.ts:104`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.96. The likeliest place is lines 104-115 (`readonly activities = Atom.make<Readonly<Record<string, ActivityPayload>>>({}...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-6 no-try-catch-in-effect-code `packages/plugins/plugin-calls/src/calls/media-service.ts:176`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.81. The likeliest place is lines 176-187 (`let meeting: RealtimeKitMeeting;`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-7 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/components/Call/SimulatedCall.stories.tsx:82`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.90. The likeliest place is lines 82-93 (`const live = () => {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-8 consistent-file-naming-within-folder `packages/plugins/plugin-calls/src/components/Call/SimulatedCall.stories.tsx:171`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 171-182 (`const meta = {`, location confidence 0.38). Judged with added `package, siblings` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-9 extract-non-rendering-logic-from-component `packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:104`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.90. The likeliest place is lines 104-115 (`const LobbyToolbar = ({ roomId, participants, ...props }: LobbyToolbarProps) ...`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-10 reactive-state-via-atom-bridge `packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:104`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.84. The likeliest place is lines 104-115 (`const LobbyToolbar = ({ roomId, participants, ...props }: LobbyToolbarProps) ...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-11 business-logic-out-of-ui `packages/plugins/plugin-calls/src/components/Lobby/Lobby.tsx:116`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.83. The likeliest place is lines 116-127 (`.peek(roomId)`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-12 no-styling-wrapper-divs `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:178`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.89. The likeliest place is lines 178-189 (`<div className='grid h-dvh w-dvw grid-cols-2 divide-x divide-separator'>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-13 toolbars-are-menu-actions `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:228`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.81. The likeliest place is lines 228-244 (`};`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-14 consistent-file-naming-within-folder `packages/plugins/plugin-meeting/src/stories/Meeting.stories.tsx:352`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 352-358 (`export const Default: Story = {`, location confidence 0.68). Judged with added `package, siblings` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 84cd6f3f50-15 no-try-catch-in-effect-code `packages/sdk/client/src/calls/calls-service-client.ts:88`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 88-99 (`async countCallRoomParticipants(ctx: Context, roomId: string): Promise<number...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1f7cddc3a6ec3aaa8918d58030073c74952fbcfa`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 15 violations written to fragments, 252 uncertain, 982 clean, 0 unanswered
- left for an agentic reviewer: 85 batch(es)

```text
requests: 536 (169 verdicts re-asked with context the model requested)
estimated input tokens: 3679639
billed input tokens: 3495861 (cost $0.1468)
measured chars per token: 3.16
```
