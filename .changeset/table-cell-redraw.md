---
'@dxos/react-ui-grid-layout': patch
'@dxos/react-ui-editor': patch
---

A selection change in a fitted `GridEditor` draws again only the cells it selects or deselects, and a `TableEditor` cell is drawn again only when its own text, alignment or block changes, so a large table stays responsive as it is edited.
