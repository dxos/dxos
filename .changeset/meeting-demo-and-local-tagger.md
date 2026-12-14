---
'@dxos/ai': minor
'@dxos/nlp': minor
'@dxos/plugin-calls': minor
'@dxos/plugin-meeting': minor
---

Kai's reply in a meeting shows as a toast on every participant's device. While you are in the meeting's call, a short cue plays when the agent takes a turn and another when it answers, and the agent's tile reads "Listening" or "Working": a plugin contributes a tile's status through `CallsCapabilities.ParticipantStatus`, and `@dxos/react-ui-audio/sound` exports `createSoundEffect` with the two new effects. In a call, the local participant's tile reads "(You)", a tile has a "Mute for me" button (`CallManager.setSilenced`), and each participant's audio plays through its own element. One identity can put extra participants in a call: `CallsService.joinRoom` takes a `guestName`, `@dxos/plugin-calls/CallGuest` joins as a guest that publishes a media file, or live tracks with `CallGuest.publish`, and `@dxos/plugin-calls/Call` exports the call's components. `ScriptedLanguageModel` can script a provider-executed tool call (`providerToolCall`), and where two transcript annotations start at the same place the one that names an object wins.

`@dxos/nlp/local` exports `parseTextLocal` and `localParser`, a part-of-speech tagger that runs on the device (wink-nlp's English model) and returns the same UPOS `Document` as `parseText`, without a model request. It is an entry of its own so that consumers of `@dxos/nlp` do not bundle the model. Scripts may import `@dxos/nlp/local` and `@dxos/pipeline-rdf`, in the app and on EDGE. The meeting noun routine links documents, projects, drawings and sheets by title, extracts a transcript line's facts into the space's memory when its `facts` input is set, and takes a capitalized word as a name only when the tagger calls it a proper noun or it is written in capitals, so a greeting such as "Hello" is no longer linked to a person whose name it resembles.

`@dxos/plugin-meeting` exports `ParticipantControl` and `MeetingSession`, which start and stop a meeting's participant process and find its session from outside the plugin.
