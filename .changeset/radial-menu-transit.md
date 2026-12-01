---
'@dxos/react-ui-menu': patch
---

`RadialMenu` keeps an open arc while the pointer crosses a sibling slot on its way out to the arc, for `transitDelay` ms (300 by default; 0 closes at once). Resting on the sibling for the delay opens the sibling's arc instead. Each ring level's backdrop is a step further off the canvas than the one inside it, so nested arcs read apart.
