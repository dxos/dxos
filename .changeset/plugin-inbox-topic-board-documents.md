---
'@dxos/react-ui-mosaic': patch
'@dxos/plugin-inbox': minor
---

plugin-inbox: a topic board column can hold markdown documents as well as mail; `TopicColumn` gains an optional `documents` list, each shown as a card with the document's name and the first lines of its text. Document cards drag between columns like mail, reported through the new `onDocumentMove`; dropping one on the empty column starts a topic. With the new `onDocumentChange`, a document card's menu offers Edit, which swaps its text for a markdown editor on a draft; Save (or Mod-Enter) hands the draft back, Cancel (or Escape) discards it.

A `Mosaic.Tile` whose `draggable` prop turns false now stops being a drag source and drop target, instead of keeping the registration it made while draggable, and clears any drag or drop-target state it held.
