# Audit 2: mosaic, dnd, masonry, board, card, grid-layout, gameboard, dashboard

Paths below are relative to `packages/`; bare paths in a section are relative to the package's `src/`.

How counted: consumers = files matching `git grep -lE` for the named import or JSX usage in `*.ts`/`*.tsx`, less `*.stories.*`, `*.test.*` and the owning package. LOC = `wc -l` of `.ts/.tsx` in the component dir, less stories and tests. Source was read; nothing was built or run, so every hazard below is from reading, not reproduction.

## 0. The Mosaic contract

Three layers, two packages:

| Layer | Where | Owns |
| --- | --- | --- |
| `Dnd.Root` (headless, no DOM) | `ui/react-ui-dnd/src/dnd/Root.tsx:48` | the one `monitorForElements` (:122, `canMonitor`: `data.type === 'tile'`), a map of container id to handler (:49), the `dragging` state (:50) |
| `Mosaic.Container` | `ui/react-ui-mosaic/src/components/Mosaic/Container.tsx:90` | registers the handler (:153-157), is a drop target (:196), edge autoscroll (:249), current item (:137-142), scroll registration |
| `Mosaic.Tile` / `Mosaic.Placeholder` | `Tile.tsx:95`, `Placeholder.tsx:46` | drag source plus drop target; the drop target for a gap |

`DndContainerHandler` (`ui/react-ui-dnd/src/dnd/types.ts:60`) is what a host writes:

    { id; payload?; canDrop?({source}); onDrag?({source, position}); onDrop?({source, target?}); onTake?({source}, cb); onCancel?() }

- `resolveDrop` (`ui/react-ui-dnd/src/dnd/resolve-drop.ts:18`): same handler: `target.onDrop({source, target})`. Different handlers: `source.onTake({source}, cb)`, and `cb(object)` runs `target.onDrop`. The source is asked first, but removes its item only once the target's `onDrop` has returned `true`. (Before the fixes on this branch the source removed it at once.)
- Payloads (`types.ts`): `DndTileData {type:'tile', containerId, id, data, location, bounds?}` :27; `DndPlaceholderData {type:'placeholder', containerId, location}` :39; `DndContainerData {type:'container', id}` :48. `DndLocation = string | number` :12. In a stack a location is numeric: tiles 1, 2, 3; gaps 0.5, 1.5. In `react-ui-board` it is `{x, y}`.
- With no `eventHandler` a container gets an id-only handler (`Container.tsx:113-119`), which has no `canDrop`, so it rejects every drop.
- The container does not compute or commit order. It reports source and target; the host turns the target into an index and mutates its own data.

### Who computes and who commits order

Every host re-derives an index from `target`. Seven derivations of the same thing:

| Host | Index from a tile target | Commit |
| --- | --- | --- |
| `useEventHandlerAdapter` (`ui/react-ui-mosaic/src/hooks/useEventHandlerAdapter.ts:86-96`), used by `DefaultBoardColumn` and Pipeline columns | id looked up in the current list, +1 | splice through host `onChange(mutator)`, else directly on `items` |
| Kanban cards (`plugins/plugin-kanban/src/hooks/useKanbanItemEventHandler.ts`) | id lookup; always "bottom" for a tile | rewrites the whole `kanban.arrangement`, sets the pivot field |
| Kanban columns (`plugins/plugin-kanban/src/hooks/useKanbanColumnEventHandler.ts`) | id lookup, +1 | projection field options and `arrangement.order` |
| Notebook (`plugins/plugin-script/src/components/NotebookStack/NotebookStack.tsx:63`) | **`target.location`** | `arrayMove` in `Obj.update` |
| Collection stack (`plugins/plugin-stack/src/containers/StackArticle/StackArticle.tsx:57`) | **`target.location`** | `arrayMove` in `Obj.update` |
| Topic columns (`plugins/plugin-inbox/src/components/TopicBoard/TopicBoard.tsx:241`) | id lookup, +1, less the fixed first column | `onColumnMove(id, index)` |
| Chat columns (`plugins/plugin-assistant/src/components/ChatPlane/ChatPlane.tsx:427`) | ignores the target; uses the open gap (`activeLocation`) | `onMove(id, index)` |

