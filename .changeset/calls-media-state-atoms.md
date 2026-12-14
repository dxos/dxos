---
'@dxos/plugin-calls': minor
---

`MediaService`'s atoms are now the device's only media state: `CallManager` derives the call from them through the `MediaService.Service` interface, which is also the type of `CallsCapabilities.MediaService`, and `MediaServiceImpl` no longer has `stateUpdated`, `_getState` or `isSpeaking`. Breaking: `CallManager.callStateUpdated` is removed (subscribe to its atoms, such as `activityAtom`, instead), `@dxos/plugin-calls/CallManager` no longer exports `LocalMediaState`, `GlobalState` holds `media` as a `MediaService.MediaState` and the tracks in a new `tracks` field, and `CallsService.Participant` has no `host` flag.
