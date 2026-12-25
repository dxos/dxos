# Meetings — TASKS

Design: [`2026-12-09-meetings-architecture.mdl`](../../superpowers/specs/2026-12-09-meetings-architecture.mdl)
(spec `org.dxos.meetings.architecture`; the spec is the design doc, decisions D-1 to D-68 in its changelog).

## Milestone 1 — CallsService and MediaService over one RealtimeKit session

- [x] dxos/dxos#14813 merged (2026-12-09).

## Milestone 2 — Meeting Participant Process and the EDGE CallsService

- [x] `@dxos/plugin-calls/EdgeCallsService` over RealtimeKit's agent WebSocket; resumes its socket across windows (D-63).
- [x] `@dxos/plugin-meeting/MeetingParticipantProcess`; Start/Stop transcription drive it (D-61, D-62, D-65).
- [x] compute-service hosts the process outside prod; calls-service grants the agent Kai (D-57, D-58, D-66, D-68).
- [x] Meeting stories: Audio file story, trace panel, `edge` arg (D-67).
- [x] Land dxos/dxos#14818 (auto-merge on).
- [x] Pin dxos/edge#1633's catalog to a dxos build with #14818, then land it.
- [ ] Create the `dxos_call_agent` preset in the prod RealtimeKit app, then bind `CALLS_SERVICE` in prod (D-66).
- [ ] Find why dev EDGE answers the participant process's spawn with HTTP 500 (seen 2026-12-09 from 22:54 UTC).

## Milestone 3 — Kai answers in the meeting

Requirement (user, 2026-12-10): the Meeting Participant Process scans the transcript for an activation trigger (Kai
being said; a text filter now, a System One model later), hands the line to an agent session through `Agent.Service`,
as the Discord agent receives events, with metadata of where it came from; the session has a skill to reply into the
transcript feed. Works both locally (in the tab) and on EDGE.

- [x] Trigger filter: "Kai" as a word, case-insensitive, one event per speaker turn; Kai's own lines never trigger.
- [x] Event: `AgentInput`-shaped like Discord's (synthetic header, recent lines, the text; a typed `PromptSourceAnnotation`).
- [x] `Agent.submitPrompt` carries an `annotations` dictionary, locally and through the EDGE agent bridge.
- [x] Per-meeting agent session, found by the meeting's foreign key, reused across triggers.
- [x] Reply operation + meeting skill: appends Kai's line to the meeting's transcript feed.
- [x] Story: the audio says "Kai, …"; Kai's reply lands in the transcript; trace shows trigger → session → reply.
- [ ] Land dxos/dxos#14828 (draft).
- [x] EDGE: compute-service serves `Agent.Service` to the hosted participant process and enables plugin-meeting
      (dxos/edge#1641); its spawn no longer fails when a `list` reads the pid first. Verified on dev 2026-12-10: the
      Kai story with `edge: dev`, `processHost: auto` got Kai's reply from an EDGE session.
- [ ] Land dxos/edge#1641 (draft): needs the catalog bump to dxos with #14828, which also declares
      `@dxos/extractor-lib` in compute-service and adds `@dxos/plugin-meeting` to registry-service's seeded plugins.

## Follow-ups

- [x] Kai's tile in the call grid: RealtimeKit participants with no swarm presence (`dxos-agent-` ids) (D-72, D-73).
- [ ] Atomic get-or-start per room on EDGE, so two devices cannot each spawn a listener (D-65).
- [ ] Turn the transcription item off when the process ends on its own.
- [ ] Guests' bylines: a display name with the speaker DID.
- [ ] Entity extraction for live-call lines (dropped in milestone 2).
- [ ] Store the agent's participant id per meeting instead of scanning (calls-service `findAgent`).
- [ ] Trace events from the participant process, so the stories' trace panel shows its windows.
- [ ] The trace panel reads an EDGE process's events from the live end (`cursor=MAX`), so the handoff and the agent's
      turn do not show for EDGE processes; read from the start, as for local ones.
- [ ] Kai story with `edge: dev`: on one of two loads Kai's EDGE agent joined the call but no transcript line reached
      the feed within 3 minutes. The stories' double join, which left the call right after joining, is fixed.
- [ ] EDGE start reliability: `ParticipantControl.start` waits (bounded) for EDGE to accept the spawn and the `listen`
      before it reports success, with no local fallback; a refusal leaves transcription off and says so (review on
      dxos/dxos#14828). Also: a process's `onAlarm` can run from the runtime's in-memory timer after the input request
      answered, not from the platform alarm (compute-service `_instrument`); not seen to fail on dev, so far.
- [ ] Retarget the participant process when the device's RealtimeKit meeting changes (the convergence rechecks 5 s
      and 15 s after joining): send `listen` again with the new meeting id (review on dxos/dxos#14828).
- [ ] Addressing follows confirmed appends: a line whose append failed must not be handed off before it is in the
      feed, and append latency must not count as the speaker's silence (review on dxos/dxos#14828).
      A turn carried across a window boundary resumes the quiet time it had left, not a fresh 5 s.
- [ ] `Reply` takes its target meeting from the session (its bound meeting, or the `PromptSourceAnnotation` on the
      triggering message) rather than the model's argument, so a forged header cannot redirect a reply (review on
      dxos/dxos#14828).
- [ ] Show a refused or failed participant process in the call menu, so Start transcription does not look like it
      worked; prod EDGE refuses it until prod RealtimeKit has an agent preset (review on dxos/dxos#14828).
- [ ] Deploy dxos/edge#1641 to preview, so the Kai story answers with its defaults (preview, process on EDGE).
- [ ] Review the transcript feed's data types (review on dxos/dxos#14828). Today every line is a `Message`: speech has
      a `transcript` block and a DID or RealtimeKit name; a gap is a `status` block from the pseudo-speaker
      `Transcription`; Kai's reply is a `transcript` block from the name `Kai` with untyped `properties.meeting`; the
      byline renderer still treats an assistant-role line as a start/stop marker. The participant process drops any
      speaker named Kai, so a person with that name cannot address the agent.

## Milestone 4 — A live outline of the meeting

- [x] Move the entity extraction script's stages into `@dxos/pipeline-transcription/meeting`; scripts only assemble them.
- [x] Keep the outline two ways, `rewrite` (the whole outline on every batch) and `edit` (find and replace), and
      offer entities, summary and both as routine templates (F-11, D-70, D-71).
- [x] Demo both on a rendered call and the real model (QA-17).
- [ ] Land dxos/dxos#14888 (draft).
- [ ] Bump the dxos catalog in dxos/edge right after #14888 lands, and declare `@dxos/pipeline-transcription/meeting`
      to EDGE's scripts: until then entity extraction of a new meeting fails on EDGE.
- [ ] Choose one strategy, or keep both, after they have been used in real meetings.
- [x] Give the scripts a name for a speaker known only by a DID, so the outline can name them as an owner (D-73).
- [ ] Serve the space's members to scripts on EDGE: a run there cannot name such a speaker and reads "Unknown".