Two more handlers move between groups without an index: `plugins/plugin-code/src/components/FeatureKanban/FeatureKanban.tsx:112` (status) and `TopicBoard.tsx:306` (membership).

### Every distinct drag implementation (repo-wide)

| # | Implementation | Mechanism | Payload | Order: computes / commits |
| --- | --- | --- | --- | --- |
| 1 | Mosaic stacks and kanban | pragmatic via `Dnd.Root` | `DndTileData`, `DndPlaceholderData`, `DndContainerData` | host handler or adapter / host |
| 2 | `react-ui-board` tiles (`ui/react-ui-board/src/components/Board/BoardCell.tsx:132`) | pragmatic via `Dnd.Root` | `DndTileData`, location `{x, y}`; one placeholder target per backdrop cell (`Board.tsx:1309`) | `DropResolver` engine / host `onChange(layout)` |
| 3 | `react-ui-board` corner resize (`BoardCell.tsx:205`) | its own pragmatic `draggable` | empty | engine / host |
| 4 | `ResizeHandle` (`ui/react-ui-dnd/src/components/ResizeHandle.tsx:70`) | pragmatic `draggable` | empty | n/a |
| 5 | Gameboard (`ui/react-ui-gameboard/src/components/Gameboard/`) | own `monitorForElements`, no `canMonitor` | `{piece}`; square `{location:[row, col]}` | `model.isValidMove` / host `onDrop` |
| 6 | `GridEditor` draw, move, guides, 8-way resize | pointer capture | none (refs) | `grid/grid.ts` / editor `onChange` |
| 7 | `BoardGuides` track resize (`ui/react-ui-board/src/components/Board/BoardGuides.tsx:133`), `Board.Map` (`Board.tsx:1392`) | pointer capture | none | host |
| 8 | `useReorder` (`ui/react-ui-list/src/hooks/useReorder.ts:165,236,295`) | own pragmatic monitor, closest-edge | tagged with list id plus `getInitialData` | out of scope here |
| 9 | `Tree` (`ui/react-ui-list/src/components/Tree/Tree.tsx:643,1113,1145`) and `NavTreeContainer` (`plugins/plugin-navtree/src/containers/NavTreeContainer/NavTreeContainer.tsx:260`) | pragmatic, tree-item instructions | tree data checked by `isTreeDataFor` | out of scope |
| 10 | `L0Menu` (`plugins/plugin-navtree/src/components/Sidebar/L0Menu.tsx:181,203`) | pragmatic | `{id, type: 'l0Item'}` | out of scope |
| 11 | Canvas tools (`ui/react-ui-canvas-editor/src/components/panels/ToolsPanel/ToolsPanel.tsx:409`) to `useNodeDrop` (`ui/react-ui-canvas/src/hooks/canvas/useNodeDrop.ts:58`) | pragmatic | checked by `nodeDragType` | creation, not order |
| 12 | lit-grid column resize (`ui/lit-grid/src/dx-grid-axis-resize-handle.ts:61`) | pragmatic `draggable` | not checked | n/a |

## 1. Containers

