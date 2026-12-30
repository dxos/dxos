---
'@dxos/assistant': patch
'@dxos/plugin-assistant': patch
---

A chat picks up an attached object or skill that arrives after it was attached, and keeps a skill off that was removed under another form of its URI. The connector switches in a chat's add menu stay disabled until the saved choices are read. A change to a chat's connectors, skills or objects that cannot be saved is undone and reported, and a message sent behind it is held back until it is sent again.
