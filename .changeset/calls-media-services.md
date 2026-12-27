---
'@dxos/av': minor
'@dxos/plugin-calls': minor
---

Calls are now Effect services: `@dxos/plugin-calls/CallsService` is a `Service.make` contract for finding a room's meeting, reading its roster and streaming its transcript (speaker segments and gaps), and `@dxos/plugin-calls/MediaService` owns the device's capture and tracks over one shared `RealtimeKitSession`. Breaking: `@dxos/av` no longer exports `monitorAudioLevel` or `transcriptStarted`, `RealtimeKitTranscript.date` is now required (read `date.toISOString()`), and `@dxos/plugin-calls/CallManager` exports `LocalMediaState` in place of `MediaState`.
