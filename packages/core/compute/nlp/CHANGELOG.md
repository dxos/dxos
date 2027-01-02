# @dxos/nlp

## 0.18.0

### Minor Changes

- 7e2aa6f: Kai's reply in a meeting shows as a toast on every participant's device. While you are in the meeting's call, a short cue plays when the agent takes a turn and another when it answers, and the agent's tile reads "Listening" or "Working": a plugin contributes a tile's status through `CallsCapabilities.ParticipantStatus`, and `@dxos/react-ui-audio/sound` exports `createSoundEffect` with the two new effects. In a call, the local participant's tile reads "(You)", a tile has a "Mute for me" button (`CallManager.setSilenced`), and each participant's audio plays through its own element. One identity can put extra participants in a call: `CallsService.joinRoom` takes a `guestName`, `@dxos/plugin-calls/CallGuest` joins as a guest that publishes a media file, or live tracks with `CallGuest.publish`, and `@dxos/plugin-calls/Call` exports the call's components. `ScriptedLanguageModel` can script a provider-executed tool call (`providerToolCall`), and where two transcript annotations start at the same place the one that names an object wins.
  
  `@dxos/nlp/local` exports `parseTextLocal` and `localParser`, a part-of-speech tagger that runs on the device (wink-nlp's English model) and returns the same UPOS `Document` as `parseText`, without a model request. It is an entry of its own so that consumers of `@dxos/nlp` do not bundle the model. Scripts may import `@dxos/nlp/local` and `@dxos/pipeline-rdf`, in the app and on EDGE. The meeting noun routine links documents, projects, drawings and sheets by title, extracts a transcript line's facts into the space's memory when its `facts` input is set, and takes a capitalized word as a name only when the tagger calls it a proper noun or it is written in capitals, so a greeting such as "Hello" is no longer linked to a person whose name it resembles.
  
  `@dxos/plugin-meeting` exports `ParticipantControl` and `MeetingSession`, which start and stop a meeting's participant process and find its session from outside the plugin.

### Patch Changes

- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [38ced3f]
- Updated dependencies [c0626bd]
- Updated dependencies [2464771]
- Updated dependencies [7e2aa6f]
- Updated dependencies [acb123f]
  - @dxos/ai@0.18.0

## 0.17.0

### Patch Changes

- Updated dependencies [2ffc301]
- Updated dependencies [498840b]
- Updated dependencies [6ba7a88]
- Updated dependencies [d159a7d]
  - @dxos/ai@0.17.0

## 0.16.0

### Patch Changes

- @dxos/ai@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [cd70a43]
  - @dxos/ai@0.15.0

## 0.14.0

### Patch Changes

- @dxos/ai@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [c6922ce]
- Updated dependencies [1b2e9f3]
- Updated dependencies [5a27d5c]
- Updated dependencies [3e73e53]
- Updated dependencies [246ee3c]
  - @dxos/ai@0.13.0

## 0.12.0

### Minor Changes

- 32468c3: Lingo: a plugin for reading in a language you are learning — word lists, a Leitner flashcard drill,
  and a reading companion that translates a passage and reveals its structure inline.

  `@dxos/nlp` gains `Segment`/`Segmentation` and a hierarchical aligner: one cheap-model call returns
  nested regions quoted verbatim and character offsets are computed deterministically from those
  quotes.

  A magazine Post is now readable through `TextContent`, so the reading companion (and any other
  text consumer) reaches it without knowing the type exists. An unbound mailbox no longer lists system
  folders it cannot fill, and its Analyze action waits for the first completed sync. The flat-deck
  companion's open state is now deck-wide rather than per plank.

### Patch Changes

- Updated dependencies [8363f12]
- Updated dependencies [a7f4329]
- Updated dependencies [155ca6f]
- Updated dependencies [24cbdff]
- Updated dependencies [c50f666]
- Updated dependencies [a7f4329]
- Updated dependencies [9477170]
- Updated dependencies [0524d38]
- Updated dependencies [212361b]
- Updated dependencies [b2d5bb2]
- Updated dependencies [49aee6c]
- Updated dependencies [b63506b]
- Updated dependencies [88e3ebd]
- Updated dependencies [a7f4329]
- Updated dependencies [3e02201]
- Updated dependencies [7b49616]
- Updated dependencies [4aa6a33]
- Updated dependencies [9ffccd5]
- Updated dependencies [578b543]
- Updated dependencies [e426625]
- Updated dependencies [3d23fd7]
  - @dxos/ai@0.12.0

## 0.11.1

### Patch Changes

- @dxos/ai@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [bdf9f68]
  - @dxos/ai@0.11.0
