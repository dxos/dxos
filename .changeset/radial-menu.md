---
'@dxos/react-ui-menu': minor
---

`@dxos/react-ui-menu` exports `RadialMenu`, a pie menu modelled on Kando: items sit in a ring around the pointer, submenus open in place, and a click or a held stroke released over a slice selects an item by direction; the arrow keys step round the ring. With `submenuLayout: 'arc'`, submenus open on hover as arcs beyond their slice, any number deep. `CanvasEditor.Root` takes `contextMenu: 'radial'`, and with `CanvasEditor.RadialMenu` composed inside it the 2D canvas opens the radial menu on right-click instead of the list menu, with submenus as arcs.
