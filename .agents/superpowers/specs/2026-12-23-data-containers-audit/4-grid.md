# 4. Grid, table, calendar, query, form lists, timeline, table editor, sheet

Paths are relative to `packages/`. Method: source read; nothing was built or run, so every bug below is by reading unless a line says otherwise. LOC excludes stories, `*.test.*`, playwright and `testing/`.
Consumers: `grep -rlE "from '@dxos/<pkg>'"` over `packages/**/*.{ts,tsx}` (or a symbol grep), minus own package, stories, tests, playwright and translation-only imports. `packages/stories` and evals are excluded.

Layering: `lit-grid` (web component) -> `react-ui-grid` (React wrapper, cell editor, id-based selection) -> `react-ui-table` and `plugin-sheet`. `TableEditor` is on a separate stack (`react-ui-grid-layout` `GridEditor`). Calendar and Timeline are each standalone. Form lists use `OrderedList` (`react-ui-list`).

## Containers

### DxGrid — @dxos/lit-grid
- file: ui/lit-grid/src/dx-grid.ts:68; LOC 2434 (dx-grid.ts 1805)
- status: live
- consumers: 2 packages directly at runtime besides react-ui-grid (react-ui-table, plugin-sheet, both for types/`closestCell`/events); the element itself is mounted only by react-ui-grid
- data in: `getCells(range: DxGridPlaneRange, plane) => DxGridPlaneCells` (:137), fallback `cells`/`initialCells`; extents `limitRows`/`limitColumns`; tracks `rows`/`columns: DxGridAxisMeta`; `frozen`
- aspects:
  - A1 collection: positional only, `"col,row"` string keys in 9 planes; no row identity (types.ts:63)
  - A2 reactivity: Lit `@state`/`@property`; hosts push by calling `updateCells` (:858), `updateIfWithinBounds` (:1771)
  - A3 virtualization: own, both axes (:737, :795); track walk restarts from 0 each time, O(n)
  - A4 scroll: `snapPosToFocusedCell` :1076, `scrollToCoord/Column/Row/EndRow` :1099-1117; no edge autoscroll during drag-select
  - A6 nav: `handleKeydown` :455, two levels (between planes :423, inside plane :408); Tab wraps cyclically and does not leave (:380); no Home/End/PageUp/PageDown
  - A7 current: `focusedCell`, `data-dx-active` :1542
  - A8 selection: one rectangle, `selectionStart/End: DxGridPosition`, owned by the element, same plane; `dx-grid-cells-select`; pointer drag with 4px threshold, shift-click, shift-arrow
  - A10 edit: does not edit; emits `DxEditRequest` (:283) on Enter, second click, printable key, Backspace/Delete (content `''`); modes `browse | edit | edit-select`; `refocus(axis, delta)` :1016
  - A16 rendering: `value`, `className`, `accessoryHtml` string via `unsafeStatic` (:1532)
  - A17 resize: rows and columns; pragmatic-drag-and-drop handle (dx-grid-axis-resize-handle.ts:61), committed by host on `dx-axis-resize`; pointer only
  - A19 layout: CSS grid with 9 frozen/fixed planes
  - A20 ARIA: `role=grid` on main plane only (:1358), `gridcell` (:1534)
  - A21 actions: `data-dx-grid-action` in accessory HTML
- absent: A5, A9, A11, A12, A13, A14, A15, A18, A22, A23

### Grid (Root/Content) + GridCellEditor — @dxos/react-ui-grid
- file: ui/react-ui-grid/src/Grid/Grid.tsx:92 (Root), :143 (Content); LOC 968
- status: live
- consumers: 3 packages: react-ui-table, plugin-sheet, plugin-table (awareness only)
- data in: passthrough of dx-grid props, plus `addressing: GridAddressing` and `selection: GridSelectionModel`
- aspects:
  - A1 collection: `GridCellId {col,row}` ids mapped to positions by `GridAddressing` (selection-model.ts:15, :29)
  - A2 reactivity: atoms `local`, `peers` (selection-model.ts:67)
  - A8 selection: range as `{anchor, head}` of ids (:22); survives row moves (Grid.tsx:234); restored after edit (:191); peers via awareness (:251)
  - A10 edit: CodeMirror overlay on the cell box (CellEditor.tsx:33); `editorKeys` maps keys (editor-keys.ts:28); `GridCellEditor` always closes on blur (GridCellEditor.tsx:18)
  - A19 layout: `useFitWidth` content-sized columns (fit/FitWidth.tsx:54)
  - A3, A4, A6, A7, A17, A20, A21: inherited from dx-grid
