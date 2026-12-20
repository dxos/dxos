# Board with guides: a grid container with variable tracks — design

Status: draft for review · 2026-12-20

## Intent

A general-purpose grid container whose layout the user shapes by dragging guides. The first use is an
**infinite canvas that grows in both axes and holds document and diagram surfaces**. Vertical and
horizontal guides divide the canvas into cells of different sizes, with one uniform gutter between them;
surfaces sit in cells and are dragged between them; cells are selected and navigated with the keyboard.

The second purpose is consolidation. The repo already has four partial grid containers
(`react-ui-board`, `react-ui-grid-layout`, `react-ui-canvas`'s lattice, Mosaic). This design grows the
closest one instead of adding a fifth.

## Goals

1. Viewport scrolls natively in x, y, or both (configurable).
2. Column and row tracks have individual sizes; one uniform gutter (`gap`) separates them.
3. Guides (the lines between tracks) are draggable with pointer and keyboard.
4. Surfaces (tiles) occupy one or more cells and are dragged between cells, with edge auto-scroll.
5. Single and multi selection.
6. Keyboard: Arrow keys move focus between tiles, Enter enters a surface, Escape leaves it / clears selection.
7. Document and diagram surfaces work inside tiles without fighting the board for wheel and pointer input.

## Non-goals

- **Zoom on the working canvas.** Decided: scroll only. (`react-ui-board` already has a read-only zoomed
  overview, `Board.Zoom` / `Board.Map`; it stays as is and must keep working with variable tracks, but
  nothing new is built for it.)
- Fractional (`fr`) or content-sized (`auto`) tracks. An infinite canvas has no total extent to divide, and
  a track that sizes to its content would fight the guides. Tracks are fixed sizes in rem.
- Nested grids inside a cell (grid-layout's sub-grids).
- Free (non-cell-aligned) placement — that is `react-ui-canvas`.

## Anti-goals

- Any change in behaviour or persisted data for the existing users of `react-ui-board`
  (`plugin-board`, `plugin-finance`, `plugin-studio`). A board with no track overrides must render and
  behave exactly as today.
- A fifth DnD controller or a fourth edge auto-scroll implementation.
- A surface that traps the wheel so the user can't scroll past it.

## Constraints

- Builds on `react-ui-board`; positions stay integer cell coordinates `{x, y, w?, h?}` (`engine.ts`
  `GridPosition`), so the placement engine (`pushToFit`, pack/float, resolvers) is unchanged.
- DnD stays on `@dxos/react-ui-dnd` (`Dnd.Root` + one `DndContainerHandler` per board).
- Focus and selection use the shared primitives: `@dxos/react-focus` `useFocusGroup`, `Focus.ItemBinding`.
- Repo rules: Effect Schema for persisted types, no casts, `workspace:*` deps, a story per new component.

## Approaches considered

1. **Grow `react-ui-board` — chosen.** It already has native scroll with overscroll, growth with spare
   rows/columns, a uniform gap, multi-cell tiles, DnD via `react-ui-dnd`, edge auto-scroll for drag and
   resize, single/multi selection, and an overview zoom. Missing: per-track sizes, guides, keyboard.
   Because positions are cell indices, variable tracks change only the cell→pixel mapping.
   Cost: touches a package with three consumers; ~21 geometry call sites assume a uniform `cellSize`.
2. **New package** composing `react-ui-grid-layout/model`, `react-ui-dnd` and the focus primitives.
   Rejected: re-implements Board's scroll, growth and DnD — the duplication this work is meant to remove.
3. **Extend `react-ui-grid-layout`'s `GridEditor`.** Rejected: a 2,195-line template editor with no
   viewport, no DnD library and no surface concept.

## Design

### 1. Track model (`react-ui-board/src/components/Board/tracks.ts`, new, pure)

The board is unbounded, so tracks are stored **sparsely**: a default size plus overrides by index.

```ts
/** Per-axis track sizes in rem; any index without an override has `size`. */
export const TrackAxis = Schema.Struct({
  size: Schema.Number,                                   // default track size (rem)
  overrides: Schema.optional(Schema.Record(Schema.String, Schema.Number)), // index -> size (rem)
});

export const Tracks = Schema.Struct({ cols: TrackAxis, rows: TrackAxis });
```

Pure functions (px in, px out; rem conversion happens once at the Root, as `cellSize`/`gap` do today):

- `trackSize(axis, index)`
- `trackOffset(axis, index, gap, margin)` — left/top edge of track `index`. Prefix sum over overrides only
  (`index * (size + gap)` plus the sum of `(override - size)` for overridden indices below `index`), so it
  is O(#overrides), not O(index).
- `trackIndexAt(axis, offset, gap, margin)` — inverse, for hit-testing a pointer to a cell.
- `axisExtent(axis, count, gap, margin)` — total length of `count` tracks.
- `setTrackSize(axis, index, size, { min })` — returns a new axis; removes the override when it equals `size`.
- `insertTrack(axis, index)` / `removeTrack(axis, index)` — shift overrides (used with the layout shift below).

`geometry.ts`'s `cellRect` and `gridBounds` are rewritten on top of these, keeping their signatures
except that `cellSize: GridCellSize` becomes `tracks: Tracks`. With no overrides the output is identical to
today's (unit-tested against the current formulas).

Persistence: `BoardLayout` (`types/index.ts`) gains `tracks: Schema.optional(Tracks)`. When absent, the
Root builds `{ cols: { size: cellSize.width }, rows: { size: cellSize.height } }` from the existing
`cellSize` prop, so existing boards are untouched.

### 2. Guides (`Board.Guides`, new component)

- One guide per line between track `i` and `i+1`, rendered in the gutter (hit area = gutter width, min
  8px), `role="separator"`, `aria-orientation`, `aria-valuenow` = track size.
- Only lines within the rendered extent (columns × rows incl. spare) are drawn; guides are hidden in
  overview zoom (< 1) and when `readonly`.
- **Drag semantics: dragging the line after track `i` resizes track `i`; everything after it moves.**
  (Neighbour-trading, as in grid-layout, makes no sense on an unbounded canvas.) Clamped to a minimum
  track size; snaps to rem steps and to other guides' positions within `SNAP_DISTANCE`.
- Pointer drag uses pointer capture (pattern from grid-layout `GuideHandles`, `GridEditor.tsx:1754`) with a
  preview/commit/cancel transaction (grid-layout's `GridDrag`): live preview during the drag, one
  `onTracksChange` on release, Escape restores the original.
- Keyboard on a focused guide: Arrow ±1 rem, Shift+Arrow ±4 rem (repo convention ×10 is too coarse for rem).
- Tiles that span a resized track stretch with it; nothing reflows, because positions are cell indices.
- Guide drags drive the existing edge auto-scroll (as resize does today, via the `resizing` flag).

API: `Board.Root` gains `tracks?: Tracks` and `onTracksChange?: (tracks: Tracks) => void` (controlled, like
`layout`/`onChange`). Without `onTracksChange` the guides are not rendered.

### 3. Viewport scroll axes

`Board.Root` gains `scroll?: 'x' | 'y' | 'both'` (default `'both'`, today's behaviour).

- `'y'`: horizontal extent bounded by `bounds.columns` (required), container `overflow-x: hidden`.
- `'x'`: vertical extent bounded by a new hard `bounds.maxRows`; `overflow-y: hidden`. (`bounds.rows` stays a
  soft minimum, as today.)
- Edge auto-scroll only runs on scrolling axes.

### 4. Growth in both directions

Today the board grows right and down (spare columns/rows past the last occupied edge). Growth left and up
is done by **insertion**: dropping a tile on the leading spare row/column (rendered when `overscroll` is on)
calls a new pure `insertTracks(layout, tracks, axis, index, count)` that shifts every item's `x`/`y` and the
track overrides, then places the tile at the freed index. The scroll position is adjusted by the inserted
extent in the same frame so the view does not jump.

### 5. Selection

Selection stays tile-based (`selected: ReadonlySet<string>`, already in `BoardContext`). Added:

- Space toggles the focused tile; Shift+Arrow extends the selection to the tile in that direction;
  Cmd/Ctrl+A selects all; click and Shift-click unchanged.
- Board's own `toggleSelection` is replaced by `useListSelection` from `react-ui-list`, extended with
  range/extend and select-all (see Refactors §R2), so Board and lists share one selection model.

### 6. Keyboard navigation

- `Board.Container` becomes a `useFocusGroup({ axis: 'grid', memorizeCurrent: true })` group; each
  `Board.Cell` is an item via `Focus.ItemBinding` (`aria-selected`, roving `tabIndex`).
- Arrow: focus the nearest tile in that direction (spatial `findNearest`, correct for mixed sizes and
  spans) and `scrollIntoView({ block: 'nearest', inline: 'nearest' })`.
- Enter: enter the tile's surface (focus-group "groupper" behaviour) — the surface becomes **active**
  (§7). Escape inside a surface: leave it, focus returns to the tile.
- Escape on a tile: clear selection; Escape during a drag: cancel (existing `dnd:cancel` path).
- Alt+Arrow: move the focused tile one cell via the resolver; Alt+Shift+Arrow: resize it by one cell
  (closes Board's existing `TODO(burdon): Multi-select + keyboard move/resize`).
- Delete/Backspace: `onDelete` for selected tiles (existing callback).
- Bindings live in one table (`keys.ts`) using the mechanism from `react-ui-canvas/src/model/keys.ts`
  (see §R4) so toolbar labels come from the same source.

### 7. Surfaces in tiles: input ownership

Document and diagram surfaces both want the wheel and pointer. The rule:

- **Inactive tile** (default): the board owns wheel (scrolls the board) and the tile frame owns pointer
  drag via the existing `DragHandle`. Surface content gets clicks (to activate) but not the wheel.
- **Active tile** (entered with Enter, double-click, or a click in the content): the surface owns wheel,
  pointer and keys; the board ignores events from inside it. Escape or clicking outside deactivates.
- Mechanism: `Board.Cell` sets `data-board-active` on the active tile; Board's wheel handling and
  `react-ui-canvas`'s `useWheel` both consult the same attribute convention it already uses
  (`data-scene-overlay`) — generalised to one exported constant in `@dxos/react-ui` (§R5).
- Documents scroll inside the tile (fixed tile height); the tile never resizes to content.

### 8. Rendering

Unchanged structure: `Board.Root` (headless, context + Dnd handler) → `Board.Container` (ScrollArea) →
`Board.Viewport` (sized content) → `Board.Backdrop` (drop targets per cell, now variable rects) →
`Board.Cell`s (absolutely positioned from `cellRect`) → new `Board.Guides` layer above the backdrop,
below tiles. Tile position changes animate as today; guide drags do not animate (direct manipulation).

## Refactors (separate small PRs, before or alongside)

- **R1. One edge auto-scroll.** There are three: Board's custom band (`Board.tsx:711`), canvas
  `edgeVelocity` / `useEdgePan` (`react-ui-canvas/src/utils/edge-pan.ts`), and pragmatic
  `autoScrollForElements` in Mosaic and `react-ui-list` `useReorder` (the latter unfiltered — it also
  scrolls during Mosaic tile and resize drags, a bug). Move a single `edgeVelocity` + `useEdgeScroll(el,
  { axis, isActive })` into `react-ui-dnd`; Board, canvas and list consume it; fix `useReorder`'s filter.
- **R2. Range selection in `useListSelection`.** Add `extend(id)`/`selectAll()`; Board adopts it.
- **R3. Drag preview helper** into `react-ui-dnd` (duplicated in Mosaic `Tile.tsx` and `useReorder`).
- **R4. Key-binding table.** Extract `react-ui-canvas`'s `KeyBinding`/`matchesBinding`/`shortcutLabel`
  (generic over the action type) into `@dxos/react-ui` (or `ui-types`); canvas and Board consume it.
- **R5. Input-ownership attribute.** One exported constant for "this subtree owns the wheel"
  (`SCENE_OVERLAY_ATTRIBUTE` today) used by canvas and Board.
- Deferred (not needed here, recorded for later): split grid-layout's `GridEditor.tsx` into a generic
  layer and the template editor; a shared React-free geometry module (`Point`/`Bounds`/`Rect`, `snap.ts`,
  `hit.ts`) so canvas stops depending on `@dxos/scene` for plain types.

## Testing

- Unit: `tracks.ts` (offsets/inverse round-trip, override removal, insert/remove), `geometry.ts` identical
  output with no overrides, `insertTracks` shifting items.
- Stories (`react-ui-board`): `Guides` (drag + keyboard), `ScrollAxes` (x / y / both), `Keyboard`
  (navigate, enter/leave, move/resize), `Surfaces` (a markdown document and a canvas diagram in tiles,
  verifying wheel ownership). Each with a `play` test where automatable (guide keyboard nudge, arrow
  navigation, Enter/Escape focus).
- Regression: existing Board stories and `plugin-board` / `plugin-finance` / `plugin-studio` stories
  unchanged with no `tracks`.

## Left to the builder

- Exact snap thresholds and minimum track size (start from grid-layout's `MIN_TRACK_SIZE` = 48px).
- Whether `tracks.ts` imports `snapTo` from `@dxos/react-ui-grid-layout/model` or carries its own
  three-line version (prefer not to add the dependency for one function).
- Guide visual design (follow `composer-ui` tokens; selection is an orange `outline-focus` ring).
- PR sequencing of R1–R5 against the main work.
