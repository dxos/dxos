# board-guides — Tasks

_Resume: Phase 4 (selection and keyboard). Uncommitted: none. Last: Phase 3 — scroll axes, growth in both directions (draft PR #14879)._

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

- [ ] **`keyboard` prop** (opt-in, default false); Delete also needs `onDelete`; focus does not select.
- [ ] **Focus group** — `useFocusGroup({ axis: 'grid' })` on Container, `Focus.ItemBinding` on cells; scrollIntoView on focus.
- [ ] **Bindings** — Arrow focus, Shift+Arrow extend, Space toggle, Cmd+A, Enter/Escape, Alt+Arrow move, Alt+Shift+Arrow resize, Delete.
- [ ] **Adopt `useListSelection`** (after R2).
- [ ] **Story + play test** — `Keyboard`.

## Phase 5: Surfaces (design §7)

- [ ] **Active tile** — active = focus within; inactive content `inert` under an activation layer; Escape/focus-out deactivates; canvas surfaces use `useWheel({ focusRequired: true })`.
- [ ] **Story** — `Surfaces` with a markdown document and a canvas diagram.

## Refactors (separate PRs)

- [ ] **R1** — one `edgeVelocity` + `useEdgeScroll` in `react-ui-dnd`; Board, canvas, list consume it; decide whether `useReorder` keeps global activation.
- [ ] **R2** — `useListSelection` `extend`/`selectAll`.
- [ ] **R3** — drag-preview helper into `react-ui-dnd`.
- [ ] **R4** — key-binding table extracted from `react-ui-canvas/src/model/keys.ts`.

## Deferred

- [ ] Split grid-layout `GridEditor.tsx` into generic layer + template editor.
- [ ] Shared React-free geometry module (`Point`/`Bounds`/`Rect`, snap, hit) so canvas drops `@dxos/scene` for plain types.