- absent: A5, A9, A11, A12, A13, A14, A15, A18, A22, A23

### Table (Root/Toolbar/Content) and DynamicTable — @dxos/react-ui-table
- file: ui/react-ui-table/src/components/Table/TableContent.tsx:70, Table.tsx:58, DynamicTable.tsx:40; model/table-model.ts:143; LOC 4625
- status: live
- consumers: 18 files mount `DynamicTable`: devtools (10; more reach it through its `MasterDetailTable`), plugin-devtools, plugin-finance (3), plugin-ibkr, plugin-space (TypeArticle), echo-sqlite-demo, testbench-app; plugin-table (TableArticle, TableCard) is the only consumer of the full editable `Table` + `useTableModel`
- data in: `rows: T[]` (`T extends {id: string}`) through `useTableModel({ rows, projection, features, ... })` -> `TableModel.setRows` (table-model.ts:598); `DynamicTable` takes `rows` plus `properties` or `schema`
- aspects:
  - A1 collection: `row.id` + `field.id`; addressing TableContent.tsx:102
  - A2 reactivity: atoms `_rows`, `_sortedRows` (:269); `Obj.subscribe` on visible rows only (:554); repaint pushed with `dxGrid.updateCells` (TableContent.tsx:173)
  - A3, A6, A7, A20: from dx-grid
  - A4 scroll: `scrollToEndRow` after draft commit (TableContent.tsx:210), `scrollToColumn` on new column (:429)
  - A8 selection: TWO independent models. Rows: `SelectionModel<T>` `Set<id>`, none/single/multiple, checkbox column, no shift-range (selection-model.ts:14), mirrored one way to attention (useTableModel.ts:101). Cells: `GridSelectionModel` range
  - A10 edit: opens on dx-grid edit request; `TableCellEditor` (TableCellEditor.tsx:111) validates then `setCellData`; Escape sets `suppressNextBlur`; blur commits if valid; array/single-select/ref use a Popover + Form (`FormCellEditor.tsx:37`); boolean toggles in place; Enter on the last row starts a draft row (TableContent.tsx:312)
  - A12 ordering: columns from `projection.fields`, changed only in `ViewEditor`; no row reorder
  - A14 clipboard: focused cell only, plain text through `navigator.clipboard`; no cut, no range, no TSV; disabled when not `dataEditable`, so read-only tables cannot copy (TableContent.tsx:328)
  - A15 create/delete: draft rows (table-model.ts:636-704), `deleteRow` :706; Delete clears one cell; no undo in package
  - A16 rendering: HTML strings per format (table-presentation.ts:32)
  - A17 resize: columns -> `table.sizes[path]` (:945); rows no
  - A18 sort: single column (:981-1021), "save view" writes `view.query.ast` (:1027); no filter or group
  - A21 actions: `RowActionsMenu.tsx:19`, `ColumnActionsMenu.tsx`, `ModalController` (modal-controller.ts:18)
  - A22 states: draft validity class; no empty/loading UI
  - A23 persistence: sort only (`tableSortAspect`, table-view-state.ts:25); row selection cleared on unmount
- absent: A5, A9, A11, A13

### Sheet (Root/Content) — @dxos/plugin-sheet
- file: plugins/plugin-sheet/src/components/SheetContent/SheetContent.tsx:103, SheetRoot/SheetRoot.tsx:66, model/sheet-model.ts:95; LOC 875 + 184 + 840 (model dir)
- status: live
- consumers: own plugin only (SheetArticle, SheetPreview)
- data in: `sheet: Sheet.Sheet` (sparse `cells` keyed `col@row`, id arrays `rows`/`columns`) + `graph: ComputeGraph`
- aspects:
  - A1 collection: axis id arrays; addressing SheetRoot.tsx:146
  - A2 reactivity: Automerge change listeners + HyperFormula `valuesUpdated` -> `updateCells` (SheetContent/util.ts:154)
  - A3, A4, A6, A7, A20: from dx-grid
  - A8 selection: range (`GridSelectionModel`), mirrored two ways to attention ViewState as A1 notation (SheetContent.tsx:183-226); whole row/column by header (:237)
  - A10 edit: `GridCellEditor`; commit only in blur (:157), close only refocuses (:141); formula mode uses `edit-select` (:375) and `RangeController` (extensions/editor/sheet-extension.ts); no validation
  - A12 ordering: id arrays; insert/drop only; `_moveIndices` throws "Not implemented" (sheet-model.ts:714)
  - A14 clipboard: cut/copy/paste of ranges, formula-adjusting, through HyperFormula plus a per-graph WeakMap (sheet-model.ts:81, :393-440); never the system clipboard
  - A15: clear range :379; insert/drop axis through operations with undo mapping (capabilities/undo-mappings.ts); Cmd+Z uses HyperFormula undo (:532)
  - A16 rendering: per-range formatting (util.ts:59)
  - A17 resize: rows and columns -> `rowMeta`/`columnMeta` by id (SheetContent.tsx:166)
  - A19 layout: fit modes `contain`/`width` (fit.tsx)
  - A21 actions: header context menu (:452), toolbar
  - A23 persistence: selection in ViewState
