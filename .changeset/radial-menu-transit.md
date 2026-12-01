---
'@dxos/react-ui-menu': patch
---

`RadialMenu` keeps an open arc while the pointer crosses a sibling slot on its way out to the arc, for `transitDelay` ms (300 by default; 0 closes at once). Resting on the sibling for the delay opens the sibling's arc instead. Each arc level's backdrop is tinted with its own hue (blue, teal, violet, amber) at the popover surface's lightness, so nested arcs read apart.
