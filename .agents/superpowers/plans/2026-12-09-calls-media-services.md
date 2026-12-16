# Calls services (milestone 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the calls SDK behind the spec's three Effect services (`RealtimeKitSession`, `CallsService` with its local implementation, `MediaService`) without changing what a call does.

**Architecture:** `RealtimeKitSession` in `@dxos/av` becomes the only holder of the device's RealtimeKit SDK session; the existing `RealtimeKitTransport` joins through it, so `CallManager` keeps working unchanged. `CallsService` (plugin-calls) is a `Context.Service` tag whose local layer administers meetings through `CallsServiceClient` and reads transcripts from the shared session. `MediaService` then takes the device's media, roster and state off `CallManager`, and the calls UI moves onto it. Both services are built once per app in a capability module and contributed as capabilities (for React) and as `Capabilities.ServiceProvider`s with the `application` lifecycle (for Effect code).

**Tech Stack:** TypeScript, Effect v4 (`effect/Context`, `effect/Layer`, `effect/Stream`), `@dxos/compute/Service`, `@dxos/app-framework` capabilities, vitest (`describe`/`test`, `@effect/vitest` where a test runs effects), `@cloudflare/realtimekit` 2.0.4.

**Spec:** `.agents/superpowers/specs/2026-12-09-meetings-architecture.mdl` (`org.dxos.meetings.architecture`, dxos#14811).

**Delivery:** a stack on dxos#14811. Phase 1 (Tasks 1–5) is the first stacked PR; Phase 2 (Tasks 6–8) is the next one, stacked on it.

## Global Constraints

- Every service is a plain `Context.Service` tag with the `application` lifecycle; none is a `Service.make` contract (D-18).
- Only `@dxos/av` imports `@cloudflare/realtimekit`, and the SDK loads on the first join (F-1.7).
- A device opens one SDK session; `MediaService` and the local `CallsService` share it (D-24).
- Speech is attributed to the participant's `name` (the verified identity DID), never to `customParticipantId` (D-13, D-36).
- `joinRoom` and `findMeeting` take the room's ECHO URI; `participants` and `transcript` take the RealtimeKit meeting id (D-36).
- Behaviour is unchanged: the swarm, the meeting agreement and plugin-meeting's per-browser writer stay as they are in milestone 1.
- Code style per `AGENTS.md`: arrow functions, `describe`/`test`, no casts, comments end with a period, inline type imports.

## Review Focus

1. A caller asks for the transcript of a meeting the session is not in: `transcript` fails with `NotJoined` instead of yielding another meeting's speech (Task 4).
2. The device leaves the call while a caller listens: the stream completes rather than hanging (Task 4).
3. RealtimeKit delivers a segment as partials, then the final, or the same final twice: the stream yields it once, final text only (Task 4).
4. The app joins a second room while a session is open: the device ends the first SDK session before the second starts, so it is never in two meetings (Task 1).
5. `findMeeting` on a room with no meeting: returns nothing and creates no meeting and no participant (Task 2).

---

## Phase 1: `RealtimeKitSession` and the local `CallsService`

### Task 1: `RealtimeKitSession` in `@dxos/av`

**Files:**
- Create: `packages/common/av/src/realtime-kit-session.ts`
- Create: `packages/common/av/src/realtime-kit-session.test.ts`
- Modify: `packages/common/av/src/realtime-kit.ts` (add `meetingId` to `RealtimeKitMeeting`; add `id`, `name`, `customParticipantId` to `RealtimeKitTranscript`; fill them in `connectRealtimeKit` from `meeting.meta.meetingId` and the SDK's `TranscriptionData`)
- Modify: `packages/common/av/src/index.ts`, `packages/common/av/package.json` (add `effect: catalog:`)

**Interfaces:**
- Produces:
  - `interface RealtimeKitSessionApi { readonly meeting: RealtimeKitMeeting | undefined; readonly changed: Event<RealtimeKitMeeting | undefined>; join(authToken: string): Promise<RealtimeKitMeeting>; leave(): Promise<void>; }`
  - `class RealtimeKitSessionImpl implements RealtimeKitSessionApi` with `constructor(connect: ConnectRealtimeKit = connectRealtimeKit)`.
  - `class RealtimeKitSession extends Context.Service<RealtimeKitSession, RealtimeKitSessionApi>()('@dxos/av/RealtimeKitSession') {}`
  - `RealtimeKitMeeting.meetingId: string`; `RealtimeKitTranscript.id: string`, `.name: string`, `.customParticipantId?: string`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('RealtimeKitSession', () => {
  test('join opens one session and reports it', async ({ expect }) => {
    // fake connect returns a meeting with meetingId 'm-1'
    // expect session.meeting?.meetingId === 'm-1' and `changed` fired once with it
  });
  test('joining again leaves the first session before connecting', async ({ expect }) => {
    // join('t1') then join('t2'): expect first meeting's leave() called before connect('t2'), session.meeting is the second
  });
  test('leave ends the session and reports none', async ({ expect }) => {
    // expect leave() called, session.meeting === undefined, `changed` fired with undefined
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `moon run av:test -- src/realtime-kit-session.test.ts`
Expected: FAIL, `realtime-kit-session.ts` does not exist.

- [ ] **Step 3: Implement `RealtimeKitSessionImpl` and the tag in `realtime-kit-session.ts`; extend `realtime-kit.ts` as listed**

Serialize `join` and `leave` (`@synchronized` from `@dxos/async`) so a join that arrives mid-join still leaves first.

- [ ] **Step 4: Run them to verify they pass**

Run: `moon run av:test -- src/realtime-kit-session.test.ts`
Expected: PASS.

- [ ] **Step 5: Make `RealtimeKitTransport` join through a session**

Modify `packages/plugins/plugin-calls/src/calls/realtime-kit-transport.ts`: replace the `connect?: ConnectRealtimeKit` option with `session: RealtimeKitSessionApi`; `_open` calls `session.join(authToken)`, `_close` calls `session.leave()`. `createRealtimeKitTransport(getCallsService, session)` takes the session. Update `realtime-kit-transport.browser.test.ts` to pass `new RealtimeKitSessionImpl(fakeConnect)` where it passed `connect`.

Run: `moon run plugin-calls:test -- src/calls/realtime-kit-transport.browser.test.ts`
Expected: PASS, with no change to its assertions.

- [ ] **Step 6: Commit**

```bash
git add packages/common/av packages/plugins/plugin-calls/src/calls/realtime-kit-transport*.ts pnpm-lock.yaml
git commit -m "av: RealtimeKitSession holds the device's one SDK session"
```

### Task 2: `findCallRoomMeeting` and `listMeetingParticipants` on `CallsServiceClient`

**Files:**
- Modify: `packages/sdk/client/src/calls/calls-service-client.ts`
- Test: `packages/sdk/client/src/calls/calls-service-client.test.ts`

**Interfaces:**
- Produces:
  - `findCallRoomMeeting(ctx: Context, roomId: string): Promise<string | undefined>`: the oldest active meeting titled exactly `roomId` (reuse `#listMeetings`), never creating one.
  - `listMeetingParticipants(ctx: Context, meetingId: string): Promise<readonly MeetingParticipant[]>` where `MeetingParticipant = { name: string; customParticipantId?: string; presetName?: string }`, read from `GET /meetings/:id/participants`, paged as `#findParticipant` pages (100 per page, at most 10 pages).

- [ ] **Step 1: Write the failing tests** (reuse the file's `fakeEdge`)

```ts
test('findCallRoomMeeting returns the oldest meeting with the exact title and creates none', async ({ expect }) => {
  // answers: GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50 → newer, older, and 'echo:/room/child'
  // expect 'older'; expect no request with route 'POST /meetings'
});
test('findCallRoomMeeting returns undefined for a room with no meeting', async ({ expect }) => {
  // answers: the search → []; expect undefined; expect requests.length === 1
});
test('listMeetingParticipants reads every page', async ({ expect }) => {
  // page 1 → 100 participants, page 2 → 1; expect 101 entries with `name` from each record's `name`
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `moon run client:test -- src/calls/calls-service-client.test.ts`
Expected: FAIL, methods not defined.

- [ ] **Step 3: Implement both methods**

- [ ] **Step 4: Run them to verify they pass**

Run: `moon run client:test -- src/calls/calls-service-client.test.ts`
Expected: PASS, including the existing tests.

- [ ] **Step 5: Commit**

```bash
git add packages/sdk/client/src/calls
git commit -m "client: find a call room's meeting and list a meeting's participants"
```

### Task 3: `CallsService` types and tag

**Files:**
- Create: `packages/plugins/plugin-calls/src/types/CallsService.ts`
- Modify: `packages/plugins/plugin-calls/src/types/index.ts`

**Interfaces:**
- Produces (namespace `CallsService`, spec types verbatim):
  - Schemas `RoomTicket { roomId: string; meetingId: string; authToken: string }`, `Participant { identity: string; device: string; host: boolean; hidden: boolean; audio: boolean; video: boolean; screenshare: boolean }`, `SpeakerSegment { speaker: string; text: string; started: string; ended?: string }`.
  - Errors via `BaseError.extend`: `CallsError` ('CallsError'), `NotAllowedError` ('CallsNotAllowedError'), `NotJoinedError` ('CallsNotJoinedError'), `NotSupportedError` ('CallsNotSupportedError'); `type Failure = CallsError | NotAllowedError | NotJoinedError | NotSupportedError`.
  - `interface Service { joinRoom(roomId: string, deviceKey: string): Effect.Effect<RoomTicket, Failure>; findMeeting(roomId: string): Effect.Effect<string | undefined, Failure>; participants(meetingId: string): Effect.Effect<readonly Participant[], Failure>; transcript(meetingId: string): Stream.Stream<SpeakerSegment, Failure>; }`
  - `class CallsService extends Context.Service<CallsService, Service>()('@dxos/plugin-calls/CallsService') {}`

- [ ] **Step 1: Write the file, following `plugin-viewport/src/types/ViewportService.ts`**

- [ ] **Step 2: Type-check**

Run: `moon run plugin-calls:build`
Expected: succeeds.

- [ ] **Step 3: Commit**

```bash
git add packages/plugins/plugin-calls/src/types
git commit -m "plugin-calls: CallsService types and tag"
```

### Task 4: Local `CallsService` implementation

**Files:**
- Create: `packages/plugins/plugin-calls/src/calls/local-calls-service.ts`
- Test: `packages/plugins/plugin-calls/src/calls/local-calls-service.test.ts`

**Interfaces:**
- Consumes: `RealtimeKitSessionApi` (Task 1), `CallsServiceClient.joinCallRoom`, `findCallRoomMeeting`, `listMeetingParticipants` (Task 2), `CallsService.*` (Task 3).
- Produces: `makeLocalCallsService(options: { client: () => CallsServiceClient; session: RealtimeKitSessionApi }): CallsService.Service`.

Behaviour per spec F-2.3, F-2.5, F-2.10:
- `joinRoom(roomId, deviceKey)` → `client().joinCallRoom(ctx, { roomId, deviceKey })` mapped to `RoomTicket { roomId, meetingId, authToken }`; a 403 from calls-service maps to `NotAllowedError`, any other failure to `CallsError`.
- `findMeeting(roomId)` → `client().findCallRoomMeeting(ctx, roomId)`.
- `participants(meetingId)` → while `session.meeting?.meetingId === meetingId`, the session's remote participants plus self; otherwise `client().listMeetingParticipants(ctx, meetingId)`. `identity` is the participant's `name`.
- `transcript(meetingId)` → fails with `NotJoinedError` unless `session.meeting?.meetingId === meetingId`; otherwise a `Stream` of the session's transcript events with `isPartialTranscript === false`, each `id` once, mapped to `SpeakerSegment { speaker: name, text: transcript.trim(), started: transcriptStarted(t) }`, skipping empty text; it ends when `session.changed` reports a different meeting or none.

- [ ] **Step 1: Write the failing tests** (fake session and meeting, `fakeEdge` client as in Task 2)

```ts
describe('local CallsService', () => {
  test('transcript fails with NotJoined for a meeting the session is not in', ...);           // Review Focus 1
  test('transcript yields every speaker once, final text only', ...);                         // partials, then final; the same final id twice → one segment; speaker === name
  test('transcript completes when the device leaves the call', ...);                          // Review Focus 2: session.leave() → stream ends
  test('participants reads the session roster while joined and REST otherwise', ...);         // joined meeting → no participants request; other meeting → GET /meetings/m-2/participants
  test('joinRoom returns a ticket for the room', ...);                                        // { roomId, meetingId, authToken }
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `moon run plugin-calls:test -- src/calls/local-calls-service.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `makeLocalCallsService`**

Build the stream with `Stream.callback` (or the repo's equivalent of `Stream.async`): subscribe to `meeting.onTranscript` and `session.changed`, unsubscribe on finalization.

- [ ] **Step 4: Run them to verify they pass**

Run: `moon run plugin-calls:test -- src/calls/local-calls-service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/plugin-calls/src/calls/local-calls-service*.ts packages/plugins/plugin-calls/src/calls/index.ts
git commit -m "plugin-calls: local CallsService over the shared SDK session"
```

### Task 5: Build the session and `CallsService` once per app

**Files:**
- Create: `packages/plugins/plugin-calls/src/capabilities/calls-service.ts`
- Modify: `packages/plugins/plugin-calls/src/capabilities/call-manager.ts` (take the session from the new capability and pass it to `createRealtimeKitTransport`), `packages/plugins/plugin-calls/src/capabilities/index.ts`, `packages/plugins/plugin-calls/src/CallsPlugin.ts` (activate the module before the manager), `packages/plugins/plugin-calls/src/types/CallsCapabilities.ts` (add `Session` and `CallsService` singletons)

**Interfaces:**
- Produces: `CallsCapabilities.Session: Capability<RealtimeKitSessionApi>`, `CallsCapabilities.CallsService: Capability<CallsService.Service>`; two `Capabilities.ServiceProvider`s (`Service.provide(RealtimeKitSession, …)`, `Service.provide(CallsService.CallsService, …)`), both `lifecycle: 'application'`, each a `Layer.succeed` of the one instance the module built.

- [ ] **Step 1: Write the module**

It builds one `RealtimeKitSessionImpl` and one `makeLocalCallsService({ client: () => new CallsServiceClient(client.edge.http), session })`, closes the session in a finalizer, and contributes the four capabilities.

- [ ] **Step 2: Verify the plugin still builds and its tests pass**

Run: `moon run plugin-calls:build plugin-calls:test plugin-meeting:test`
Expected: succeeds; no test changes needed.

- [ ] **Step 3: Verify a live call in the Meeting story** (manual: `plugins/plugin-meeting/stories/Meeting`, preview EDGE): join, speak, see your own lines in the Transcript tab as before.

- [ ] **Step 4: Commit and open the stacked PR**

```bash
git add packages/plugins/plugin-calls
git commit -m "plugin-calls: one RealtimeKitSession and CallsService per app"
gh stack link 14811 claude/calls-services
```

---

## Phase 2: `MediaService` (next stacked PR)

### Task 6: `MediaService` types, tag and implementation

**Files:**
- Create: `packages/plugins/plugin-calls/src/types/MediaService.ts`, `packages/plugins/plugin-calls/src/calls/media-service.ts`, `packages/plugins/plugin-calls/src/calls/media-service.browser.test.ts`
- Modify: `packages/plugins/plugin-calls/src/calls/media-manager.ts` (becomes the capture part `media-service.ts` uses), `packages/plugins/plugin-calls/src/calls/call-manager.ts` (delegates media and roster to `MediaService`)

**Interfaces:**
- Produces: `MediaService.MediaState` (spec fields verbatim: `roomId?`, `meetingId?`, `connection`, `leftReason?`, `audio`, `video`, `screenshare`, `speaking`, `handRaised`, `transcribing`), `interface MediaService.Service` with the spec's ops (`devices`, `setDevice`, `preview`, `join(ticket)`, `leave`, `setAudio`, `setVideo`, `setScreenShare`, `setHandRaised`, `state`, `participants`, `remoteTracks(identity)`, `activeSpeaker`), atoms from `effect/reactivity/Atom`, and the tag `'@dxos/plugin-calls/MediaService'`.

- [ ] **Step 1: Port `media-manager.browser.test.ts`'s cases to `media-service.browser.test.ts` against `MediaService`, and add:** a swapped device is unpublished before the new track is published (F-1.4); `participants` leaves out hidden participants (F-1.6); `leftReason` is `lost` for `disconnected`/`failed` and `ended` for `kicked`/`ended`/`rejected` (F-1.5).
- [ ] **Step 2: Run them to verify they fail:** `moon run plugin-calls:test -- src/calls/media-service.browser.test.ts`
- [ ] **Step 3: Implement `MediaService` over `RealtimeKitSession`; `CallManager` keeps the swarm and the meeting agreement and calls `MediaService.join(ticket)` from `#connect`.**
- [ ] **Step 4: Run plugin-calls' tests:** `moon run plugin-calls:test` → PASS, `call-manager.test.ts` unchanged.
- [ ] **Step 5: Commit:** `plugin-calls: MediaService owns the device's media and roster`

### Task 7: Calls UI on `MediaService`; `MediaTransport` removed

**Files:**
- Modify: `src/components/Call/Call.tsx`, `src/components/Call/Toolbar.tsx`, `src/components/Lobby/Lobby.tsx`, `src/containers/CallArticle/CallArticle.tsx`, `src/containers/CallSidebar/CallSidebar.tsx`, `src/containers/CallDebugPanel/CallDebugPanel.tsx`, `src/testing/call-testing.tsx` (all under `packages/plugins/plugin-calls`)
- Delete: `src/calls/media-transport.ts`, `src/calls/realtime-kit-transport.ts`, `src/testing/fake-transport.ts` (replaced by a fake `RealtimeKitSessionApi` test layer)

- [ ] **Step 1: Point each component at `MediaService` atoms** (`state`, `participants`, `remoteTracks`, `activeSpeaker`); stories render as before.
- [ ] **Step 2: Remove the transport seam;** `call-manager.test.ts` uses the fake session layer.
- [ ] **Step 3: Verify:** `moon run plugin-calls:build plugin-calls:test plugin-calls:test-storybook` → PASS; the `SimulatedCall` and `CallArticle` stories render the same tiles.
- [ ] **Step 4: Commit:** `plugin-calls: the calls UI reads MediaService`

### Task 8: `@dxos/av` types from the SDK

**Files:**
- Modify: `packages/common/av/src/realtime-kit.ts`

- [ ] **Step 1: Replace the hand-written interfaces with `import type` aliases of the SDK's `RTKSelf`, `RTKParticipant` and `TranscriptionData`** where they match, keeping `connectRealtimeKit`'s lazy `import()` (F-1.7, D-8).
- [ ] **Step 2: Verify the SDK still loads only on join:** `moon run av:build plugin-calls:build` succeeds and `grep -rn "@cloudflare/realtimekit" packages --include='*.ts' | grep -v "import type" | grep -v common/av` prints nothing.
- [ ] **Step 3: Commit:** `av: RealtimeKit types derive from the SDK`
