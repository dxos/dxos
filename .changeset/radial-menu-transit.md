---
'@dxos/react-ui-menu': patch
---

`RadialMenu` keeps an open arc while the pointer crosses a sibling slot on its way out to the arc, for `transitDelay` ms (300 by default; 0 closes at once). Resting on the sibling for the delay opens the sibling's arc instead. Each arc level's outline takes its own hue (blue, teal, violet, amber), so nested arcs read apart; the pointed-at item lights in a deeper tone of its arc's hue, and on the inner ring in the focus orange.
