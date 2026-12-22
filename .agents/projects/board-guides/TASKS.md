# board-guides — Tasks

_Resume: R5b — `selection` on Masonry and Mosaic (own PR). Uncommitted: none. Last: Phase 5 — diagrams in tiles are pictures until entered, then editable; `Surfaces` story._

Design: [DESIGN.md](DESIGN.md). Package: `packages/ui/react-ui-board`.

## Phase 0: Design

- [x] **Survey** plugin-canvas, react-ui-canvas, react-ui-list, react-ui-grid-layout, react-ui-mosaic, react-ui-dnd, react-ui-board.
- [x] **Pick approach** — grow `react-ui-board`; scroll only, no zoom on the working canvas.
- [x] **Builder check + approval** of DESIGN.md — host is stories only (user, 2026-12-20).

## Phase 1: Tracks (design §1)

- [x] **`tracks.ts`** — sparse `TrackAxis`/`Tracks` schema; `trackSize`, `trackOffset`, `trackIndexAt`, `axisExtent`, `setTrackSize` (signed indices, `origin`); unit tests.
- [x] **Rewrite `cellRect`/`gridBounds` on tracks** — identical output with no overrides (test against current formulas); update the 11 call sites and `BoardCell` resize snapping (`magnetize`, `w`/`h` rounding) via `trackIndexAt`.
- [x] **Persist** — `BoardLayout.tracks` optional; Root derives default from `cellSize`.
- [x] **Story** — `Tracks` (mixed track sizes).

## Phase 2: Guides (design §2)

- [x] **`Board.Guides`** — `BoardGuides.tsx`; separator per line in the gutter; pointer drag previews via Root's `tracksPreview`, commits on release; snaps to whole rem or another track's size; min 3 rem.
- [x] **Keyboard on guides** — Arrow ±1 rem, Shift+Arrow ±4 rem, Escape cancels a drag.
- [x] **`tracks`/`onTracksChange` props**; guides hidden when readonly or zoom < 1; a drag sets `resizing`, so edge auto-scroll runs and the scroll offset feeds the drag.
- [x] **Story + play test** — `Guides`, `GuidesTest` (drag, Escape, arrow nudges).

## Phase 3: Scroll axes and growth (design §3–4)

- [x] **`scroll: 'x' | 'y' | 'both'`** + hard `bounds.maxRows`; auto-scroll on scrolling axes only; pushes go right when the rows are bounded.
- [x] **Signed coordinates** — opt-in `growth: 'both'`; `getRowCount`/`getColumnCount` → `rowRange`/`columnRange` (`{ start, end }`); scroll compensation when the start moves.
- [x] **Stories + play tests** — `Infinite`, `ScrollVertical`, `ScrollHorizontal`; `readonly` and `borders` story args (`ReadonlyTest`).
- [x] **Minimap** — dragging in `Board.Map` scrolls the board; a press outside the outline centers the view there (`MapTest`).
- [x] **Fix on the way** — an upward push into a full column looped forever in `resolveCollisions`.

## Phase 4: Selection and keyboard (design §5–6)

- [x] **`keyboard` prop** (opt-in, default false); Delete also needs `onDelete`; focus does not select.
- [x] **Focus group** — `useFocusGroup({ axis: 'grid' })` on `Board.Viewport` (not Container, whose zoom and map controls keep their own Tab stops); each tile is an `unlimited` group, so its content keeps its own keys.
- [x] **Bindings** (`keys.ts`) — Arrow focus, Shift+Arrow extend, Space toggle, Cmd+A, Enter/Escape, Alt+Arrow move, Alt+Shift+Arrow resize, Delete; Shift+Tab goes to the guides of the tile's row and column.
- [x] **Shared selection** — `selection` prop from `useSelectionModel` (R5); selected tiles take the shared edge.
- [x] **Stories + play tests** — `Keyboard`, `KeyboardTest`, `PointerSelectTest`.
- [ ] **Add a tile by key** — with `keyboard`, the backdrop's add buttons are not Tab stops, so adding needs the pointer or a host control.

## Phase 5: Surfaces (design §7)

- [x] **Active tile** — content is `inert` until a double-click or Enter; Escape or focus leaving comes back out; no canvas option needed.
- [x] **Tile body fills the tile** — the card's rows had stopped applying; removed plugin-finance's workaround.
- [x] **Editable diagrams** — the scene editor in the tile: a plain picture until entered (`useBoardTile`), then its grid and tool bars.
- [x] **Story + play test** — `Surfaces` with a markdown document and two canvas diagrams.
- [ ] **Enter on a canvas** — focuses the first button in its tool bars, not the canvas; `Canvas.Root` could mark its view with `data-initial-focus`, which also changes where a deck pane puts focus.

## Refactors (separate PRs)

- [ ] **R1** — one `edgeVelocity` + `useEdgeScroll` in `react-ui-dnd`; Board, canvas, list consume it; decide whether `useReorder` keeps global activation.
- [x] **R2** — superseded by R5: `extend`/`select` are on the shared model, and `useListSelection` is unchanged.
- [ ] **R3** — drag-preview helper into `react-ui-dnd`.
- [ ] **R4** — key-binding table extracted from `react-ui-canvas/src/model/keys.ts`.
- [x] **R5a** — `Hooks.useSelectionModel`, one focus/selection edge in `focus.css`, Board's `selection` prop; in #14879.
- [ ] **R5b** — `selection` on Masonry and Mosaic (stack, kanban) in place of `itemProps` from `useListSelection`; needs follow-focus for `FeatureKanban`.
- [ ] **R5c** — lists and trees (`Listbox`, `OrderedList`, `Tree`, `ProcessTree`).
- [ ] **R5d** — adapters for react-ui-attention, the table's `SelectionModel` and the canvas.

## Deferred

- [ ] Split grid-layout `GridEditor.tsx` into generic layer + template editor.
- [ ] Shared React-free geometry module (`Point`/`Bounds`/`Rect`, snap, hit) so canvas drops `@dxos/scene` for plain types.
