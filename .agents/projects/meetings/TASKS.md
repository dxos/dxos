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

## Follow-ups

- [x] Kai's tile in the call grid: RealtimeKit participants with no swarm presence (`dxos-agent-` ids) (D-72, D-73).
- [ ] Atomic get-or-start per room on EDGE, so two devices cannot each spawn a listener (D-65).
- [ ] Turn the transcription item off when the process ends on its own.
- [ ] Guests' bylines: a display name with the speaker DID.
- [ ] Entity extraction for live-call lines (dropped in milestone 2).
- [ ] Store the agent's participant id per meeting instead of scanning (calls-service `findAgent`).
- [ ] Trace events from the participant process, so the stories' trace panel shows its windows.
