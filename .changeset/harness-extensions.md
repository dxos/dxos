---
'@dxos/assistant': minor
'@dxos/plugin-assistant': minor
'@dxos/react-ui-assistant': patch
---

Plugins can add behaviour around an agent's turns with `AssistantCapabilities.HarnessExtension`, built for each chat. Breaking: `Extension.restate` is a function of the reason and is also asked when a turn begins; it answers with texts to keep in view, none to withdraw them, or `undefined` to leave them. A long chat that is summarized with steps on no longer fails to record its prompt. A note of an extension is shown in the chat under the extension's name, without the tag the model reads.
