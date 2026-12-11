---
'@dxos/ai': minor
'@dxos/plugin-calls': minor
---

The agent's reply in a meeting shows as a toast on every participant's device. In a call, the local participant's tile reads "(You)", a tile has a "Mute for me" button (`CallManager.setSilenced`), and each participant's audio plays through its own element. One identity can put extra participants in a call: `CallsService.joinRoom` takes a `guestName`, `@dxos/plugin-calls/CallGuest` joins as a guest that publishes a media file, and `@dxos/plugin-calls/Call` exports the call's components. The meeting noun routine links documents, projects, drawings and sheets by title, and extracts a transcript line's facts into the space's memory when its `facts` input is set; scripts gain `@dxos/pipeline-rdf` for that. `ScriptedLanguageModel` can script a provider-executed tool call (`providerToolCall`), and where two transcript annotations start at the same place the one that names an object wins.