- absent: A5, A9, A11, A13, A18, A22

### RangeList — @dxos/plugin-sheet
- file: plugins/plugin-sheet/src/containers/RangeList/RangeList.tsx:45; LOC 163
- status: live (surface)
- consumers: own plugin only
- data in: `sheet.ranges`
- aspects: A6/A20 via `OrderedList`; A7/A8 single, derived from the sheet's selection; A15 delete; A22 empty Banner
- absent: A3, A4, A5, A9, A10, A11 (`canDrag` false), A12, A13, A14, A17, A18, A19, A23

### TableEditor — @dxos/react-ui-editor
- file: ui/react-ui-editor/src/components/TableEditor/TableEditor.tsx:237 (Root), :729 (Cell), :1040 (Content); LOC 1405
- status: live
- consumers: 2: plugin-markdown (`hooks/useExtensions.tsx`, through `tableEditor()`), react-ui-document (`TableWidget.tsx`)
- data in: `value: MarkdownTable` + `onEdit(edit: TableEdit)`; edits are functions so concurrent peers merge
- aspects:
  - A1 collection: positional ids `r{row}c{col}`
  - A2 reactivity: external store + `useSyncExternalStore` per cell (:86, :729)
  - A6 nav: DOM focus on an always-mounted `<input>`; caret-aware arrows, leaves the table at its edges (:652, :699); Tab past the end adds a row
  - A7 current: focused input
  - A8 selection: rectangular block as an ordered cell-id list, anchor first (`GridEditor.Selection`; table-grid.ts:26); pointer drag :825, shift-click, shift-arrow
  - A10 edit: always an input; draft committed on blur/Tab/Enter/arrow; Escape drops; relocated if a peer moved the row; IME guards
  - A12 ordering: move row/column by menu only; header pinned
  - A14 clipboard: copies a multi-cell block as TSV (:873); no cut, no block paste
  - A15: insert/remove track, Delete clears block (:965); undo is the document's
  - A16: `renderCell`
  - A19 layout: `GridEditor` with parts omitted (:151); size capped (`limitTableEdit`, table-grid.ts:111)
  - A20 ARIA: `listbox`/`option` from GridEditor (react-ui-grid-layout/src/components/GridEditor/GridEditor.tsx:1313, :1995), inputs labelled
  - A21: per-track menus, alignment, Alt+F10 toolbar
- absent: A3, A4, A5, A9, A11, A13, A17, A18, A22, A23

### Calendar.Grid — @dxos/react-ui-calendar
- file: ui/react-ui-calendar/src/components/Calendar/Calendar.tsx:222; LOC 1441 (dir, with Week)
- status: live
- consumers: 3: plugin-inbox CalendarArticle, plugin-tasks JournalArticle, plugin-trip TripArticle
- data in: `dates: DateMarker[]` are only markers; the items (days) are computed
- aspects:
  - A3 virtualization: react-virtualized `List`, 5000 week rows (:659)
  - A4 scroll: controller `scrollTo`, `scrollIntoView` :303; edge autoscroll while drag-selecting :446-503
  - A6 nav: container `tabIndex=0` + keydown (:508), arrows +/-1 and +/-7
  - A7/A8: `selected: Date` and `range {from,to}` in component context; not controllable; hosts mirror by callback
  - A16: none beyond markers; A21: toolbar "today"
- absent: A1, A2, A5, A9-A15, A17, A18, A20 (no grid roles, no `aria-selected`), A22, A23

