---
'@dxos/plugin-calls': minor
---

`CallsService` brands its ids: `CallsService.RoomId` names the ECHO object a call is for, and `CallsService.MeetingId` names a RealtimeKit meeting. `RoomTicket`, the request schemas, `findMeeting` and `MediaState` use them, so a caller can no longer pass one id where the other is expected. `MediaService.MediaService` is now a `Context.Service` class, so it also names the service's type.

Breaking: callers that pass plain strings to `CallsService` or `MediaService.join` must build the ids with `CallsService.RoomId.make` and `CallsService.MeetingId.make`.
