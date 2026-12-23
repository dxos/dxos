# Audit 1: list family

Scope: react-ui-list, the Listbox/Focus/DragHandle/useSelectionModel parts of react-ui, react-list, react-focus, react-hooks, react-ui-search, react-ui-pickers, react-ui-attention (selection/ViewState).

Conventions
- Paths are relative to `packages/ui/` unless they start with `packages/`. After the first mention, `UL` = `react-ui/src/components/Listbox/Listbox.tsx`, `T` = `react-ui-list/src/components/Tree/Tree.tsx`, `P` = `react-ui-list/src/components/Picker/Picker.tsx`, `OL` = `react-ui-list/src/components/OrderedList/OrderedList.tsx`.
- Consumers are counted as files with a named (or namespace) static import from the package, over git-tracked `.ts/.tsx`, minus stories, tests and `testing/`; `docs/` and `tools/` files are listed separately. A `Focus`/`Listbox` namespace import counts once per file whichever part is used.
- LOC is non-story, non-test, including index and context files.
- There is no `List` component in react-ui any more; the only `List` is `@dxos/react-list`.
- zag behaviour was checked in the installed `@zag-js/*` 1.43.3 (main checkout's node_modules; this worktree has none). Nothing was run; every statement is from reading.

---

## Summary tables

### Which react-ui-list hooks do the compounds use?

| Hook (`react-ui-list/src/hooks`) | Listbox | OrderedList | Picker | StatusList | Tree | Production consumers outside the package |
| --- | --- | --- | --- | --- | --- | --- |
| `useListNavigation` | no | no | no | no | no | 1: plugin-assistant ChatPlane |
| `useListSelection` | no | no | no | no | no | 3: ChatPlane, plugin-code FeatureKanban, plugin-studio GalleryArticle |
| `useListDisclosure` | no | no | no | no | no | **0** (own test only) |
| `useListGrid` | no | no | no | no | no | **0** (own test only) |
| `useStableIds` | no | no (a comment names it) | no | no | no | **0** (test and OrderedList story) |
| `useReorderList` / `useReorderItem` | story only | **yes** | no | no | no | 1: plugin-presenter SlideGallery |
| `useReorderAutoScroll` | no | **yes** | no | no | no | 0 |

Only the `useReorder*` family is used by a compound, and only by OrderedList. Navigation, selection and disclosure in Listbox, OrderedList and Tree moved to Ark/zag machines and `Collapsible`.
Stale: the JSDoc at `react-ui-list/src/hooks/useListNavigation.ts:97` ("Currently consumed by `Listbox` and `OrderedList`"), `docs/DESIGN.md:54-55` and `AUDIT.md:399-400` still say otherwise; both docs also list `Accordion`, `Combobox`, `Empty`, `ItemContent` as components here, and none is exported by `components/index.ts`.

### Arrow-navigation implementations in scope: 7

| # | Implementation | Focus model | Used by |
| --- | --- | --- | --- |
| N1 | zag listbox via Ark (UL:182) | focus on the list, `aria-activedescendant` | Listbox, OrderedList |
| N2 | `handleGridKeyDown` + `useRowTabStops` (`react-ui/src/components/Listbox/grid.ts:93`, `:65`) | DOM focus into row controls | layered over N1 |
| N3 | zag tree-view + `handleKeyDown` (T:716, T:580) | roving tabindex, controlled `focusedValue` | Tree |
| N4 | `Picker.Input` keydown (P:230) | focus stays on the input, highlight only | Picker, SearchList, SearchPanel |
| N5 | `useFocusGroup` (`react-primitives/react-focus/src/useFocusGroup.ts:123`) | real DOM focus; items found by DOM query | Focus.Group/Item, Main, Masonry, react-ui-board, `useListNavigation` |
| N6 | `useArticleKeyboardNavigation` j/k (`react-ui-attention/src/hooks/useArticleKeyboardNavigation.ts:66`) | moves selection, never focus | 4 plugin articles |
| N7 | DragHandle Alt+Arrow / grab (`react-ui/src/components/DragHandle/DragHandle.tsx:73`) | moves the item, not the cursor | OrderedList |

`useListNavigation` is a wrapper over N5, not an eighth. Adjacent, reached through the pickers: Ark Menu with `columns={6}` (PickerButton), `SwatchGrid`'s own roving radiogroup (`react-ui/src/components/ColorPicker/ColorPicker.tsx:311`), emoji-mart's own.

### Selection implementations in scope: 5 owners of state, 3 adapters, 3 lesser

| # | Implementation | Value shape | Modes | Shift-click | Persisted |
| --- | --- | --- | --- | --- | --- |
| S1 | zag listbox (UL:98) | `string[]` | single, multiple, extended, none | range (extended) | no |
| S2 | `useListSelection` (`react-ui-list/src/hooks/useListSelection.ts:62`) | `string \| undefined` or `Set` | single, multi | ignored | no |
| S3 | `useSelectionModel` (`react-ui/src/hooks/useSelectionModel.ts:41`) | always `Set` | single, multi | **adds one id, not a range** | no |
| S4 | `Selection` view-state aspect (`react-ui-attention/src/types/Selection.ts:13`) | tagged union | single, multi, range, multi-range | caller's | session memory, by contextId |
| S5 | Tree: `TreeModel.itemCurrent` atoms + `TreeSelectEvent` (T:390) | boolean atom per path; consumer applies | single, multiple | range reported, own anchor (T:373) | model's |
| A1 | react-ui-list `Listbox` over S1 | `string` | single | - | - |
| A2 | OrderedList over S1 (OL:72) | `string` or `string[]` | single, extended | range | - |
| A3 | `listboxSelection` S2-shape to S1 (`react-ui-list/src/components/Listbox/selection.ts:25`) | `string` or `Set` | single, multi | - | - ; **0 production consumers** |
| - | Picker `selectedValue` (P:65) | `string` | a highlight, though named selection | - | no |
| - | react-list `ListItem.selected` | boolean per item | per item | - | no |
| - | `Focus.ItemBinding` (`react-ui/src/components/Focus/Focus.tsx:199`) | per-item props contract | - | - | - |

Seen in passing, outside this scope: react-ui-feed `useItemSelection`, `react-ui-grid/src/selection/selection-model.ts`, `react-ui-table/src/model/selection-model.ts`.

---

## Containers

### Listbox — @dxos/react-ui
- file: react-ui/src/components/Listbox/Listbox.tsx:132 (Root), :298 (Content), :434 (Item); LOC 1279 (with virtual.tsx 408, grid.ts 140)
- status: live
- consumers: 6 files under packages/: react-ui-list ×3 (Listbox, OrderedList, Tree for windowing), plugin-connector SyncTargetsDialog, plugin-finance FilterPopover, ui-template renderer; plus react-ui-chat CommandPopover (type only). Also docs ×3, tools/autocue ×1
- data in: `items: readonly ListboxOption[]` (`{ value, label, disabled?, icon?, description? }`, UL:38) and, separately, rows as children
- aspects:
  - A1 collection: Ark `createListCollection` / `createGridCollection` built from `items` (UL:160-172)
  - A2 reactivity: props only
  - A3 virtualization: own `useVirtualRows`, no library; `fixed`, `measured`, `variable` (virtual.tsx:169; used UL:305). No production Listbox or OrderedList passes `virtual`; only two Trees do
  - A4 scroll: `scrollToIndexFn` when windowed (UL:192); `scrollIntoView` on keydown when the host scrolls (UL:364)
  - A6 nav: zag listbox, `aria-activedescendant`, typeahead, `loopFocus`; row controls by grid.ts:93
  - A7 current: `current` prop to `aria-current` (UL:464); `highlightedValue` / `onHighlightChange` for the cursor
  - A8 selection: zag; single, multiple, extended, none; `string[]`, controlled or not
  - A16 custom rendering: children parts (ItemIcon, ItemText, ItemDescription, ItemIndicator)
  - A18 group: `ItemGroup` / `ItemGroupLabel` only; typeahead is not a filter
  - A19 layout: linear, shared subgrid `columns`, `tiles`, auto-fill `tileWidth` (UL:267)
  - A20 ARIA: listbox / option / group
  - A21 item actions: controls in rows, kept out of the tab order by a MutationObserver (grid.ts:65)
  - A22 empty: `Listbox.Empty` (UL:396); no loading or error
- absent: A5, A9, A10, A11, A12, A13, A14, A15, A17, A23

### Listbox — @dxos/react-ui-list
- file: react-ui-list/src/components/Listbox/Listbox.tsx:45; LOC 184
- status: live, the most used list
- consumers: 47 files under packages/ (shell 8, plugin-agent 5, plugin-space 4, plugin-assistant 3, then 1-2 each across ~25 packages), docs 2, tools 1. The import count is 50 including docs and tools
- data in: `items: Option[]` on Root; each `Item` addressed by `id`, looked up in a context Map (:50, :92)
- aspects: as react-ui Listbox, with these differences
  - A8 selection: single `string`, opt-in when any of value/defaultValue/onValueChange is given (:49); `onDeselect` makes it deselectable (:59)
  - A1, A2 (props), A3, A4, A6, A7, A16, A18 (group), A19, A20, A21, A22: passed through
- absent: A5, A9, A10, A11, A12, A13, A14, A15, A17, A23

### OrderedList — @dxos/react-ui-list
- file: react-ui-list/src/components/OrderedList/OrderedList.tsx:82; LOC 415
- status: live
- consumers: 13 files under packages/: react-ui-form 4, react-ui-canvas-editor 3, plugin-atproto, plugin-canvas, plugin-pipeline, plugin-sheet, plugin-studio, plugin-zen; docs 1
- data in: `items: readonly T[]` + `getId?` + `getLabel?`, and a render-prop child `({ items }) => ReactNode` (OL:47-65)
- aspects:
  - A1 collection: `{ id, item }` entries, id defaulting to `item.id` or the **index** (OL:37, OL:97)
  - A2 reactivity: props only
  - A3 virtualization: passes `virtual` to Listbox; no production user
  - A4 scroll: as Listbox, plus drag edge auto-scroll, only under a `Viewport` (OL:184-189)
  - A6 nav: N1 + N2 through Listbox
  - A7 current: `current` through Listbox.Item
  - A8 selection: opt-in; single or `extended`; an undefined value is sent as `[]`, so it stays controlled (OL:145-153)
  - A9 disclosure: `Collapsible` per item, caret and `Detail` (OL:271); independent per row, no single-open mode
  - A11 dnd: pragmatic-dnd through `useReorderList`; payload `{ __dxosReorderListId, id }`
  - A12 ordering: hook computes `(from, to)`; the consumer commits in `onMove`. Keyboard moves via DragHandle (OL:131)
  - A16 custom rendering: children parts
  - A19 linear, or `columns`; A20 listbox/option; A21 row controls; A22 Empty
- absent: A5, A10 (consumers put inputs in rows), A13, A14, A15, A17, A18, A23

### Tree — @dxos/react-ui-list
- file: react-ui-list/src/components/Tree/Tree.tsx:214 (Root), :900 (Content), :1036 (row); LOC 2149 including the models
- status: live
- consumers: 11 files under packages/: devtools 2, plugin-navtree 2, react-ui-task 2, plugin-debug, plugin-github, plugin-sandbox, react-ui-canvas-editor, react-ui-trace; docs 1. `Tree.Root` is rendered at 9 production sites
- data in: `model: TreeModel<T>`, five atom families `item`, `itemOpen`, `itemCurrent`, `itemProps`, `childIds` (tree-model.ts:31)
- aspects:
  - A1 collection: `createTreeWalkAtom` flattens open branches into rows, then Ark `createTreeCollection` (tree-collection.ts:59, :186)
  - A2 reactivity: effect atoms; one derived walk atom per tree, so any visible change re-runs the whole visible walk (T:247)
  - A3 virtualization: `Listbox.useVirtualRows`, focused row pinned (T:908). Users: react-ui-task (`measured`), react-ui-trace ProcessTree (`fixed`)
  - A4 scroll: `reveal(path)` handle (T:542), scroll-to-focused; **no drag edge auto-scroll**
  - A6 nav: zag tree-view; own Cmd/Ctrl+Up/Down, Enter, Space (T:580)
  - A7 current and A8 selection: the same thing here, `itemCurrent`; single or multiple; range and meta reported to the consumer (T:390, T:1214)
  - A9 expansion: `itemOpen` atoms; animated (T:294)
  - A11 dnd: pragmatic-dnd tree-item hitbox; payload `TreeData { treeId, id, path, item }` (tree-data.ts:11)
  - A12 ordering: the tree reports an `Instruction`; the consumer computes and commits
  - A13 transfer: between trees sharing a scope id (T:146, T:644)
  - A16 custom rendering: row render function, parts
  - A18 group: `disposition: 'group'` headers; filter by `filterTreeModel` outside the component
  - A19 tree, flat rows with `columns`; A20 tree/treeitem (Ark), group header `presentation`
  - A21 actions: `Tree.ItemActions`, `onKeyDown` hook for consumer keys; A22 `Tree.Empty`
  - A23: open and current persist only if the model does; focus and scroll are not kept
- absent: A5 (children are read lazily, not paged), A10, A14, A15, A17

### Picker — @dxos/react-ui-list
- file: react-ui-list/src/components/Picker/Picker.tsx:64; LOC 486
- status: live, mostly as SearchList's base
- consumers: 3 files: react-ui-search SearchList, plugin-space, drawing-app. Contexts used directly by react-ui-search
- data in: children; each `Picker.Item` registers `{ element, onSelect, disabled }` by `value` in a Map (P:111, P:371)
- aspects:
  - A1 collection: registry, ordered by `compareDocumentPosition` on every key press (P:127)
  - A2 reactivity: React context
  - A4 scroll: `scrollIntoView` on highlight change (P:107)
  - A6 nav: own switch: Up, Down, Home, End, Enter, Escape; clamps, no wrap, no typeahead (P:263)
  - A8: single `selectedValue`, really a highlight; auto-selects the first item (P:74); not controllable from outside
  - A16 custom rendering: `asChild` / children, or registering by hand
  - A20 ARIA: `option` + `aria-selected`; no listbox, combobox or `aria-activedescendant` (see hazards)
- absent: A3, A5, A7, A9, A10 (the input is the query, not an item edit), A11-A15, A17, A18, A19 (none of its own), A21, A22, A23

### StatusList — @dxos/react-ui-list
- file: react-ui-list/src/components/StatusList/StatusList.tsx:38; LOC 108
- status: live, presentational
- consumers: 2: plugin-routine, react-ui-task
- data in: children
- aspects: A16 children; A19 Card rails; A20 list / listitem
- absent: all others

### List / ListItem — @dxos/react-list
- file: react-primitives/react-list/src/List.tsx:36, ListItem.tsx:42; LOC 278
- status: live but near-unused; its header comment names a layering that no longer holds, since react-ui-list does not import it
- consumers: 2: plugin-assistant OllamaModels, plugin-sidekick ActionItems
- data in: children
- aspects:
  - A8 selection: `selected` / `onSelectedChange` per item; nothing owns the set
  - A9 disclosure: Ark `Collapsible` per item, `useControllableState`
  - A16 children; A20 ol/ul, or listbox/option when `selectable`
- absent: A1-A7, A10-A15, A17-A19, A21-A23

### Focus.Group / Focus.Item — @dxos/react-ui
- file: react-ui/src/components/Focus/Focus.tsx:44, :131; LOC 252
- status: live; a behaviour wrapper rather than a data container
- consumers: 25 files import the namespace: react-ui-mosaic 9, plugin-trip 3, plugin-inbox 2, plugin-magazine 2, and 1 each in plugin-code, plugin-kanban, plugin-pipeline, plugin-projects, plugin-search, plugin-studio, react-ui-card, react-ui-masonry, react-ui-rdf
- data in: children; members are found in the DOM
- aspects:
  - A4 scroll: `scrollIntoView` nearest on each step (useFocusGroup.ts:310)
  - A6 nav: `useFocusGroup`; vertical, horizontal, grid, grid-linear, both
  - A7 current: `current` to `aria-current`
  - A8 selection: display only (`selected` to `aria-selected`); state is the caller's, through `ItemBinding`
  - A16 `asChild`; A20 `option` when selectable and no other role
- absent: A1, A2, A3, A5, A9-A15, A17-A19, A21-A23

### DragHandle / DropIndicator / DragPreview — @dxos/react-ui
- file: react-ui/src/components/DragHandle/DragHandle.tsx:47, :138, :167; LOC 230
- status: live; parts, not a container
- consumers: 9 files: react-ui-list 3, react-ui-mosaic 2, plugin-inbox, plugin-kanban, plugin-navtree, react-ui-board
- aspects: A11 pointer source only, binding is the caller's; A12 keyboard moves `up` / `down` with live-region announcements (:56, drag.ts:13)
- absent: everything else

### SearchList / SearchPanel — @dxos/react-ui-search
- file: react-ui-search/src/components/SearchList/SearchList.tsx:60; LOC 621 (SearchPanel 41)
- status: live
- consumers: SearchList 16 files: plugin-space 5, plugin-projects 2, plugin-search 2, drawing-app, plugin-connector, plugin-game, plugin-illustrator, plugin-inbox, plugin-navtree, plugin-routine. SearchPanel 2, both plugin-mobile. `useSearchListResults` 15
- data in: children; filtering is a separate hook over `items: T[]`
- aspects:
  - A2 props and context; A4, A6, A8 (highlight), A16: from Picker
  - A18 search: debounced `onSearch` (:76); fuzzy `command-score` in `useSearchListResults` (hooks/useSearchListResults.ts:40); `Group` heading
  - A20: listbox on Viewport (:235), group, `status` for Empty
  - A22: `Empty`, rendered by the caller's own condition
- absent: A1 (Picker's registry), A3, A5, A7, A9-A15, A17, A19, A21, A23
- SearchPanel is a fixed Panel layout of SearchList; no behaviour of its own

### PickerButton / IconPicker — @dxos/react-ui-pickers
- file: react-ui-pickers/src/components/PickerButton/PickerButton.tsx:34, IconPicker/IconPicker.tsx; LOC 105 + 48
- status: live
- consumers: IconPicker 3 (plugin-space 2, plugin-file-system 1); PickerButton only through IconPicker
- data in: `values: readonly string[]`
- aspects: A6 nav: Ark Menu with `columns={6}`; A8 single `string` as a checked menu item; A16 `Component` prop; A19 grid; A20 menu roles (Ark)
- absent: all others

### HuePicker — @dxos/react-ui-pickers
- file: react-ui-pickers/src/components/HuePicker/HuePicker.tsx; LOC 101
- status: live
- consumers: 7: plugin-space 2, shell 2, plugin-client, plugin-file-system, plugin-voxel
- data in: fixed hue list in `ColorPicker.HueGrid`
- aspects: A6 `SwatchGrid` roving tabindex, index arithmetic, clamps; A8 single, follows focus; A19 grid; A20 radiogroup/radio
- absent: all others

### EmojiPickerBlock / EmojiPickerToolbarButton — @dxos/react-ui-pickers
- file: react-ui-pickers/src/components/EmojiPicker/EmojiPicker.tsx:36, :99; LOC 204
- status: live; consumers: Block 2 (plugin-client, shell), ToolbarButton 1 (shell)
- data in: emoji-mart's own database, lazily loaded
- aspects: A6, A18, A19, A20: emoji-mart, not inspected; A8 single `string`
- absent: the rest

---

## Duplicates

1. **Two generic selection hooks.** `react-ui-list/src/hooks/useListSelection.ts:62` and `react-ui/src/hooks/useSelectionModel.ts:41`.
   - Value: `string | undefined` or `Set`, against always a `Set`.
   - Plain click in multi: the first toggles, the second selects alone (Cmd/Ctrl toggles, Shift adds).
   - Follow-focus: only the first. No-op suppression: the second in both modes, the first in single only.
   - Controlled test: the first latches on the prop key's presence, the second uses `valueProp ?? internal`.
   - Production users: 3 files against react-ui-board only.
2. **Shift-click means three things.** Range in zag `extended` (UL:87) and Tree (T:376); one id added in `useSelectionModel` (:82); ignored in `useListSelection`. S4 has range modes but no gesture.
3. **Single-selection adapters over the same zag value.** `react-ui-list/.../Listbox.tsx:57` maps undefined to undefined (uncontrolled); OL:150 and `selection.ts:37` map it to `[]` (controlled). Clearing behaves differently; see hazard 1.
4. **Controllable state, four ways.** `useControllableState` (react-hooks), `useControlledState` (react-hooks), and the same hand-written latch copied into `useListSelection.ts:71-85` and `useListDisclosure.ts:80-97`.
5. **Input-driven option lists.** Picker/SearchList (P:230) and Ark's `react-ui/src/components/Combobox`. Combobox has an items collection and its own filter; Picker has a DOM registry and leaves filtering to a hook with different matching (fuzzy against substring).
6. **Disclosure, three ways in one package.** `useListDisclosure` (unused), `Collapsible` in OL:271, zag plus atoms in Tree. react-list adds a fourth at ListItem.tsx:88.
7. **Drag preview and drag source plumbing.** `useReorder.ts:217-281` and T:1100-1137 repeat the same `effectAllowed = 'move'` listener, `setCustomNativeDragPreview` with offset 20, `createRoot` + `flushSync`. Differences: only useReorder has `'clone'` and sets the preview width; only Tree copies the icon SVG.
8. **Drag auto-scroll.** `useReorderAutoScroll` (useReorder.ts:437) in OrderedList; mosaic Container calls `autoScrollForElements` itself; Tree has none.
9. **Moving focus by geometry against by index.** `findNearest` over rects (spatial.ts:39), zag grid collection by column count (UL:170), `SwatchGrid` index steps (ColorPicker.tsx:313). Three rules for a tile grid's Up and Down.
10. **"Next id, clamped".** `advance()` (useArticleKeyboardNavigation.ts:19) and Picker's inline arithmetic (P:266, P:275). Entry without a current item is the same in both.
11. **"Is this event from a control in the row".** `isFromControl` (grid.ts:48), `isInnerControl` (T:130), `isTextEntry` (useFocusGroup.ts:74), `isEditable` (grid.ts:32). Four selector lists that disagree: `isInnerControl` omits links and `[tabindex]`, `isFromControl` exempts Editable previews.
12. **SearchList re-publishes Picker's contexts.** SearchList.tsx:120-141 copies both contexts field by field; the types in `SearchList/context.ts` repeat `Picker/context.ts`.
13. **Two Listbox components, same name.** react-ui (item object, `string[]`) and react-ui-list (id, `string`). SyncTargetsDialog and FilterPopover import the lower one to get multiple selection.

---

## Headless already

| Unit | Path | Signature (short) | Consumers |
| --- | --- | --- | --- |
| `useReorderList` / `useReorderItem` | react-ui-list/src/hooks/useReorder.ts:112, :359 | `({ items, getId, onMove, axis, readonly, canDrop, dragPreview }) => { controller, active }`; `(controller, id) => { rowRef, handleRef, state, closestEdge }` | OrderedList, SlideGallery |
| `useReorderAutoScroll` | useReorder.ts:437 | `() => RefCallback` | OrderedList |
| `useVirtualRows` | react-ui/src/components/Listbox/virtual.tsx:169 | `({ mode, count, overscan, pinned, measure, rows }) => { listRef, spans, spacer, scrollToIndex, … }` | Listbox, Tree. Independent of Listbox in code, but exported only from its namespace |
| `useFocusGroup` | react-primitives/react-focus/src/useFocusGroup.ts:123 | `({ axis, itemSelector, tabBehavior, memorizeCurrent, cyclic, tabbable, ignoreKeys }) => { ref, onKeyDown, onFocus, data-* }` | 6 files: Focus, Main, react-ui-board ×2, Masonry, useListNavigation |
| `findNearest` | react-primitives/react-focus/src/spatial.ts:39 | `(from, candidates, direction) => T \| undefined`; pure | useFocusGroup |
| `useSelectionModel` | react-ui/src/hooks/useSelectionModel.ts:41 | `({ mode, value, defaultValue, onSelect }) => { value, select, toggle, extend, clear, bind }` | react-ui-board |
| `useListSelection` | react-ui-list/src/hooks/useListSelection.ts:62 | `({ mode, value, onValueChange, followsFocus }) => { bind, clear }` | 3 |
| `useListNavigation` | react-ui-list/src/hooks/useListNavigation.ts:103 | `({ mode, axis }) => { containerProps, itemProps }` | 1 |
| `useListDisclosure`, `useListGrid`, `useStableIds` | react-ui-list/src/hooks | - | 0 |
| `Selection` | react-ui-attention/src/types/Selection.ts | `resolve`, `toggle`, `toAnchors`, `getValue`; pure, React-free entrypoint `/types` | `/types` Selection: 14 files; `useSelection` 26, `useSelectionActions` 12 |
| `ViewState.Manager` + `define` | react-ui-attention/src/types/ViewState.ts:117, :65 | per-(aspect, contextId) atoms, `memory` / `local` backends, follow | `useViewState` 28, `useViewStateActions` 29 |
| `ScrollPosition.aspect` + `ScrollScope` | types/ScrollPosition.ts:28, components/ScrollScope/ScrollScope.tsx:21 | keeps ScrollArea positions per object | plugin-deck |
| `advance` / `useArticleKeyboardNavigation` | react-ui-attention/src/hooks/useArticleKeyboardNavigation.ts:19, :63 | pure `({ ids, currentId, delta })` | plugin-inbox 2, plugin-tasks, plugin-trip |
| `TreeModel`, `createStaticTreeModel`, `filterTreeModel`, `createTreeWalkAtom` | react-ui-list/src/components/Tree/ | atom families to rows; no JSX (the walk is not exported from the package) | static model: 5 packages; filter: 1 |
| `useSearchListResults` | react-ui-search/src/components/SearchList/hooks/useSearchListResults.ts:40 | `({ items, filter, fuzzy, extract, minScore }) => { results, query, handleSearch }` | 15 |
| `Focus.bindItem` / `ItemBinding` | react-ui/src/components/Focus/Focus.tsx:208, :199 | binding to element props | mosaic Tile, Masonry, FeatureKanban |

A23 exists only as `ViewState`. No container in this scope reads or writes it; plugins wire selection by hand between `useSelection` and a container's props.

---

## Bugs/hazards

Items 1, 2 and 5 are fixed on this branch; the text describes the code before.

1. **react-ui-list Listbox cannot be cleared through `value`.** `Listbox.tsx:57` passes `undefined` on, and zag treats that as uncontrolled (`bindable.mjs:13`, `value !== void 0`), so it falls back to its internal value. A parent that goes from an id to `undefined` shows the internal value instead of nothing. Call sites differ: `value={selected ?? ''}` avoids it (echo-sqlite-demo ListView.tsx:46, RecordingList.tsx:113, TelemetryPanel.tsx:65); `?? undefined` does not (react-ui-mcp ToolList.tsx:65, react-ui-introspect ToolList.tsx:59, ui-template renderer.tsx:277). `useListSelection.ts:67-70` documents this same trap.
2. **`useSearchListResults` drops the query when `items` changes identity.** Effect at :51-54. The input's text is separate state in `SearchList.Root` (:68), so it keeps showing the query while the list is unfiltered. Reachable from live data: CollectionArticle.tsx:145-167 builds `items` from an atom.
3. **`defaultValue` is wiped on mount in PickerButton and HuePicker.** `useEffect(() => setValue(valueProp), [valueProp])` (PickerButton.tsx:54, and the same line in HuePicker.tsx) sets an uncontrolled value to `undefined`. No production call found passes `defaultValue`, so it is latent.
4. **`Focus.Item` drops a caller's `onKeyDown`.** Focus.tsx:178 overrides whatever is in `rest`, unlike `Focus.Group`, which chains it. In CardTile (`react-ui-card/src/components/CardTile/CardTile.tsx:53-67`) `Mosaic.Tile asChild` puts the binding's `onKeyDown` on `Focus.Item`, so a `binding.onActivate` would fire on click but not on Enter. FeatureKanban.tsx:59-78 re-applies the handler on the inner element.
5. **Picker has incomplete combobox ARIA.** Focus stays on the input, but nothing sets `aria-activedescendant`, `role=combobox`, `aria-controls` or option ids (P:326-341, P:394-416), so the highlight is not announced. DESIGN.md says it uses `aria-activedescendant`; the code does not. All 16 SearchList files inherit this.
6. **Tree `multiple` ignores Shift+Arrow as an extension.** zag extends the selection (tree-view.machine.mjs:159-162), but `handleSelectionChange` (T:408-419) reports one node with `current: true`, and modifiers are recorded only from pointer-down (T:261). The consumer sees a plain selection.
7. **Selection modes are silently incompatible.** `Selection.resolve` (Selection.ts:66) returns the default when the stored mode differs, and `getValue` (:97) reads only `multi`. A `single()` write is invisible to `useSelection(id)`, whose default mode is `multi`.
8. **`useViewState` returns the previous context's value for one render** when `contextId` changes: it copies into `useState` and refreshes in an effect (view-state-hooks.ts:41-51), though the manager exposes an atom.
9. **SearchList.Root's controlled `value` has no change callback.** `onChange: undefined` (SearchList.tsx:71), so typing changes nothing until the parent updates from the debounced `onSearch`. No production call passes `value`; latent.
10. **Windowed Listbox counts children, zag counts items.** `count: rows.length` (UL:305) against collection indices (UL:192). Groups, `Empty` or a separator as direct children shift the target of `scrollToIndex`. Content also passes no `pinned` row, so the `aria-activedescendant` row can be unmounted; Tree pins it. Latent, as no production Listbox passes `virtual`.
11. **`useReorderList`'s `canDrop` cannot accept foreign items.** The monitor will take a foreign payload (useReorder.ts:167), but `findIndexFromPayload` returns -1 for it (:153) and the drop is discarded without a callback. The option reads as if transfer were supported.
12. **OrderedList falls back to index ids** (OL:37). After a move the ids stay with positions, so row state, `open` and selection follow the slot rather than the item. `useStableIds` exists for this and has no production user.
13. **`getCurrentItem` ignores `itemSelector`** (focus.ts:224; called at useFocusGroup.ts:93), while the memory is written with it (:349). The memorized item is lost if a selected member sits inside another focusable or group. Whether mosaic Board's grid mode hits this: unknown.
14. **Leftovers.** `List.theme.ts` keeps slots for Listbox, OrderedList, Combobox, ItemContent and Empty; only `pickerItem` is used, and `listSlots` has no consumer. `Picker.Item`'s comment says any `tabIndex`, `-1` included, steals focus (P:387), then sets `-1` (P:414); the `preventDefault` on mousedown is what protects focus.
