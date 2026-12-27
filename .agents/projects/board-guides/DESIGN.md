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

## Host

Decided (user, 2026-12-20): **stories only for now.** The work lands in `react-ui-board` and is proven with
stories; which plugin or object type hosts the infinite canvas is decided later. Wiring `plugin-board`
(unbounded mode, full surfaces, persisting `tracks` on the ECHO `Board`) is out of scope.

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
   Cost: touches a package with three consumers; 11 `cellRect`/`gridBounds` call sites and the tile-resize snapping assume a uniform `cellSize`.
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
  overrides: Schema.optional(Schema.Record(Schema.String, Schema.Number)), // signed index -> size (rem)
});

export const Tracks = Schema.Struct({ cols: TrackAxis, rows: TrackAxis });
```

Pure functions (px in, px out; rem conversion happens once at the Root, as `cellSize`/`gap` do today):

- `trackSize(axis, index)`
- `trackOffset(axis, index, origin, gap, margin)` — left/top edge of track `index`, measured from the first
  rendered track `origin` (indices are signed, §4). Prefix sum over overrides only (`(index - origin) *
  (size + gap)` plus the sum of `(override - size)` for overridden indices in `[origin, index)`), so it is
  O(#overrides), not O(index).
- `trackIndexAt(axis, offset, origin, gap, margin)` — inverse, for hit-testing a pointer to a cell and for
  snapping a tile resize to whole tracks.
- `axisExtent(axis, origin, count, gap, margin)` — total length of `count` tracks from `origin`.
- `setTrackSize(axis, index, size, { min })` — returns a new axis; removes the override when it equals `size`.

`geometry.ts`'s `cellRect` and `gridBounds` (11 call sites) are rewritten on top of these; their
`cellSize: GridCellSize` parameter becomes `tracks: Tracks` plus `origin`. The tile-resize code in
`BoardCell.tsx` (~lines 177–201: the `magnetize` helper and `w`/`h` rounding from a pixel size against a
uniform `cellSize`) is rewritten on `trackIndexAt`, so a resize snaps to the actual track edges. With no
overrides and origin 0 the output is identical to today's (unit-tested against the current formulas).

Persistence: `BoardLayout` (`components/Board/types.ts`) gains `tracks: Schema.optional(Tracks)`. When absent, the
Root builds `{ cols: { size: cellSize.width }, rows: { size: cellSize.height } }` from the existing
`cellSize` prop, so existing boards are untouched.

### 2. Guides (`Board.Guides`, new component)

- One guide per line between track `i` and `i+1`, rendered in the gutter (hit area = gutter width, min
  8px), `role="separator"`, `aria-orientation`, `aria-valuenow` = track size.
- Only lines within the rendered extent (columns × rows incl. spare) are drawn; guides are hidden in
  overview zoom (< 1) and when `readonly`.
- **Drag semantics: dragging the line after track `i` resizes track `i`; everything after it moves.**
  (Neighbour-trading, as in grid-layout, makes no sense on an unbounded canvas.) Clamped to a minimum
  track size of 3 rem (48px); snaps to whole rem, or to the size of another track on the same axis within
  0.5 rem. _Builder's call:_ snapping to another guide's position is meaningless here, since every later
  guide moves with the drag; matching another track's size is the useful target.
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
- Edge auto-scroll and overscroll only apply to scrolling axes; a locked axis stays at its start. The host picks
  a bound that fits the pane: tracks past the edge of a locked axis are clipped.
- With bounded rows a pushed tile cannot fall back to moving down, so it moves right. When columns and rows are
  both bounded and there is no room, `pushToFit` rejects the drop.

### 4. Growth in both directions

Today the board grows right and down (spare columns/rows past the last occupied edge). Growth left and up
uses **signed coordinates**: `x`/`y` may be negative, and the rendered range on each axis is
`[min(0, minOccupied) - spare, max(0, maxOccupied) + spare]` (with `bounds` as before). Dropping a tile on a leading spare
cell simply stores a negative index; no other tile and no track override is rewritten. When the rendered
origin moves, the scroll position is adjusted by the added extent in the same frame so the view does not
jump.

Why not shift every tile on insert (my call, over 0-based indices): the layout is a shared, CRDT-merged ECHO
object. A change that rewrites every tile's `x`/`y` and every override key merges badly with a concurrent
tile move on another peer; a signed index touches only the moved tile. Older boards already stored signed,
centre-origin coordinates (`normalizeCells`), so the schema accepts them. `getRowCount`/`getColumnCount`
became `rowRange`/`columnRange`, returning half-open `{ start, end }`.

_Builder's calls:_

- **Opt-in:** `Board.Root` gains `growth?: 'end' | 'both'` (default `'end'`), so an unbounded board of an existing
  host does not gain empty columns on the left. An axis with a bound (`columns`, `rows` or `maxRows`) starts at 0,
  and so do the rows in `pack` mode, which compacts tiles up to row 0.
- **The range always includes cell 0 and, with `both`, only extends while mounted.** Moving the outermost tile
  inwards would otherwise remove the cells under the viewport and make the view jump.
- **Tiles are positioned from cell (0,0), not from the first rendered cell.** The columns and rows before it lie in
  the board's leading margin, so growth changes one margin and the scroll offset, and no tile animates.

### 5. Selection

Selection stays tile-based: a set of tile ids.

- Space toggles the focused tile; Shift+Arrow extends the selection to the tile in that direction;
  Cmd/Ctrl+A selects all.
- A click selects the tile alone, Cmd/Ctrl-click toggles it and Shift-click adds it (user, 2026-12-21), with or without
  `keyboard`.
- `Board.Root` takes `selection`, a model from `Hooks.useSelectionModel` (see Refactors §R5). Without it, a tile only
  takes focus.
- **Moving focus does not select:** arrow keys move focus only; Space selects.

### 6. Keyboard navigation

- **Opt-in:** `Board.Root` gains `keyboard?: boolean` (default `false`), so the three existing consumers
  keep today's behaviour until they turn it on. Delete/Backspace additionally requires `onDelete`.
- With `keyboard`, `Board.Viewport` becomes a `useFocusGroup({ axis: 'grid', memorizeCurrent: true })` group, a
  `listbox` of `option` tiles when tiles are selectable. Each `Board.Cell` is a nested group (`unlimited`), so keys
  pressed in its content never reach the board.
- Arrow: focus a tile in the next column or row that has one, past any empty cells: the one in line with the current
  tile, else the nearest. No tile between is skipped for one further on that is in line (user, 2026-12-21). It scrolls into view. The board works this out from its
  cells (`nextTile`), since the focus group's `findNearest` stops up and down at the end of a column, as a kanban needs.
- With no tile ahead at all, an arrow keeps focus and scrolls on until the next empty cell is in view (user,
  2026-12-21), one more cell per press, up to the last spare one (`nextCellScroll`).
- Enter: enter the tile's surface (focus-group "groupper" behaviour) — the surface becomes **active**
  (§7). Escape inside a surface: leave it, focus returns to the tile.
- Escape on a tile: clear selection; Escape during a drag: cancel (existing `dnd:cancel` path).
- Alt+Arrow: move the focused tile one cell via the resolver; Alt+Shift+Arrow: resize it by one cell
  (closes Board's existing `TODO(burdon): Multi-select + keyboard move/resize`).
- Delete/Backspace: `onDelete` for selected tiles (existing callback).
- Bindings live in one table (`keys.ts`) using the mechanism from `react-ui-canvas/src/model/keys.ts`
  (see §R4) so toolbar labels come from the same source.

_Builder's calls:_

- **The group is the Viewport, not the Container**, which may also hold controls that keep their own Tab stops
  (zoom, minimap).
- **One Tab stop.** The backdrop's add buttons, the resize corners and the guides leave the Tab order. Shift+Tab from
  a tile goes to the guide of its last row, then of its last column; Tab comes back.
- **Delete** acts on the selection, or on the focused tile when nothing is selected. The board follows what the host
  then removes, not what it asked for: those tiles leave the selection and focus goes to the nearest tile left, while a
  tile the host keeps stays selected and focused.
- **A board in a tile's content** keeps its own keys and clicks: each board acts only on tiles in its own viewport, so
  the two may use the same ids.
- **Enter** goes to the first control in the tile's content, never to the header's remove button.
- **Selection is drawn as in every other collection** (`dx-focus-item`): the selection colour inside the tile's edge
  and a neutral ring for focus, in place of the accent ring. Never both (user, 2026-12-21): a tile that is selected
  and focused shows the selection colour alone. It applies with and without `keyboard`.
  The neutral is darker (light theme) or lighter (dark) than the neutral border, which is under 3:1 against a tile.

### 7. Surfaces in tiles: input ownership

Document and diagram surfaces both want the wheel and pointer. The rule:

The board scrolls natively (`ScrollArea`) and has no wheel handler, so any scrollable element under the
pointer takes the wheel first. Ownership is therefore decided by **focus**, and enforced by making inactive
content inert:

- **Entered tile = focus is inside its content**, on a board with `keyboard`. The tile carries `data-entered`, which
  keeps its focus edge.
- **Inactive tile** (default): the content is `inert`, so the wheel scrolls the board and a click focuses and selects
  the tile. No layer is needed: the browser gives an inert element's events to the tile behind it.
- **Going in:** a double-click (user, 2026-12-21), or Enter on the focused tile. A single click would open a document
  by accident while arranging tiles. A double-click focuses the control under the pointer and puts a text caret there;
  otherwise focus goes to what the content marks with `data-initial-focus`, then to its first control, then to the
  content itself. The tile's own buttons keep their double-clicks.
- **Entered tile:** the content owns wheel, pointer and keys, and keeps the wheel at the end of its scroll
  (`overscroll-contain`). Escape, or focus leaving, comes back out; an Escape the content acts on (a canvas clearing its
  selection) stays in the content. Focus in a menu the content opened counts as inside, and focus goes back into the
  content when it removes its focused element (a label's editor).
- **How a surface looks follows the same state** (user, 2026-12-21): `useBoardTile().active` is false until the tile is
  entered. A diagram draws as a plain picture until then (the scene editor's `section` role: no grid, no tool bars), and
  as its editor after (`article`).
- Documents scroll inside the tile (fixed tile height); the tile never resizes to content.

### 8. Rendering

Unchanged structure: `Board.Root` (headless, context + Dnd handler) → `Board.Container` (ScrollArea) →
`Board.Viewport` (sized content) → `Board.Backdrop` (drop targets per cell, now variable rects) →
`Board.Cell`s (absolutely positioned from `cellRect`) → new `Board.Guides` layer above the backdrop,
below tiles. Tile position changes animate as today; guide drags do not animate (direct manipulation).

## Refactors (separate small PRs, before or alongside)

- **R1. One edge auto-scroll.** There are three: Board's custom band (`Board.tsx:711`), canvas
  `edgeVelocity` / `useEdgePan` (`react-ui-canvas/src/utils/edge-pan.ts`), and pragmatic
  `autoScrollForElements` in Mosaic and `react-ui-list` `useReorder` (the latter activates for every drag,
  which its docblock records as deliberate). Move a single `edgeVelocity` + `useEdgeScroll(el,
  { axis, isActive })` into `react-ui-dnd`; Board, canvas and list consume it; decide there whether
  `useReorder` keeps global activation.
- **R2. Range selection in `useListSelection`.** Superseded by R5, whose model has `extend` and `select`.
- **R3. Drag preview helper** into `react-ui-dnd` (duplicated in Mosaic `Tile.tsx` and `useReorder`).
- **R4. Key-binding table.** Extract `react-ui-canvas`'s `KeyBinding`/`matchesBinding`/`shortcutLabel`
  (generic over the action type) into `@dxos/react-ui` (or `ui-types`); canvas and Board consume it.
- Deferred (not needed here, recorded for later): split grid-layout's `GridEditor.tsx` into a generic
  layer and the template editor; a shared React-free geometry module (`Point`/`Bounds`/`Rect`, `snap.ts`,
  `hit.ts`) so canvas stops depending on `@dxos/scene` for plain types.
- **R5. One selection model for every container** (user, 2026-12-21). The model, the look and Board are done in #14879.
  - _Today:_ the value is a `ReadonlySet` (Board, `useListSelection`), `string[]` (react-ui `Listbox`, `ProcessTree`,
    table, canvas), `string` (react-ui-list `Listbox`, `OrderedList`) or a tagged object (react-ui-attention). The mode
    is `multi`, `multiple` or `extended`. The callback is `onSelectedChange`, `onValueChange`, `onSelect` or
    `onSelectionChanged`. A plain click in a multi selection adds a tile (`useListSelection`), replaces the selection
    (`extended`) or only focuses (Board with `keyboard`).
  - _Already shared:_ `Focus.ItemBinding`. Masonry and Mosaic take one per item (`itemProps`), and an item without
    `aria-selected` is not selectable. The model builds on it.
  - _Model:_ `useSelectionModel({ mode: 'single' | 'multi', value?, defaultValue?, onSelect? })` returns
    `{ mode, value: ReadonlySet<string>, select, toggle, extend, clear, bind(id) }`. It sits beside
    `Focus.ItemBinding` in `react-ui`, since `Listbox` there needs it and `react-ui-list` depends on `react-ui`.
  - _Containers:_ each takes one optional prop, `selection?: SelectionModel`. Without it, items take focus and nothing
    else; there is no separate mode, value or callback prop.
  - _Gestures:_ a click selects the item alone, Cmd/Ctrl-click toggles it, Shift-click adds it. Moving focus by key does
    not select.
  - _Look:_ focused is grey, selected is orange, never both; one rule in `focus.css` for every `Focus.Item`, which
    replaces `data-focus-click`. Dense rows (lists, trees, tables) keep their fill.
  - _Adapters:_ one for react-ui-attention, so an article and its companions share a selection by context id; one each
    for the table's `SelectionModel` and the canvas's `onSelect(ids)`, whose own engines stay.
  - _Order:_ model and CSS rule with Board; then Masonry and Mosaic; then the lists and trees; then the adapters.

## Testing

- Unit: `tracks.ts` (offsets/inverse round-trip, override removal, insert/remove), `geometry.ts` identical
  output with no overrides and origin 0, signed-range `{ origin, count }` from occupied tiles.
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
- PR sequencing of R1–R4 against the main work.
