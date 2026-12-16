---
'@dxos/react-ui-menu': patch
---

`RadialMenu` keeps an open arc while the pointer crosses a sibling slot on its way out to the arc, for `transitDelay` ms (300 by default; 0 closes at once). Resting on the sibling for the delay opens the sibling's arc instead. Each ring level's outline takes its own hue (the focus orange for the inner ring, then blue, teal, violet, amber for the arcs), so nested arcs read apart; the pointed-at item lights in a deeper tone of its ring's hue, a submenu item's port sits on the middle of its ring's outline in the colour of the ring it opens, and an open arc is joined to that port by a line that ends on the arc's outline; the lit item drops its grey ring, and the inner ring no longer fills the pointed-at wedge.
