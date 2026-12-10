---
'@dxos/plugin-meeting': minor
'@dxos/plugin-calls': minor
---

Adds `@dxos/plugin-meeting/MeetingParticipantProcess`, a durable process that listens to a call through `CallsService.transcript` and appends each speaker's final lines, and each transcription gap as a marker, to the meeting's transcript feed once, in arrival order. Start transcription in a call now runs this process on EDGE, or in the tab where EDGE cannot host it, and its agent joins the call; browsers no longer write a live call's transcript, and live-call lines are no longer passed through entity extraction. Adds `@dxos/plugin-calls/EdgeCallsService`, the `CallsService` implementation over RealtimeKit's agent WebSocket, for an EDGE host to build; it resumes its socket across a process's listening windows.