### Mosaic.Stack — @dxos/react-ui-mosaic
- file: `ui/react-ui-mosaic/src/components/Mosaic/Stack.tsx:98`; LOC 1,798 for the whole `Mosaic` dir (Stack.tsx 484)
- status: live
- consumers: 13 files: ChatPlane (assistant), Matrix and DeckViewport (deck), ConversationStack and SubscriptionsArticle (inbox), Home and NavBranch (mobile), ReviewPanel (projects), NotebookStack (script), CollectionArticle and ObjectCardStack (space), StackArticle (stack), OfferStack (trip). Also Mosaic `Board` and `Board.Column` inside the package.
- data in: `items?: readonly TData[]`, `getId`, `Tile: FC<MosaicTileProps>`
- A1 collection model: plain array plus `getId`
- A4 scroll: `scrollToId` by querySelector and native `scrollIntoView` (:148-158); edge autoscroll in `Container.tsx:249` (pragmatic, `maxScrollSpeed: 'fast'`, tile drags only)
- A6 nav: none built in; the host wraps `Focus.Group`; `reorderOnEnter` on Tile
- A7 current: `currentId` / `onCurrentChange` on the Container (`Container.tsx:137-142`), shown as `aria-current` (`Tile.tsx:356`)
- A8 selection: caller-owned; the Container takes `itemProps(id) => Focus.ItemBinding`, applied by `Focus.bindItem` (`Tile.tsx:122`), shown as `aria-selected` (:357)
- A11 DnD: pragmatic; `DndTileData` (`Tile.tsx:203`), closest edge (:264), gap targets (`Placeholder.tsx`)
- A12 ordering: host computes and commits (section 0); the stack only hides the dragged item (`useVisibleItems`, :124) and opens gaps
- A13 cross-container: `onTake` then `onDrop`
- A16 item rendering: `Tile` component prop
- A17 resize: `size` / `onSizeChange` / `minSize` / `maxSize` on Tile (`Tile.tsx:146-164`), `Mosaic.ResizeHandle` (`ResizeHandle.tsx:35`); only DeckViewport uses the handle
- A19 layout: linear, orientation from the Container
- A20 ARIA: list/listitem, or listbox/option when items carry a selection (:172, `Tile.tsx:355`)
- absent: A2 (caller passes an array), A3, A5, A9, A10, A14, A15, A18, A21, A22, A23

### Mosaic.VirtualStack — @dxos/react-ui-mosaic
- file: `ui/react-ui-mosaic/src/components/Mosaic/Stack.tsx:241`; LOC shared with the above, plus hooks 770
- status: live
- consumers: 8 files: EventStack and InboxStack (inbox), PostStack and SubscriptionStack (magazine), NotificationsPanel (messenger), SearchResultStack (search), SegmentStack (trip), `Thread` (`ui/react-ui-thread`)
- data in: as Stack, plus `estimateSize`, `pagination`
- A1: plain array plus `getId`
- A3 virtualization: `@tanstack/react-virtual` `useVirtualizer` (:301); when draggable the index space is doubled, even entries being gaps (:303)
- A4 scroll: `getOffsetForIndex` with a gap allowance (:320); remeasure after a smooth scroll (:447); prepend anchoring by a leading spacer (`useVirtualizerPagination.ts:379`)
- A5 paging: `pagination {getNext, getPrevious, atHead, isLoading}`; only with `draggable={false}` (:265). One consumer: InboxStack / MailboxArticle.
- A7, A8, A11, A12, A13, A16, A20: as Stack
- A6 nav: none built in; the host wraps `Focus.Group`
- A19 layout: absolute, transform-positioned; optional `animateReorder` CSS transition (:235-239)
- absent: A2, A9, A10, A14, A15, A17 (not checked for a consumer), A18, A21, A22, A23

### Board (kanban) — @dxos/react-ui-mosaic
- file: `ui/react-ui-mosaic/src/components/Board/Board.tsx:36` (Root), `:60` (Content); LOC 711
- status: live
- consumers: 4 boards: FeatureKanban (code), TopicBoard (inbox), KanbanBoard (kanban), PipelineComponent (pipeline)
- data in: `BoardModel` (`BoardContext.ts:14`): `columns: Atom`, `items(column): Atom`, `getColumnId`, `getItemId`, `isColumn`, `isItem`, plus create/delete callbacks
- A1 collection model: two-level `BoardModel`
- A2 reactivity: Effect atoms through `useAtomValue` (`Board.tsx:67`, `Column.tsx:180`)
- A4 scroll: Container autoscroll on both axes (`Board.tsx:77-91`, `Column.tsx:176`)
- A6 nav: `Focus.Group`, either `'columns'` (one group per column) or `'grid'` (one group over all cards, by geometry) (`Board.tsx:72-76`, `BoardContext.ts:39`)
- A8 selection: caller-owned `itemProps`
- A11/A12/A13: Mosaic; the default column uses `useEventHandlerAdapter` over `Ref[]` (`Column.tsx:268-279`)
- A15 create/delete: `onColumnCreate/Delete`, `onItemCreate/Delete` buttons (`Column.tsx:114, 226`); no undo
- A16: `Tile` props for column and item
- A19: a row of columns, neither level virtualized
- A21 menus: delete `ActionMenu` on column and card
- absent: A3, A5, A7 (not wired in Board), A9, A10, A14, A17, A18, A22, A23

