---
'@dxos/react-ui': patch
---

Typography placed directly in a `Field`, outside its header, now keeps the body text colour instead of the subdued label colour, so read-only values in static form rows (and cards built from `Field`) read as values rather than as a second label. A direct `Label` keeps the subdued colour.
