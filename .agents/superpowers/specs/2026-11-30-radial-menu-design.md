# Radial menu — design

## Intent

A pie menu for Composer's canvas editors, modelled on [Kando](https://kando.menu/intro/): items sit in a ring around
the pointer, submenus open in place, and selection is by direction, so a practised user flicks a stroke without
looking (a marking menu). First a general primitive; the canvas uses it as its right-click menu behind a switch.

## Goals

- Click and drag-release both select; a centre item goes back (or closes at the root).
- Submenus replace the ring in place, around the same centre; the centre is the way back (user).
- Or, with `submenuLayout: 'arc'`, submenus open on hover as arcs beyond their slice, any number deep (user); the canvas
  uses this layout, the primitive defaults to `replace`.
- Keyboard: Right/Down step clockwise and Left/Up anticlockwise (as do Tab/Shift+Tab), skipping disabled items; Enter/Space activate, Escape/Backspace go back.
- Same surface as the list menu (`dx-popup`, `popover-surface`); the pointed-at slice takes the accent (`accent-bg`).

## Non-goals (v1)

- Kando's stroke recognition (pause / sharp-turn detection); turbo mode.
- A `useMenuActions` adapter — the primitive takes plain items first.
- Replacing the list context menu.

## Approaches

1. **Fixed-stroke marking (picked by the user).** While the button is held, crossing a fixed radius
   (`deadZone + strokeLength`, 40 + 60 px) over a submenu slice opens it at the pointer; release selects. No timing, so
   behaviour is the same for slow and fast users and the maths is unit-testable.
2. Kando recognition: submenus open where the stroke pauses (100 ms) or turns (≥ 20°). Shorter strokes, but timing
   dependent and needs fake-timer tests. Can be added later behind the same `commit` step.

## Decisions

- **Package:** `@dxos/react-ui-menu`, as `RadialMenu` (namespace export), beside `ActionMenu` (user).
- **Item model:** plain `RadialMenu.ItemData` tree (`id`, `label`, `icon`, `disabled`, `items`) on `Root` (user: prototype
  a general menu first).
- **Canvas switch:** a separate part the host composes instead of `SceneEditor.ContextMenu`; the CanvasEditor story gets a
  `contextMenu: 'list' | 'radial'` arg (user). `SceneEditor.tsx` is untouched (another session owns it).
- **Gestures:** fixed stroke (user). Leaves select on release, not on crossing, so a stroke can still be corrected
  (builder's call).
- **Geometry (builder's call):** angles in degrees, 0 = up, clockwise; every ring, root or submenu, has `n` slots at
  `i * 360 / n` around the same centre. A point picks the nearest slot angle (wedge edges at midpoints); inside the dead
  zone it picks the centre (back, or close at the root).
- **Anchored submenus (user):** a submenu does not move the ring. After a stroke opens one, the pointer is already out
  on the ring, so it points at nothing until it moves 15 px, a release there leaves the submenu open, and another
  submenu commits only a stroke length (60 px) further on.
- **Parts:** `Root` (state + items), `Trigger` (opens on `contextmenu` at the pointer), `Content` (portalled, fixed
  overlay that captures the pointer while open), `Item` (one slice), `Center` (hovered label / back).
- **Arc layout (user: any depth, fixed spacing, keyboard steps out, a `Root` setting).** Hovering a submenu slice opens
  its items on an arc one `ringGap` (60 px) further out, centred on the slice, `arcSpacing` (55 px) apart along the arc
  however far out it sits. An arc answers from halfway between it and the ring inside it, outwards, within its span
  (its items plus half a step each end); elsewhere the ring inside answers, so the arc stays open while the pointer is
  in its parent's wedge or over the arc. Enter on a submenu slice steps out onto its arc, the arrows move along an arc
  and stop at its ends, Escape steps back in. Builder's calls: a click on a submenu slice still replaces the ring, hover
  opens arcs with or without a held button, and the arc layout has no stroke commit.
- **Transit delay (user):** a pointer cutting diagonally from a submenu slice to its arc's far end crosses a sibling
  slice; the open arcs hold for `transitDelay` (300 ms by default, tuned in the `Transit` story) while it does, and a
  pointer still resting on the sibling then opens the sibling's arc. Builder's call: the centre and the keyboard close
  arcs at once.
- **Ring colours (user):** the backdrop is the popover surface throughout; each ring level's outline takes its own hue,
  the focus orange for the inner ring and blue, teal, violet, amber (then round again; oklch 0.65 / 0.12) for the arcs,
  so nested arcs read apart. The pointed-at item and an open submenu's ring light in a deeper tone of the level's hue
  (`--color-focus` on the inner ring, oklch 0.55 / 0.16 beyond it); a submenu item's port sits on the middle of its ring's
  outline in the colour of the ring it opens, and an open arc is joined to that port by a line across the gap that
  ends on the arc's inner outline, with no port at that end; the lit item drops the popup's grey ring; the inner ring does not fill the
  pointed-at wedge.
  Tinting the backdrops instead, by a lightness step or a hue per level, was tried first.
- **Cancel (user):** a click past the outermost band (`band`, 30 px beyond a ring's items) closes the menu without
  selecting; a held stroke still picks by direction however far it goes.
- **Link ends (user):** right-clicking a link end puts its markers first in the ring as a Start/End submenu, the current
  one checked. The dimension offers them as data (`Dimension.menuLead`), alongside the list menu's `MenuLead` component.
- **plugin-canvas setting (user):** Context menu, Radial (default) or List.
- **Sizes (user):** `size: 'sm' | 'md' | 'lg'`, `sm` by default. `sm`: 32 px items, ring 56 px, a 68 px centre disc,
  arcs 48 px apart, items 38 px apart. `md`: 40 px items, ring 76 px, a 96 px disc. `lg`: 48 px items, ring 94 px, a
  120 px disc. `geometry` still overrides any of them.
- **Spacing and shape (user):** the centre disc is large enough for a two-line label, with only a small gap (6 px
  sm, 8 px md, 10 px lg) to the inner ring's items; arcs are round-capped bands, so their ends follow the contours of their end items, and
  an arc item's highlight is a disc of the band's depth.
- **Surface (user):** the backdrop is `solid` by default, opaque with a 2 px separator outline round the ring and its
  arcs as one shape and a drop shadow, so it reads over a busy canvas; `translucent` keeps the see-through backdrop.
- **Ring gap (user):** consecutive rings leave an 8 px gap between their bands; a pointer in that gap belongs to the
  inner ring, unless an arc further out lies in that direction.
- **Fixed angles (user):** `ItemData.angle` fixes an item's direction in the inner ring; items without one fill the
  gaps between fixed ones in list order, and with none fixed the ring stays even. `react-ui-menu` sets no slot count.
  The canvas gives its eight entries 40° steps from the top (Undo at 12 o'clock) and a link end's Start/End lead the
  last slot, 320°, so no command moves when the lead appears (story `FixedAngles`). A free slot lights and selects
  nothing: a slot's span reaches at most half an even step towards each neighbour.