### SearchStack — @dxos/react-ui-mosaic
- file: `ui/react-ui-mosaic/src/components/SearchStack/SearchStack.tsx:37`; LOC 142
- status: **no consumers** (0 files; `ui/react-ui-search/src/index.ts:22` only names it in a comment). plugin-search ships its own `plugins/plugin-search/src/components/SearchResultStack/SearchResultStack.tsx`.
- data in: `results?: SearchResult[]`
- A3: VirtualStack, estimate 100
- A6 nav: `Focus.Group`; Enter calls `document.activeElement.click()` (:51-56)
- A7: `currentId`; `onAction({type: 'select', resultId})`
- A16: built-in card tile (:110)
- absent: A2, A5, A8-A15, A17, A18 (search is the caller's), A21, A22 (no empty state), A23

### Masonry — @dxos/react-ui-masonry
- file: `ui/react-ui-masonry/src/Masonry.tsx:110` (Root), `:216` (Viewport); LOC 955
- status: live
- consumers: 16 files using `Masonry.Viewport`: echo-sqlite-demo, blogger, chess-com, commerce, github, lighthouse, magazine, projects, sidekick, space (5), studio (2); 5 more story modules import the package
- data in: `items: readonly Item[]`, `getId?`, `Tile` on Root
- A1: plain array
- A6 nav: `useFocusGroup({axis: 'grid', memorizeCurrent, tabbable, cyclic})` (:276), geometric
- A8 selection: caller-owned `itemProps` binding
- A16: `Tile`
- A19 layout: shortest-column greedy (`layout.ts:68`), measured with ResizeObserver (`useMasonryLayout.ts:98`)
- A20: list/listitem or listbox/option (:288, :308, :336)
- A22: tiles are held invisible until measured (:37-40); no empty or error state
- A23: partial; module-scope height cache, limit 2000 (`useMasonryLayout.ts:29-32`)
- also: FLIP reflow (`useFlip.ts:61`)
- absent: A2, **A3 (every tile is mounted)**, A4, A5, A7, A9-A15, A17, A18, A21

### Board (spatial) — @dxos/react-ui-board
- file: `ui/react-ui-board/src/components/Board/Board.tsx:202`; LOC 3,577 (largest container here)
- status: live
- consumers: 3: BoardArticle (plugin-board), PortfolioDashboard (finance), LightboxArticle (studio); 7 more files import types, geometry or translations
- data in: `layout: {items: Record<id, {x, y, w?, h?}>}`; cells are children (`Board.Cell`), so the host maps items itself
- A1: id-keyed layout record, separate from the item data
- A4 scroll: `center`, `reveal` (:448), `revealNextCell` (:475), rAF smooth scroll; **own edge autoscroll** (:1093-1180)
- A6 2D nav: cell-model search `nextTile` (`engine.ts:123`) called in :793-820; `useFocusGroup axis: 'grid'` (:765) serves only Tab and the memorized item
- A8 selection: multi; host-supplied `Hooks.SelectionModel`; Shift+Arrow extends, Space toggles, Cmd+A, Escape
- A11: `Dnd.Root` tiles, same container only (:634, :1315)
- A12 ordering: `DropResolver` (`pushToFit` by default, `engine.ts:295`) computes a live preview; host commits in `onChange`
- A15: `onAdd` (backdrop cell), `onDelete` (key); focus goes to the nearest tile afterwards (:528-551); no undo
- A16: children
- A17 resize: corner drag and Alt+Shift+Arrow; column and row tracks by guides (`BoardGuides.tsx:42`)
- A19 layout: absolute grid, pack or float, sparse track sizes; zoom and minimap
- A20: list/listitem or listbox/option (:883, `BoardCell.tsx:504`); guides are `separator`
- A21 hotkeys: Alt+Arrow moves, Delete, Enter enters the inert content (`BoardCell.tsx:375`)
- A23: the persisted `BoardLayout` schema (`types.ts:29`) holds size, cells and tracks; zoom and scroll are not persisted
- absent: A2, A3, A5, A7 (focus only), A9, A10, A13, A14, A18, A22

### Chain — @dxos/react-ui-board
- file: `ui/react-ui-board/src/components/Chain/Chain.tsx:55`; LOC 114
- status: story-only ("Experimental"); not exported from the components index; 0 consumers
- data in: @xyflow/react nodes and edges
- aspects: A19 delegated to xyflow; others unknown (delegated)

### CardTile, Row — @dxos/react-ui-card
Not containers.
- `CardTile.Root` (`ui/react-ui-card/src/components/CardTile/CardTile.tsx:40`): an item shell, `Mosaic.Tile` > `Focus.Item` > `Card.Root`. LOC 144. Consumers: 4 (EventStack, InboxStack, DocumentTile, NotificationTile).
- `Row.*` (`ui/react-ui-card/src/components/Row/Row.tsx`, LOC 564): layout primitives; `Row.Tags` and `Row.Attachments` map small arrays with no interaction model.

### GridView — @dxos/react-ui-grid-layout
- file: `ui/react-ui-grid-layout/src/components/GridView/GridView.tsx:184`; LOC 294
- status: live; consumers: 2 (MarkdownSlide, SlideEditor in `ui/react-ui-slides`)
- data in: `grid?: Grid | SizedGrid`; cells are children
- A19: CSS grid from tracks
- absent: all others

### GridEditor — @dxos/react-ui-grid-layout
- file: `ui/react-ui-grid-layout/src/components/GridEditor/GridEditor.tsx:306`; LOC 2,286 plus the pure `grid/` model 1,221
- status: live; consumers: 3 (SlideEditor and TemplateEditor in `ui/react-ui-slides`, TableEditor in `ui/react-ui-editor`)
- data in: `value?` / `defaultValue?: Grid {cols, rows, cells}`, `onChange`; `renderCell`
- A1: immutable `Grid` value, nested by path (:327)
- A6 nav: **cells are Tab stops only** (`tabIndex=0`, :1997); arrow keys move the selected cell, not the focus (:1071-1082)
- A8 selection: multi, editor-owned `{cells, cols, rows}` (:89, :326); Shift/Cmd toggles, no range
- A10 inline edit: cell name on Enter or double-click (:2038); track size in the ruler
- A11: pointer capture; draw a cell (:1260), move a cell (:1951), guides (:1769), 8-way handles (:2099)
- A12: `placeGridCell`, `moveGridGuide`, computed from the grid at drag start; one commit on release (:426-458)
- A15: draw to create, Delete, undo/redo by `useHistory` (:331)
- A16: `renderCell`, `describeCell`
- A17: guides and cell handles, with arrow keys on guides (:1801)
- A19: CSS grid with fr/px/rem/auto tracks
- A20: `listbox` multiselectable / `option` (:1313, :1995); guides `separator` with value attributes (:1823)
- A21: toolbar and track menus; Cmd+Z / Cmd+Y; `omit` turns parts off
- absent: A2 (value/onChange), A3, A4, A5, A7, A9, A13, A14, A18, A22, A23

### Gameboard / Chessboard — @dxos/react-ui-gameboard
- file: `ui/react-ui-gameboard/src/components/Gameboard/Gameboard.tsx:29`, `components/Chessboard/Chessboard.tsx:46`; LOC 470 and 508
- status: live; consumers: 1 wrapper (`plugins/plugin-chess/src/components/Chessboard/Chessboard.tsx`), used by ChessArticle and ChessCard
- data in: `model?: GameboardModel {readonly, turn, pieces: Atom<PieceMap>, isValidMove, canPromote}`
- A2: `useAtomValue(model.pieces)` (`Chessboard.tsx:51`)
- A11: pragmatic, own monitor (:45); payload `{piece}` (`Piece.tsx:50`), target `{location}` (`Square.tsx:40`)
- A12: model validates, host `onDrop(move) => boolean` commits
- A16: pieces from a component map
- A19: fixed 8x8
- absent: **A6 (no keyboard play)**, A7, A8, **A20 (no roles)**, A1, A3-A5, A9, A10, A13-A15, A17, A18, A21-A23

### Dashboard — @dxos/react-ui-dashboard
- file: `ui/react-ui-dashboard/src/Dashboard.tsx:45`; LOC 509
- status: live; consumers: 4 components (CompanyDashboard, InstrumentPosition, PortfolioDashboard in finance; SpaceHomeDashboard in space); `Dashboard.Activity` in 2
- data in: `Activity` `data: readonly ActivityDatum[]` (:223); Stats and Content take children
- A8: single, for the range toggle only (:139), Root-owned
- A19: calendar heat map (`util.ts:79` `buildCalendar`)
- absent: all others

## Duplicates

1. **Two components named `Board`.** Kanban `ui/react-ui-mosaic/src/components/Board/Board.tsx:36` (columns of items, atoms) and spatial `ui/react-ui-board/src/components/Board/Board.tsx:202` (x/y layout, children). They share `Dnd.Root` and nothing else.
2. **Drop target to index**, seven times (section 0 table). Behaviour differs: the adapter, both Kanban hooks and TopicBoard look the tile's id up; `NotebookStack.tsx:63` and `StackArticle.tsx:57` trust `target.location`, which `useEventHandlerAdapter.ts:82-85` documents as stale and one too high on a quick release; ChatPlane uses the open gap.
3. **Edge autoscroll.** `Mosaic/Container.tsx:249` and `ui/react-ui-list/src/hooks/useReorder.ts:441` use pragmatic `autoScrollForElements`; `ui/react-ui-board/src/components/Board/Board.tsx:1093-1180` is hand-written (88px band, ramp to 8px a frame) and says pragmatic starts too early. Only Mosaic filters by drag type.
4. **Drag stacks.** `Dnd.Root` (Mosaic, spatial Board), own monitors (Gameboard `Gameboard.tsx:45`, `useReorder.ts:165`, `Tree.tsx:643`), pointer capture (GridEditor, BoardGuides).
5. **Native drag preview by portal.** `Mosaic/Tile.tsx:208-230`, `BoardCell.tsx:146-158`, `Gameboard/Piece.tsx:53-68`, also `useReorder.ts:272`.
6. **Resize handles.** `ui/react-ui-dnd/src/components/ResizeHandle.tsx:70`, `BoardCell.tsx:205`, `BoardGuides.tsx:42`, `GridEditor.tsx:1754` and `:2090`. Only BoardGuides and GridEditor's guides have a separator role and arrow keys.
7. **Track geometry.** `ui/react-ui-board/src/components/Board/tracks.ts` and `ui/react-ui-grid-layout/src/grid/layout.ts` both define `trackIndexAt`, `setTrackSize` and `MIN_TRACK_SIZE` (3rem against 48px). Board tracks are sparse overrides on an unbounded axis; grid tracks are an explicit fr/px/rem list. Overlap tests: `engine.ts:115` `overlaps` and `layout.ts:364` `placementsOverlap`.
8. **2D arrow navigation.** By element geometry: `useFocusGroup axis: 'grid'` (Masonry :276, kanban `'grid'`). By cell model: `nextTile` (`engine.ts:123`). GridEditor uses arrows to move cells and gives focus no arrows.
9. **Reorder animation.** Masonry `useFlip` (`ui/react-ui-masonry/src/useFlip.ts:61`, WAAPI) and a second, unrelated `useFlip` (`ui/react-ui-explorer/src/components/Hypercube/useFlip.ts`, 129 lines, 320ms, keyed by `data-flip-id`); VirtualStack CSS transform transition; BoardCell and Piece CSS transitions.
10. **Reduced motion.** `prefersReducedMotion` (`ui/react-ui-masonry/src/useFlip.ts:19`, a one-off read) and `useReducedMotion` (`ui/react-ui/src/util/animation.ts`, subscribes). BoardCell and Piece check neither.
11. **Scroll to item.** Stack: native nearest. VirtualStack: aligned to start less the gap. Board: rAF tween and reveal.
12. **Gap visuals.** `Mosaic/Stack.tsx:463` and `Board/Board.tsx:111`.
13. **Drag-handle wiring.** `Mosaic.DragHandle` by context, against `useState` refs in `Board/Item.tsx:48` and `Board/Column.tsx:265`.
14. **list/listbox and listitem/option derivation from selection.** `Mosaic/Stack.tsx:60`, `Mosaic/Tile.tsx:355`, `Masonry.tsx:288`, react-ui-board `Board.tsx:883`.
15. **Tile + Focus.Item + Card shell.** `Board/Item.tsx:72`, `SearchStack.tsx:110`, `CardTile.tsx:57`.
16. **SearchStack and plugin-search `SearchResultStack`.** Same purpose; only the second is used.

## Headless already

| Unit | Where | Signature | Consumers |
| --- | --- | --- | --- |
| `Dnd.Root`, `useDndRootContext`, `useContainerId` | `ui/react-ui-dnd/src/dnd/` | provider; `useContainerId(prefix)` | Mosaic, spatial Board; `useContainerId` only in spatial Board |
| `resolveDrop` | `ui/react-ui-dnd/src/dnd/resolve-drop.ts:18` | `(sourceHandler, targetHandler, source, target?) => void` | `Dnd.Root` |
| `useEventHandlerAdapter` | `ui/react-ui-mosaic/src/hooks/useEventHandlerAdapter.ts:48` | `({id, canDrop, items, getId, get, make, onChange}) => DndContainerHandler` | DefaultBoardColumn, Pipeline |
| `useVirtualizerPagination` | `ui/react-ui-mosaic/src/hooks/useVirtualizerPagination.ts:379` | `({items, getId, pagination, threshold}) => {onChange, leadingSpace}` | VirtualStack only |
| `useVisibleItems` | `ui/react-ui-mosaic/src/hooks/useVisibleItems.ts:30` | items less the dragged one | Stack |
| Board engine | `ui/react-ui-board/src/components/Board/engine.ts` | pure: `pushToFit`, `resizeToFit`, `rejectIfNoFit`, `compact`, `resolveCollisions`, `nextTile` | spatial Board only |
| Board geometry, tracks, keys | same dir: `geometry.ts`, `tracks.ts`, `keys.ts` | pure: `cellRect`, `revealScroll`, `anchoredScroll`, `trackOffset`, `isBoardKey`, `arrowStep` | spatial Board only |
| `useHistory` | `ui/react-ui-grid-layout/src/components/GridEditor/history.ts:27` | `<T>(limit = 100) => {canUndo, canRedo, record(snapshot, {key, within}), undo(current), redo(current), clear}` | GridEditor, SlideEditor. The only undo in this scope; nothing in it is grid-specific |
| Drag session | `GridEditor.tsx:132, 426` | `onDrag() => {from, preview, commit, cancel}` | inside GridEditor; not extracted, but a clean shape |
| Grid model | `ui/react-ui-grid-layout/src/grid/` | pure edits on a `Grid` | GridEditor, slides, editor |
| `useMasonryLayout`, `layout` | `ui/react-ui-masonry/src/useMasonryLayout.ts:98`, `layout.ts:68` | measurement; pure packing | Masonry only |
| `useFocusGroup` | `ui/react-primitives/react-focus` | `{axis, memorizeCurrent, tabbable, cyclic, itemSelector}` | Masonry, spatial Board, `Focus.Group` |
| `Focus.ItemBinding` / `bindItem` | `ui/react-ui/src/components/Focus/Focus.tsx:199, 208` | selection and activation for one item | Mosaic Tile, Masonry. Already the common selection seam |

Exported and unused: `useDefaultColumnEventHandler` (0), `Mosaic.DropIndicator` (0), `dropHandler` (`ui/react-ui-mosaic/src/components/Mosaic/extension.ts:24`, 0), `SearchStack` (0).

## Bugs/hazards

Data loss (1 and 2 are fixed on this branch; the text describes the code before)
1. **A cross-container drop can delete the item.** `useEventHandlerAdapter.ts:59-75` splices the item out in `onTake`, before the target has inserted it, and nothing restores it. `resolve-drop.ts:36` calls `targetHandler.onDrop?.()`, so a target without `onDrop` drops it. A live pair exists: `plugins/plugin-space/src/containers/ObjectCardStack/ObjectCardStack.tsx:45` accepts everything (`canDrop: () => true`) and has no `onDrop`; `plugins/plugin-pipeline/src/components/PipelineComponent/PipelineComponent.tsx:87` uses the adapter over `pipeline.columns`. Dragging a pipeline column onto that stack in the same deck would remove the column. Not reproduced.
2. `types.ts` says the source may remove the item if the callback resolves true. The adapter ignores the result (`void cb(...)`) and `resolveDrop` always returns true.

Stuck or wrong drag state
3. `Gameboard.tsx:52-61`: `onDrop` returns early with no target, or a target that is not a square, before `setDragging(false)`. `Piece.tsx:121` disables pointer events while dragging, so dropping off the board locks it.
4. `Gameboard.tsx:45` has no `canMonitor` and `Square.tsx:43` accepts anything, so any other pragmatic drag on the page sets the board dragging.
5. `Gameboard.tsx:37, 75`: the effect depends on `[model]` only, so a changed `onDrop` is stale.
6. `Dnd.Root` `onDrop` (`Root.tsx:178-184`): the "invalid source" return is outside the `try/finally`, so `dragging` is not cleared when the source container unmounted during the drag.
7. `Root.tsx:90-92, 108-115`: `onCancel` and event dispatch run inside `setState` updaters, which StrictMode runs twice. `onCancel` also fires on every target change, so it means "leave", not "cancel".
8. `Root.tsx:229`: removing a container mutates the previous state. Two live containers with one id overwrite each other; `Column.tsx:269`, `PipelineComponent.tsx:88` and Kanban columns register raw ids, against the rule in `useContainerId.ts:7-11`.

Order
9. `NotebookStack.tsx:63` and `StackArticle.tsx:57` use a tile's `location`: the off-by-one the adapter was changed to avoid (duplicate 2).
10. `useEventHandlerAdapter.ts:90`: a drop on a tile always lands after it, though `Tile.tsx:258` opens the gap before it when the pointer is nearer the top. A release over the tile itself can land on the other side of the gap shown.
11. `useEventHandlerAdapter.ts:125`: the memo depends on `[items, onChange]`, not `id`, `canDrop`, `getId`, `get` or `make`.

Stack
12. `Stack.tsx:301-317`: `useVirtualizer` is not given `horizontal`, so a horizontal VirtualStack virtualizes on the vertical axis, although `useVirtualizerPagination.ts:14-23` has a horizontal branch. No horizontal VirtualStack consumer was seen.
13. `Stack.tsx:116`: Stack's `orientation` prop loses to the Container's default `'vertical'`; VirtualStack (:244) reads only its own prop. VirtualStack accepts `getKey` and `keepDragged` and does not implement them.
14. `Container.tsx:271`: the effect's dependencies omit `orientation`.

Resize
15. `ResizeHandle.tsx:87` seeds `dragStartSize` once, so after an external size change the next drag starts from the old size. `:134-138` omits `onSizeChange` and `side`. `:34, :111` treat the fallback as px; Mosaic's handle passes rem. The `unit` prop is unused. The button has no label or keyboard resize.
16. `BoardCell.tsx:74, 201` comments call the corner resize a plain pointer drag; the code uses a pragmatic `draggable`.

Other
17. react-ui-board `Board.tsx:1151`: `dragover` calls `preventDefault` for any drag, files included.
18. `Chessboard.tsx:98` hard-codes 8x8 classes although it takes `rows` and `cols`.
19. Masonry mounts every item, and ids are indices without `getId`.
20. GridEditor: `role='listbox'` with every option a Tab stop and no arrow navigation (:1313, :1997) departs from the listbox pattern.

Docs that disagree with code
21. `ui/react-ui-mosaic/DESIGN.md:43-53` says the Container owns selection; it owns `currentId` only, and selection is the caller's (`itemProps`). It also says `Mosaic.Root` runs the monitor; that is now `Dnd.Root`.
22. `ui/react-ui-board/DESIGN.md:7` says the package ships `Board` and `Grid`; only the unified `Board` exists.
23. `useDefaultColumnEventHandler.ts` says it applies when `Board.Content` gets no handler; nothing wires it.

Absent everywhere in scope: cut/copy/paste (A14; no `clipboard`, `onCopy` or `onPaste` match in the eight packages) and view-state persistence for scroll or zoom.
