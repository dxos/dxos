---
'@dxos/plugin-calls': minor
---

`CallsService` brands its ids as `CallsService.RoomId` and `CallsService.MeetingId`, and `MediaService.MediaService` is now a `Context.Service` class that also names the service's type. Breaking: callers that pass plain strings to `CallsService` or `MediaService.join` must build the ids with `CallsService.RoomId.make` and `CallsService.MeetingId.make`.
