---
'@dxos/plugin-brain': minor
'@dxos/echo-memory-sqlite': patch
---

Chats have a Pipeline tab next to Facts, with a diagram of what reading the chat did and a Stats view. It shows how many messages were read, the model calls and their cost, and the people, organizations and places found, with those linked to a contact marked. Importing facts together with the record of the run that found them now also wakes the subscriptions those facts match. `Scene2DView` takes `fitZoom` and `locked`, arrow captions in a canvas first drawn in a hidden tab keep their backdrop, and a message's toolbar waits 200 ms before it appears. Names of the space's contacts in a chat's messages are now links with a hover card, once a fact about them was read from the chat; a plugin supplies them through `ThreadCapabilities.NamedObjects`. In the fact viewer, cells are left-aligned and each noun's icon has its own column. The browser extension now learns of a page action from a plugin that starts after Composer has opened. The arrow in the scroll-down button of streamed text is centred.
