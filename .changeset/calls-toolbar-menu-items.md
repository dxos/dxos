---
'@dxos/plugin-calls': patch
---

Items other plugins contribute through `CallsCapabilities.CallMenu` (e.g. Start/Stop transcription) now appear as icon buttons in the call's floating toolbar instead of the call article's header toolbar. The meeting agent's tile shows the ink avatar from `@dxos/react-ui-experimental`, moving with the call's audio, instead of the DXOS logo, which stays while the avatar loads or if it cannot load; `@dxos/react-ui-experimental` is now a runtime dependency.
