---
'@dxos/plugin-markdown': patch
---

plugin-inbox: a topic board column can hold markdown documents as well as mail; `TopicColumn` gains an optional `documents` list, each shown as a card with the document's name and the first lines of its text. Document cards drag between columns like mail, reported through the new `onDocumentMove`; dropping one on the empty column starts a topic.
