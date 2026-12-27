---
'@dxos/ui-editor': patch
---

An object link's chip in text leads with the linked object's icon: `objectLinks` takes a `resolve` option, and `createObjectLinkResolver(db)` answers it with the icon `Obj.getIcon` gives for the object. The chat prompt, the chat thread, Markdown documents and outlines pass it; a chip whose object is not loaded or has no icon shows the label alone. `AnchorWidget`'s label resolver now returns `{ label?, icon? }` instead of a string.