### Calendar.Week — @dxos/react-ui-calendar
- file: ui/react-ui-calendar/src/components/Calendar/Week.tsx:78
- status: story-only (grep `Calendar.Week` finds only the package's story)
- consumers: 0
- data in: `events: CalendarEvent[]` `{id,title,start,end}`
- aspects: A11/A17 move, create and resize by window pointer events, 15-minute snap (:197); A15 `onEventCreate`; A12 host commits through `onEventUpdate`; A19 overlap columns `layoutDayEvents` (util.ts:88)
- absent: A2, A3, A5, A6, A7, A8, A9, A10, A13, A14, A18, A20, A21, A22, A23

### Timeline — @dxos/react-ui-plot
- file: ui/react-ui-plot/src/components/Timeline/Timeline.tsx:314; LOC 1066 (+ util/timeline.ts 352)
- status: live
- consumers: 1: plugin-sheet TimelineChart (two mounts). plugin-review's `Timeline` is a different component, from `@dxos/react-ui-trace`
- data in: `data: PlotData`, converted by `toTimelineEvents`
- aspects:
  - A4 scroll: animated centring :230, zoom about pointer :489
  - A6 nav: `aria-activedescendant`, Up/Down/Home/End, Cmd to ends, Shift within category (:572)
  - A7/A8: single `currentId`, local state; no controlled prop or `onSelect`
  - A16: EventCard popover
  - A18: `filter` prop, category hide/solo
  - A19: fraction scale with label spreading
  - A20: `listbox`/`option` (:719, :933)
- absent: A2, A3, A5, A9-A15, A17, A22, A23

### Query editors — @dxos/react-ui-query
- file: ui/react-ui-query/src; LOC 1104
- status: live. Not data-driven containers: `QueryEditor` is a CodeMirror input, `QueryForm`/`Picker` are selects. Listed for A18 (query input) and A23
- consumers: 10 files: devtools ObjectsArticle, plugin-explorer (2), plugin-github, plugin-inbox QueryFilter, plugin-script NotebookCell, plugin-tasks (2), react-ui-form ViewEditor, storybook-testing DatabaseModule
- aspects: A18 `useQueryBuilder` (hooks/useQueryBuilder.ts:12); A23 `usePersistentQuery` (hooks/usePersistentQuery.ts:26)

### Form list fields — @dxos/react-ui-form
All rendered through `FormFieldDispatch`, so consumers are every Form.

| Field | file:line (LOC) | data in | reorder | create / delete | other |
| --- | --- | --- | --- | --- | --- |
| ArrayField | fields/ArrayField.tsx:62 (336) | form value at path | OrderedList, `handleMove` :145 | yes :104,:119 / :134 | ids synthesized by index :91; A22 placeholder |
| RefArrayField, tags | fields/RefArrayField.tsx:56 (288) | `Ref[]` | native HTML5 chip drag + Alt+arrows | picker | ObjectMultiPicker |
| RefArrayField, titles | fields/RefArrayField.tsx:190 | `Ref[]` | OrderedList, `handleMove` :219 | remove | Enter opens target :186 |
| LookupArrayField | fields/LookupArrayField.tsx:33 (91) | async lookup | as ObjectMultiPicker | picker | |
| SelectOptionField | fields/SelectOptionField.tsx:41 (155) | `SelectOption[]` | OrderedList, `handleMove` :73 | yes / yes | A9 one row expanded |
| ViewEditor FieldList | ViewEditor.tsx:234 (360) | `projection.fields` | OrderedList, `handleMove` :250 | add, hide, delete | A9; the only UI that reorders Table columns |
| ObjectMultiPicker | ObjectPicker.tsx:234 (381) | `Ref` options | `useChipOrder` :325 (MIME `application/x-dxos-chip`) | inline create | A6/A18 from Combobox |

- OrderedList supplies A6, A11 (pragmatic-drag-and-drop), A20. absent in all: A3, A4, A5, A8 (row selection), A13, A14, A23
- external consumers: ViewEditor: plugin-space, plugin-pipeline; ObjectPicker: plugin-board, plugin-presenter

## Aspect matrix

`own` = implemented here; `dx` = inherited from dx-grid; `lib` = from react-ui-list, GridEditor or Combobox; `-` = absent.

| Aspect | DxGrid | Table | Sheet | TableEditor | Cal.Grid | Cal.Week | Timeline | Form lists |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Virtualization | own | dx | dx | - | react-virtualized | - | - | - |
| Arrow nav | own | dx | dx | own | own | - | own | lib |
| Selection | range | row set + range | range | block | date + range | - | single | - |
| Inline edit | request only | commit on close + blur | commit on blur | always input | - | - | - | field |
| Clipboard | - | 1 cell, system | range, engine | block copy, system | - | - | - | - |
| Reorder | - | - (ViewEditor) | - (stub throws) | menu | - | - | - | drag + keys |
| Resize | col, row | col | col, row | - | - | event | - | - |
| Sort/filter | - | sort | - | - | - | - | filter | - |
| Undo | - | - | engine only | document | - | - | - | - |
| Persisted state | - | sort | selection | - | - | - | - | - |

## Duplicates

1. Rectangle from anchor/head (min/max), 4 copies plus a 1D one: lit-grid/src/util.ts:97; plugin-sheet SheetRoot.tsx:112; sheet-model.ts:688; TableEditor/table-grid.ts:26; Calendar.tsx:62 (dates). Same math, different coordinate types.
2. Selection state, 7 shapes: dx-grid positions; react-ui-grid `{anchor, head}` ids (selection-model.ts:67); Table row `Set<id>` (react-ui-table/src/model/selection-model.ts:14); GridEditor ordered cell list; Calendar date/range; Timeline `currentId`; attention ViewState. Table and Sheet each hand-write the mirror to attention, one way (useTableModel.ts:101) and two ways (SheetContent.tsx:183).
3. 2D keyboard navigation: dx-grid.ts:408 vs TableEditor.tsx:652 vs Calendar.tsx:508. They differ at the edge: dx-grid Tab cycles, TableEditor leaves or adds a row, Calendar scrolls.
4. Drag-to-select: dx-grid.ts:310 (threshold, no autoscroll) vs TableEditor.tsx:825 (pointerenter) vs Calendar.tsx:359 (with autoscroll :446).
5. Edit key -> next cell: TableCellEditor.tsx:258 vs SheetContent.tsx:141, the same mapping; same `editorKeys` wiring at TableCellEditor.tsx:207 and SheetContent.tsx:370.
6. Edit lifecycle, 3 contracts: Table commits on close with validation; Sheet commits only on blur; TableEditor commits a draft from a live input.
7. Clipboard, 3 contracts: TableContent.tsx:328, sheet-model.ts:393, TableEditor.tsx:873. None can paste what another copied as a block.
8. `handleMove` = copy + `arrayMove` + `onValueChange`, 5 copies: ArrayField.tsx:145, RefArrayField.tsx:219, SelectOptionField.tsx:73, ViewEditor.tsx:250 (hand-written splice), ObjectPicker.tsx:335.
9. Stable ids for id-less values: ArrayField.tsx:91 re-implements `useStableIds` (react-ui-list/src/hooks/useStableIds.ts), which has no consumer outside its own package.
10. Two reorder technologies inside one form: pragmatic-drag-and-drop (OrderedList) and native HTML5 (ObjectPicker.tsx:325).
11. Wheel gating by attention: TableContent.tsx:417 vs SheetContent.tsx:228, identical.
12. Fit to width: Table fit.ts vs Sheet fit.tsx, both over `useFitWidth`; canvas text measuring also in Timeline.tsx:209.
13. Track insert/remove/move: TableEditor.tsx:312, sheet-model insert/drop, TableModel add/delete column + ViewEditor reorder.
14. Read-only ref tags: RefArrayField.tsx:141 vs LookupArrayField.tsx:64.
15. Unused `columnDefault`/`rowDefault` constants repeated: Table.tsx:15 and TableContent.tsx:42.

## Headless already

- `GridSelectionModel`, `toSelection`, `toRange`, `GridAddressing` — ui/react-ui-grid/src/selection/selection-model.ts:15-67. Id-based, atoms, unit-tested. Consumers: Table, Sheet (via Grid)
- `bindAwareness`, `createGridAwareness`, `useGridAwareness` — selection/awareness.ts:18, :46; consumers: plugin-sheet, plugin-table
- `editorKeys({ onClose, onNav })` — react-ui-grid editor-keys.ts:28; Table, Sheet
- `useFitWidth`, `measureText` — react-ui-grid fit/FitWidth.tsx:54, :19; Table, Sheet
- `TableModel`, `SelectionModel<T>`, `ModalController` — react-ui-table/src/model; atoms, no React. `SelectionModel` is already generic over `{id}` but only Table uses it
- `compareValues`, `getSortValue` — react-ui-table/src/util/sort.ts:60; TableModel only
- `tableSortAspect` — react-ui-table/src/model/table-view-state.ts:25
- `SheetModel` — plugin-sheet/src/model/sheet-model.ts:95
- `tableRange`, `tableRangeCells`, `tableRangeOf`, `limitTableEdit` — TableEditor/table-grid.ts:26-111
- `closestCell`, `parseCellIndex`, `cellSelectionEdges` — lit-grid/src/util.ts
- `layoutDayEvents`, `snapMinutes`, `minutesToY` — react-ui-calendar util.ts:88
- `spreadLabels`, `createTimelineFraction`, `matchesTimelineFilter` — react-ui-plot/src/util/timeline.ts
- `usePersistentQuery(aspect, contextId, editorRef)` — react-ui-query; plugin-github, plugin-tasks. `useQueryBuilder` — plugin-explorer
- In react-ui-list/src/hooks (outside this scope): `useListNavigation`, `useListSelection`, `useListDisclosure`, `useListGrid`, `useReorder`, `useStableIds`
- Headless in shape but not exported: `createAddressing` (SheetRoot.tsx), `useChipOrder` (ObjectPicker.tsx:325)

## Bugs/hazards

By reading; none reproduced.

Data loss or wrong target
1. Table header keys edit row 0. `handleKeyDown` (TableContent.tsx:328) does not check the plane, and `setCellData` (table-model.ts:840) sends every plane except `frozenRowsEnd` to `sortedRows[row]`. Delete, Backspace or Cmd+V on a focused header cell writes to the first data row.
2. Table validates the wrong row when sorted: `validateCellData` reads `_rows[row]` (table-model.ts:817), `setCellData` writes `_sortedRows[row]` (:866).
3. A switch in a draft row writes to a data row: `updateCellData` has no draft branch (table-model.ts:879).
4. Row-menu delete removes the whole checkbox selection, even when the clicked row is not in it (table-model.ts:706).
5. Single-select toggles by row index with no plane check, so a header click toggles row 0 (TableContent.tsx:232).
6. Sheet Cmd+Z/Cmd+Shift+Z change HyperFormula only, not the ECHO cells (sheet-model.ts:532); the display can then differ from what is stored.
7. Sheet undo of a deleted row/column loses its size: `dropRow` reads `rowMeta` after deleting it (:320); `dropColumn` reads `rowMeta` in place of `columnMeta` (:336). `restoreRow`/`restoreColumn` skip `0`, `false` and `''` (:343, :359).
8. Sheet Escape probably commits: `handleClose` ignores the undefined value and refocuses, and the blur then calls `setValue` (SheetContent.tsx:141, :157).
9. ArrayField ids follow position, so an external insert or reorder moves row state to the wrong item (ArrayField.tsx:91).

Security
10. Unescaped user text goes into `accessoryHtml` and then `unsafeStatic` (dx-grid.ts:1532): array values (table-presentation.ts:~215), select titles (:~256, :~270), column titles (:~390). Only the URL branch escapes. In a shared space this is stored HTML injection.

Behaviour
11. Row resize merges `colSizes` into `rowSizes` (dx-grid.ts:1185), dropping other planes' row sizes.
12. `DxEditRequest` does not bubble (types.ts:189), so Table's paste fallback (TableContent.tsx:~381) never opens the editor.
13. dx-grid adds window/element listeners in the constructor and removes the wheel listener on disconnect; reattaching does not restore it (dx-grid.ts:74, :1780).
14. Sheet Delete may both clear and open an empty editor: dx-grid's own keydown runs before React's bubbling handler (dx-grid.ts:505, SheetContent.tsx:284, :429). Table avoids this with `onKeyDownCapture` (TableContent.tsx:478).
15. `case 'Space'` never matches; `event.key` is `' '` (SheetContent.tsx:289).
16. Table drops an invalid value silently on blur (TableCellEditor.tsx:143). An editor opened with Backspace (`''`) has arrow-commit off, because the check is truthiness (:207).
17. `SelectionModel.isRowIndexSelected` and `toggleSelectionForRowIndex` read `row.id` without a bounds check (selection-model.ts:113, :126).
18. `aria-colindex`/`aria-rowindex` are 0-based and there are no `row` roles; every cell is a tab stop (dx-grid.ts:1534-1546).
19. Calendar.Week commits on `pointercancel` (Week.tsx:230).
20. react-ui-query `Picker` sorts its `values` prop in place (Picker.tsx:29).
21. The Sheet cell getter cache has no eviction (SheetContent/util.ts:98).

Dead code: `DxGridMultiselectCell` (stories only), `renderPresentationLayer` (dx-grid.ts:1206, not called), `handleEnter` (TableCellEditor.tsx:120), `pinRow`/`unpinRow` (table-model.ts:964, no rendering use found), `Calendar.Week` (story-only).
