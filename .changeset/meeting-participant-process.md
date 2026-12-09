---
'@dxos/plugin-meeting': minor
'@dxos/plugin-calls': minor
---

Adds `@dxos/plugin-meeting/MeetingParticipantProcess`, a durable process that listens to a call through `CallsService.transcript` and appends each speaker's final lines, and each transcription gap as a marker, to the meeting's transcript feed once, in arrival order. Adds `@dxos/plugin-calls/EdgeCallsService`, the `CallsService` implementation over RealtimeKit's agent WebSocket, for an EDGE host to build.
