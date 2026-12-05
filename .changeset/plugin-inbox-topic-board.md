---
'@dxos/plugin-markdown': minor
---

plugin-inbox: a board layout for the mailbox. A toolbar toggle (remembered per mailbox view) shows conversations as horizontally scrolling columns, one per topic, with unsorted conversations leftmost and an empty column last; dragging a conversation onto the empty column starts a topic, onto another column moves it there. Topics are local tags listed in order on the new optional `Mailbox.topics` field, so `#topic` search works on them too; `Topics` is exported as a subpath. `CardTile.Root` in `@dxos/react-ui-card` now takes `draggable`. Arrow keys move between cards across columns. Across `@dxos/react-ui`, an empty `Menu` never opens and `Card.Menu` disables its trigger when it has no items; arrow-key focus groups (`@dxos/react-focus`) scroll the next item to the nearest edge smoothly instead of jumping it to the centre.
