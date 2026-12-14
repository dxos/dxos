---
'@dxos/react-ui-virtual': patch
---

Scrolling up from the end of a list whose rows are much taller than estimated reaches the first row. The scroll used to run out below it, leaving the rows above unreachable.
