# board-guides — Tasks

_Resume: get the design approved (builder check pending), then start Phase 1. Uncommitted: project files. Last: design drafted._

Design: [DESIGN.md](DESIGN.md). Package: `packages/ui/react-ui-board`.

## Phase 0: Design

- [x] **Survey** plugin-canvas, react-ui-canvas, react-ui-list, react-ui-grid-layout, react-ui-mosaic, react-ui-dnd, react-ui-board.
- [x] **Pick approach** — grow `react-ui-board`; scroll only, no zoom on the working canvas.
- [ ] **Builder check + approval** of DESIGN.md.

## Phase 1: Tracks (design §1)

- [ ] **`tracks.ts`** — sparse `TrackAxis`/`Tracks` schema; `trackSize`, `trackOffset`, `trackIndexAt`, `axisExtent`, `setTrackSize`, `insertTrack`, `removeTrack`; unit tests.
- [ ] **Rewrite `cellRect`/`gridBounds` on tracks** — identical output with no overrides (test against current formulas); update the ~21 call sites.
- [ ] **Persist** — `BoardLayout.tracks` optional; Root derives default from `cellSize`.
- [ ] **Story** — board with mixed track sizes.

## Phase 2: Guides (design §2)

- [ ] **`Board.Guides`** — separator per line in the gutter; pointer drag with preview/commit/cancel; snap; min size.
- [ ] **Keyboard on guides** — Arrow ±1 rem, Shift+Arrow ±4 rem, Escape cancels.
- [ ] **`tracks`/`onTracksChange` props**; guides hidden when readonly or zoom < 1; drive edge auto-scroll.
- [ ] **Story + play test** — `Guides`.

## Phase 3: Scroll axes and growth (design §3–4)

- [ ] **`scroll: 'x' | 'y' | 'both'`** + hard `bounds.maxRows`; auto-scroll on scrolling axes only.
- [ ] **`insertTracks`** — grow left/up by inserting tracks, shifting items and overrides; scroll compensation.
- [ ] **Story** — `ScrollAxes`.

## Phase 4: Selection and keyboard (design §5–6)

- [ ] **Focus group** — `useFocusGroup({ axis: 'grid' })` on Container, `Focus.ItemBinding` on cells; scrollIntoView on focus.
- [ ] **Bindings** — Arrow focus, Shift+Arrow extend, Space toggle, Cmd+A, Enter/Escape, Alt+Arrow move, Alt+Shift+Arrow resize, Delete.
- [ ] **Adopt `useListSelection`** (after R2).
- [ ] **Story + play test** — `Keyboard`.

## Phase 5: Surfaces (design §7)

- [ ] **Active tile** — `data-board-active`; wheel/pointer ownership rule; Escape/click-outside deactivates.
- [ ] **Story** — `Surfaces` with a markdown document and a canvas diagram.

## Refactors (separate PRs)

- [ ] **R1** — one `edgeVelocity` + `useEdgeScroll` in `react-ui-dnd`; Board, canvas, list consume it; fix `useReorder`'s unfiltered auto-scroll.
- [ ] **R2** — `useListSelection` `extend`/`selectAll`.
- [ ] **R3** — drag-preview helper into `react-ui-dnd`.
- [ ] **R4** — key-binding table extracted from `react-ui-canvas/src/model/keys.ts`.
- [ ] **R5** — one exported wheel-ownership attribute.

## Deferred

- [ ] Split grid-layout `GridEditor.tsx` into generic layer + template editor.
- [ ] Shared React-free geometry module (`Point`/`Bounds`/`Rect`, snap, hit) so canvas drops `@dxos/scene` for plain types.
