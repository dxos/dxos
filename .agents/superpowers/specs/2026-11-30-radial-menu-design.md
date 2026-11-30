# Radial menu — design

## Intent

A pie menu for Composer's canvas editors, modelled on [Kando](https://kando.menu/intro/): items sit in a ring around
the pointer, submenus open in place, and selection is by direction, so a practised user flicks a stroke without
looking (a marking menu). First a general primitive; the canvas uses it as its right-click menu behind a switch.

## Goals

- Click and drag-release both select; a centre item goes back (or closes at the root).
- Submenus open at the pointer, with the parent placed in the direction the stroke came from.
- Keyboard: arrows pick by direction, Tab cycles, Enter/Space activate, Escape/Backspace go back.
- Same surface as the list menu (`dx-popup`, `popover-surface`); the pointed-at slice takes the accent (`accent-bg`).

## Non-goals (v1)

- Kando's stroke recognition (pause / sharp-turn detection); hover mode; turbo mode.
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
- **Geometry (builder's call):** angles in degrees, 0 = up, clockwise. Root: `i * 360 / n`. Submenu: `n + 1` slots with
  the parent (back) slot pointing at the previous centre; children follow clockwise. A point picks the nearest slot
  angle (wedge edges at midpoints); inside the dead zone it picks the centre.
- **Parts:** `Root` (state + items), `Trigger` (opens on `contextmenu` at the pointer), `Content` (portalled, fixed
  overlay that captures the pointer while open), `Item` (one slice), `Center` (hovered label / back).
