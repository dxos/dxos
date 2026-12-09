---
'@dxos/plugin-meeting': minor
---

Adds `MeetingParticipantProcess`, a durable process that listens to a call through `CallsService.transcript` and appends each speaker's final lines, and each transcription gap as a marker, to the meeting's transcript feed once, in arrival order.
