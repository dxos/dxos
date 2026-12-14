---
'@dxos/react-ui-menu': minor
'@dxos/react-ui-canvas-editor': minor
'@dxos/plugin-canvas': minor
---

`@dxos/react-ui-menu` exports `RadialMenu`, a pie menu modelled on Kando: items sit in a ring around the pointer, submenus open in place, and a click or a held stroke released over a slice selects an item by direction; a click past the ring cancels it, and the arrow keys step round the ring. With `submenuLayout: 'arc'`, submenus open on hover as arcs beyond their slice, any number deep; `size` is `sm` (default), `md` or `lg`; an item's optional `angle` fixes its direction in the ring, so the rest stay put when items come and go; the backdrop is opaque and outlined by default (`surface: 'translucent'` shows the surface through). `CanvasEditor.Root` takes `contextMenu: 'radial'`, and with `CanvasEditor.RadialMenu` composed inside it the 2D canvas opens the radial menu on right-click instead of the list menu, with submenus as arcs and a pressed link end's markers as a Start/End submenu (a dimension's `menuLead`). plugin-canvas uses the radial menu by default; its Context menu setting switches back to the list.
