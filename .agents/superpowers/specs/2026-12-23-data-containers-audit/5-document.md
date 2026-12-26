# Audit 5 — document, task, rdf, explorer, introspect, slides, components, experimental, graph, canvas (layers only)

Paths are relative to `packages/ui/` unless they start with `plugins/` or `tools/`. Consumer counts: files that import
the package (`git grep "@dxos/<pkg>['/]"`), outside the package itself, that also name the symbol; stories are left out
of the count unless stated. No build or test was run: hazards are read from the source, not reproduced.

Short names: TL = `react-ui-task/src/components/TaskList`.

## react-ui-task

### TaskList — @dxos/react-ui-task
- file: `TL/TaskList.tsx:214` (Root), `:356` Viewport, `:427` Content, `:530` Item; ~3,330 LOC in the dir
- status: live
- consumers: 4 — plugin-assistant `Chat.tsx`, plugin-tasks `TaskRow.tsx` and `TaskSetArticle.tsx`, `tools/session-board/src/Board.tsx`. plugin-projects `ProjectArticle` uses only the tree-model/hierarchy helpers.
- data in: `tasks: readonly Task.Task[]` (`TaskList.tsx:77`), optional `groups: readonly TaskGroup[]` (`:94`)
- A1 model: ECHO tasks to `StaticTreeModel` (`TL/tree-model.ts:197`); `buildTaskForest` (`:75`), `buildTaskGroups` (`:57`), `buildStatusGroups` (`:145`)
- A2 reactivity: `useObject(task)` per row (`TaskList.tsx:547`), `useQuery` for people (`:304`) and artifacts (`:722`), `Obj.tagsAtom` (`:758`); open/current pushed into model atoms (`TL/TaskTreeNode.tsx:161,178`)
- A3 virtualization: `virtual='measured'` on Tree (`TaskTreeNode.tsx:346`)
- A4 scroll: Viewport `rows` caps the height only (`TaskList.tsx:356`)
- A6 nav: Tree's own; adds Shift+Arrow to nudge and Tab/Shift+Tab to indent/outdent (`TaskTreeNode.tsx:202-252`)
- A7/A8: single `selected` id mirrored to the model's `current` (`TaskTreeNode.tsx:154-170`); a separate host-owned multi set `checked` (`TaskList.tsx:126,188`)
- A9 expansion: `collapsed` set, the inverse of Tree's `open`; controlled or not (`TaskList.tsx:258-283`)
- A10 edit: none in the row; `TaskList.Editor` pane (`TL/TaskListEditor.tsx:132-271`), field menus (`TL/TaskField.tsx:38`)
- A11/A12: Tree DnD (`TaskTreeNode.tsx:257,347-353`); emits `TaskPlacement`, the host commits `onTaskMove`
- A14 clipboard: file paste in the Editor (`TaskListEditor.tsx:310`), copy mnemonic (`TL/TaskRowCells.tsx:95`)
- A15 create: Editor; no undo; delete only as a contributed action
- A16 rendering: fixed cells picked by `columns: TaskColumn[]`, plus `renderAspect`
- A18 grouping: by status or host groups (`tree-model.ts:57,145`)
- A19 layout: CSS grid, named tracks from `buildGridTemplate` (`TaskList.tsx:394`)
- A20 ARIA: tree (from Tree). A21 actions: `getTaskActions` to menu items (`TaskList.tsx:654-703`)
- A23 persistence: the host's (`plugins/plugin-tasks/src/containers/TaskSetArticle/TaskSetArticle.tsx:238,405`)
- absent: A5, A13, A17, A22

### TaskHistory — @dxos/react-ui-task
- file: `react-ui-task/src/components/TaskHistory/TaskHistory.tsx:109`; 169 LOC. status: live
- consumers: 2 — plugin-tasks TaskArticle, session-board
- data in: `entries: readonly Task.HistoryEntry[]`, `limit = 5`
- A18: newest-first sort and limit. A20: list/listitem
- absent: all others (read-only log)

### TaskQuestion — @dxos/react-ui-task
- file: `react-ui-task/src/components/TaskQuestion/TaskQuestion.tsx:61`; 232 LOC. status: live (TODO at `:60`: move to react-ui-assistant)
- consumers: 5 — Chat.tsx, plugin-assistant QuestionCard, plugin-projects DecisionLedger, plugin-tasks TaskArticle, session-board
- data in: the question's options
- A10: free-text answer. A20: `list` of buttons; no arrow navigation
- absent: A3–A9, A11–A15, A17, A18, A23

Not read in detail: TaskProperties, TaskEditorFields, TaskProgress (no external consumer).

## react-ui-document (private; its only consumer is a plugin-markdown story)

### DocumentEditor
- file: `react-ui-document/src/components/DocumentEditor/DocumentEditor.tsx:105`. status: experimental / story-only
- consumers: 0 (plus `MarkdownArticle.stories.tsx`)
- data in: a Wordgard document; not an item list. Widgets are portals from `useSyncExternalStore` (`:175,:228`; `extensions/widgets.ts:31,111`)
- A6: `escapeFocus`/`returnFocus` (`extensions/escape.ts:13,28`). A15 undo: Wordgard history (`extensions/basic.ts:66`). A16: `reactWidget`. A21: toolbar atom
- absent: A3, A5, A7–A9, A11–A13, A17, A18, A23. A14: unknown (Wordgard internals)

### SuggestionPopover
- file: `react-ui-document/src/components/SuggestionPopover/SuggestionPopover.tsx:155`; 207 LOC. status: story-only
- data in: `items: SuggestionItem[]` from `getItems` in `useSuggestions` (`:56`)
- A4: `scrollIntoView` (`:188`). A6: hand-rolled index, arrows clamp, no Home/End (`:89`). A7: numeric `current`. A18: trigger match (`extensions/suggestions.ts:37`). A20: listbox/option (`:170,195`), no `aria-activedescendant` on the editor, no label
- absent: A3, A5, A8–A17, A23

### TableWidget
- file: `react-ui-document/src/components/TableWidget/TableWidget.tsx:94`; 175 LOC. status: story-only
- data in: a table node converted to `MarkdownTable` (`table.ts:197`); over 50 cols or 100 rows it falls back to a plain table (`table.ts:108-117`)
- every aspect comes from react-ui-editor's `TableEditor`

## react-ui-rdf

### VirtualList
- file: `react-ui-rdf/src/components/VirtualList/VirtualList.tsx:37`; 88 LOC. status: live
- consumers: 1 external (stories-brain OntologyPanel); internally EntityBrowser and FactViewer
- data in: `count`, `getKey`, `renderItem`
- A3: tanstack `useVirtualizer` (`:42`), overscan 8. A4: `scrollToIndex` for `activeIndex` (`:57`). A16: `renderItem`
- absent: everything else

### EntityBrowser
- file: `react-ui-rdf/src/components/EntityBrowser/EntityBrowser.tsx:245`; ~607 LOC. status: live
- consumers: 2 — plugin-agent AgentKnowledge, stories-brain KnowledgePanel
- data in: `cards: readonly EntityCardModel[]`
- A3: VirtualList. A4: scroll reset (`:123`) and `activeIndex`
- A6: `Focus.Group`/`Focus.Item` within a column; left/right between columns by `querySelector` on `data-testid` (`:83,:170,:284-290`)
- A7: `path: BrowseSelection[]` (`:251`). A8: single; follows focus through a native `focusin` listener (`:130-143`)
- A16: EntityCard/KnowledgeCard. A18: text filter per column (`:52,:101`) plus TypeFilter. A19: Miller columns. A21: close action. A22: `Status.Empty` (`:187`)
- absent: A5, A9–A15, A17, A23. A2: plain props

### FactViewer
- file: `react-ui-rdf/src/components/FactViewer/FactViewer.tsx:92`; 349 LOC. status: live
- consumers: 4 — plugin-brain FactsCompanion, stories-brain FactPanel and FactsModule, stories-meeting FactsPanel
- data in: `facts: Fact.Fact[]`
- A3: VirtualList over groups. A6/A8: one `Listbox.Root` per group (`:270`), no callback. A18: filter and group by subject. A19: list or graph (`:240`). A20: many listboxes. A22: `Status.Empty` (`:208`)
- absent: A5, A7, A9–A15, A17, A23

### TypeFilter
- file: `react-ui-rdf/src/components/TypeFilter/TypeFilter.tsx:36`; 92 LOC; no external consumer. ToggleGroup plus overflow Menu (A8 multi, A18)

## react-ui-explorer

### Hypercube
- file: `react-ui-explorer/src/components/Hypercube/Hypercube.tsx:98` (Root), `:220` (Viewport); ~1,134 LOC. status: live
- consumers: 3 — plugin-devtools ServiceHypercube, plugin-explorer HypercubeView, plugin-routine PipelinePanel
- data in: `source: HypercubeSource { getNode, getEdges }` (`model/types.ts:68`)
- A1: lazy graph source. A4: `scrollIntoView` on new columns (`Hypercube.tsx:678`)
- A8: multi per column; shift/meta click is `additive` (`NodeCard.tsx:158`, `ListCard.tsx:72`), pure `selectNode` (`model/columns.ts:222`)
- A9: selecting expands the next column (`columns.ts:189`). A16: NodeCard/ListCard. A19: linked columns with FLIP. A20: `role=group`, no composite pattern
- absent: A3, A5, A6 (no key handling at all), A10–A15, A17, A23

## react-ui-introspect (sole consumer: plugin-devtools ToolsExplorerContainer)

### ToolList
- file: `react-ui-introspect/src/components/ToolList/ToolList.tsx:43`; 80 LOC. data in: `tools: Record<string, ToolEntry>`
- A6/A8/A20: Listbox. A18: sorted by name. Absent: the rest

### ToolResults / ResultTable
- file: `react-ui-introspect/src/components/ToolResults/ToolResults.tsx:48,90`; 289 LOC. data in: `result: unknown` flattened to rows
- A6/A20: Listbox. A18: substring filter over `JSON.stringify` (`:105,:162`). A22: loading, error and empty. Absent: the rest
- ToolsExplorer (`ToolsExplorer.tsx:26`) is the master/detail host; Picker (`Picker.tsx:21`) is a Combobox

## react-ui-slides

### SlideEditor
- file: `react-ui-slides/src/components/SlideEditor/SlideEditor.tsx:143` (Root), `:493` (Content), `:606` (RegionFrame); ~840 LOC. status: live
- consumers: 1 — plugin-presenter SlidePreview
- data in: `value: string` (markdown) parsed to placed regions
- A6: Tab only; every cell is `tabIndex=0`. A8: `selection: readonly string[]`, shift/meta/ctrl toggle (`:613-620`)
- A10: Enter or double-click opens a region, Escape restores focus (`:517-560`). A15: `useHistory<Snapshot>` (`:168`); Delete clears
- A16: `renderSlide`. A20: `role=grid` with `aria-multiselectable` (`:570`) but no rows or arrow keys. A21: MenuBuilder toolbar
- absent: A3–A5, A9, A11–A14, A17, A18, A22, A23

### TemplateEditor
- file: `react-ui-slides/src/components/TemplateEditor/TemplateEditor.tsx:59`; 319 LOC. status: live
- consumers: 2 — plugin-presenter SlideEditorArticle, TemplateArticle
- a thin extension of react-ui-grid-layout's `GridEditor`; aspects are GridEditor's. A good reuse precedent

`SlideDeck.tsx` is only position/footer contexts. The deck list and gallery live in plugin-presenter.

## react-ui-components

### NumericTabs
- file: `react-ui-components/src/components/NumericTabs/NumericTabs.tsx:23`; 93 LOC. status: story-only, 0 consumers
- data in: `length: number`. A6/A8: hand-rolled arrows (`:30-50`), selection follows. A20: none
- absent: the rest

Not containers: TogglePanel (`:49`, one Ark Collapsible; live), ProgressMeter (`:52`; live), TextBlock (no consumers).

## react-ui-experimental

No data-driven containers: visualisations only. Consumers: plugin-assistant ChatStatus, plugin-calls AgentAvatar, react-ui-canvas-compute Scope.

## react-ui-graph

### Graph
- file: `react-ui-graph/src/components/Graph/Graph.tsx:233`; 235 LOC plus the d3 renderer and projectors. status: live
- consumers: devtools ObjectsGraph and NetworkArticle; plugin-explorer ForceGraph, Lattice, Visualization, ExplorerArticle; echo-sqlite-demo GraphView; docs
- data in: `model?: GraphModel.GraphModel<Node, Edge>` (`:39`)
- A2: `model.subscribe` (`:153`). A11: node move, and a link gesture (`graph/projector/graph-drag.ts:33`)
- A8: none held; `onSelect(node, event)` only (`:44`), the host keeps the state. A16: `renderNode`/`applyNode`. A19: projector (force and others). A9: cluster collapse in the projector (`:97`)
- absent: A3–A7, A10, A12–A15, A17, A18, A20 (no key handling or roles in Graph.tsx), A22, A23

### Tree (d3)
- file: `react-ui-graph/src/components/Tree/Tree.tsx:40`; 91 LOC plus ~900 in `layout/`. status: live
- consumers: 1 non-story — react-ui-rdf FactViewer
- data in: `data: TreeNode`
- A9: internal `collapsed` set, `initialCollapsed` only (`layout/TidyTree.tsx:54`). A19: tidy, radial or edge bundling. A21: `onNodeClick`
- absent: the rest. Shares a name, but no code, with react-ui-list's Tree

### Mesh
- file: `react-ui-graph/src/components/Mesh/Mesh.tsx`; 151 LOC; story-only, 0 consumers. Not read.

## Canvas layers

Importing files, `.ts`/`.tsx`, tests and stories included: react-ui-canvas has 92 in react-ui-canvas-editor, 70 in plugin-canvas, 12 in react-ui-canvas-compute, 9 in plugin-debug, and a few each in plugin-uml, plugin-code, plugin-projects, plugin-brain, plugin-code-graph and plugin-devtools. react-ui-canvas-editor has 22 in plugin-canvas and one to four in each of eight others.

### Selection
- state: `Atom<ReadonlySet<ElementId>>` per view (`react-ui-canvas/src/engine/atoms.ts:162,215`); writes through `SelectionCommands` (`engine/controller.ts:192,306`), which refuses to select when read-only
- click: Shift toggles, plain replaces, plain on a selected item keeps the selection so it can drag (`hooks/canvas/usePointerMachine.ts:676`)
- marquee: pure, generic, keyed `marqueeSelection<T>` (`utils/marquee.ts:27`), used in 2D (`usePointerMachine.ts:1475`) and 3D (`three/Interaction3D/Interaction3D.tsx:1766`)
- rows to canvas: `selectRows` handles range, meta and replace over a Set (`utils/view-tree.ts:347`)
- serves lists: `marqueeSelection` as is, since 'replace' and 'toggle' are the list operations too

### Keyboard
- pure table `KEY_BINDINGS` (`react-ui-canvas/src/model/keys.ts:48`), `matchesBinding` (`:94`), `keyAction` (`:106`), `shortcutLabel` (`:148`), `shortcutFor` (`:160`). No UI imports
- interpreters: `hooks/canvas/useSceneKeys.ts:73` (2D), `three/Interaction3D/useSceneKeys3D.ts:38`. Both ignore events from hosted controls: 2D in the caller (`components/Canvas/CanvasRoot.tsx:525-538`), 3D inside the hook (`:84`)
- command table: `buildCommands` (`react-ui-canvas-editor/src/editor/commands.ts:120`) makes one table that serves the bar, the context menu and `keyCommand(event)`
- serves lists: yes, for cancel, delete, open, copy, cut, paste, duplicate, undo, redo, select-all

### Clipboard
- engine: an in-memory fragment, `copySelection` (`react-ui-canvas/src/utils/clipboard.ts:62`), `pasteFragment` (`:113`), `duplicateSelection` (`:143`)
- editor: `.dx` text on the system clipboard plus a module-level session copy, `copyFragment` (`react-ui-canvas-editor/src/editor/clipboard.ts:54`), `pasteInto` (`:78`), `sessionClipboard` (`:45`); wiring in `editor/aspects/commands.ts:51-86`
- serves lists: the shape (codec, session copy, system text, permission fallback) is generic; the code is scene-typed

### Drag
- one `Drag` union in an atom (`react-ui-canvas/src/engine/atoms.ts:43`), driven by pointer events (`usePointerMachine.ts`, 1,727 LOC). Pragmatic DnD is used only for palette drops (`hooks/canvas/useNodeDrop.ts:28`)
- edge pan: `useEdgePan` (`hooks/canvas/useEdgePan.ts:51`) over the pure `edgeVelocity(rect, point)` (`utils/edge-pan.ts:22`)
- serves lists: `edgeVelocity` only

### Undo
- engine: `createLocalHistory` (`react-ui-canvas/src/engine/history.ts:128`): patches, merge key, 500 ms window, limit 100, restores selection
- editor: `createHistory` (`react-ui-canvas-editor/src/editor/history.ts:81`): no merge and no limit; stacks kept in WeakMaps for the session (`:32,:44`); used by plugin-canvas `use-canvas-editor.ts:92` and ComputeBoard `:62`

### Item registry
- `NodeDef` (`react-ui-canvas/src/model/registry.ts:64`), `NodeDefSpec` (`:164`), `createNodeRegistry(types, prototypes)` (`:174`), with `extends` inheritance; defaults in `components/SceneLayer/registry.ts:199,484`
- per kind: schema, component, create, default/min/max size, editable `parts`, form `fields`, toolbar, palette group, shortcut key
- serves lists: a worked example of A16 plus A15 and A10 by item type; the fields are canvas-specific

### Editor inspectors (the canvas's own list containers)
- LayersInspector (`react-ui-canvas-editor/src/components/inspectors/LayersInspector/LayersInspector.tsx:81`; 206): OrderedList, multiple selection, reorder, `Editable` rename
- ObjectsInspector (`ObjectsInspector.tsx:47`; 186): OrderedList, `readonly`, rename
- ViewsInspector (`ViewsInspector.tsx:110`; 352): Tree, multiple selection, `filterTreeModel`, DnD. It hand-keeps open state in a ref keyed by path (`:156`), pushes `current` into atoms in an effect (`:189`) and finds double-clicked rows through `data-object-id` (`:240`)

## Duplicates

1. **Three virtualizers.** `react-ui-rdf/src/components/VirtualList/VirtualList.tsx:42` (tanstack), `react-ui-mosaic/src/components/Mosaic/Stack.tsx:301` (tanstack, doubles the count for drop placeholders, pagination) and `react-ui/src/components/Listbox/virtual.tsx:169` (own code; shared by Listbox, OrderedList and Tree, and pins the focused row). VirtualList's doc says it copies Mosaic's without `Dnd.Root`. Only the Listbox one keeps the roving tab stop mounted.
2. **Tree host glue.** TaskList (`TL/TaskTreeNode.tsx:154-180`) and ViewsInspector (`ViewsInspector.tsx:156-215`) both rebuild a `StaticTreeModel` on each change, then push selection into `current` atoms in an effect and keep open state outside the model. TaskList stores `collapsed`; ViewsInspector stores `open` by path.
3. **Miller columns.** EntityBrowser (`EntityBrowser.tsx:245`) and Hypercube (`model/columns.ts:222`). EntityBrowser: single selection, arrow keys, virtual. Hypercube: multi, no keyboard, not virtual. Both cut the path when an earlier column changes.
4. **Undo.** `react-ui-canvas/src/engine/history.ts:128`, `react-ui-canvas-editor/src/editor/history.ts:81` and `react-ui-grid-layout/src/components/GridEditor/history.ts:27`. Patches with merge and limit; documents without either; snapshots with a step key and limit 100.
5. **Undo/delete/escape key handler.** `SlideEditor.tsx:538-560` and `react-ui-grid-layout/src/components/GridEditor/GridEditor.tsx:1032-1040` match Cmd+Z/Y by hand, and both restate the chord as a menu `keyBinding` (`SlideEditor.tsx:342`, `GridEditor.tsx:635`). `keys.ts:48` already has the table form.
6. **Two clipboards in the canvas pair**: `react-ui-canvas/src/utils/clipboard.ts:62` (in memory) and `react-ui-canvas-editor/src/editor/clipboard.ts:54` (system). Other separate ones: `react-ui-editor/src/components/TableEditor/TableEditor.tsx:876`, react-ui-table `TableContent.tsx:347`, ui-editor `blocks/selection.ts:166`.
7. **Suggestion menus.** `react-ui-document/src/components/SuggestionPopover/SuggestionPopover.tsx:56,155` and `react-ui-editor/src/components/EditorMenuProvider/popover.ts:218` with `EditorMenuProvider.tsx:162`. Two editors, two engines, two hand-rolled arrow handlers; neither uses Listbox navigation.
8. **Hover intent.** `TL/anchor-hover.ts:26` and `lit-ui/src/dx-anchor/dx-anchor.ts:35-110`: same timers and document listeners. The TODO at `anchor-hover.ts:25` says so.
9. **Edge auto-scroll.** `react-ui-canvas/src/utils/edge-pan.ts:22` (48 px zone, squared speed, 300 ms ramp), `react-ui-board/src/components/Board/Board.tsx:1097` (88 px, max speed 8), and pragmatic's `autoScrollForElements` in `react-ui-list/src/hooks/useReorder.ts:441` and `react-ui-mosaic/src/components/Mosaic/Container.tsx:249`.
10. **Toggle/range selection.** `SlideEditor.tsx:613`, Hypercube `NodeCard.tsx:158`, `GridEditor.tsx:234`, `usePointerMachine.ts:676`, `view-tree.ts:347`. The modifier differs: shift, meta and ctrl all toggle in SlideEditor; on the canvas only Shift toggles; in ViewsInspector Shift is a range and Meta toggles.
11. **Inline rename in an OrderedList row.** `LayersInspector.tsx:49-75` and `ObjectsInspector.tsx:141-166`. Layers also renames on Enter; Objects does not.
12. **Text filter.** `EntityBrowser.tsx:52,101`, `ToolResults.tsx:105,162`, FactViewer's grouping, `ViewsInspector.tsx:102,182`. Each keeps its own state and case-folded `includes`; only the last uses `filterTreeModel`.
13. **MCP envelope unwrapping.** `ToolResults.tsx:214-289` and `ToolsExplorer.tsx:217-257` (the comment says "Mirrors").

## Headless already

| Where | Signature | Consumers |
| --- | --- | --- |
| `react-ui-canvas/src/model/keys.ts:48-160` | `keyAction(event) => KeyAction`, `matchesBinding(event, binding)`, `shortcutLabel(binding)` | canvas 2D/3D, canvas-editor |
| `react-ui-canvas/src/utils/marquee.ts:27` | `marqueeSelection<T>(previous, hits, mode, key?) => T[]` | canvas 2D/3D |
| `react-ui-canvas/src/utils/edge-pan.ts:22` | `edgeVelocity(rect, point) => Point` | `useEdgePan` |
| `react-ui-canvas/src/engine/history.ts:128` | `createLocalHistory()`; atom state, merge key | canvas engine |
| `react-ui-grid-layout/src/components/GridEditor/history.ts:27` | `useHistory<T>(limit) => { canUndo, canRedo, record, undo, redo, clear }` | GridEditor, SlideEditor |
| `react-ui-canvas-editor/src/editor/commands.ts:120` | `buildCommands({ state, run, … }) => { commands, get, menuItems, keyCommand }` | canvas-editor |
| `react-ui/src/components/Listbox/virtual.tsx:169` | `useVirtualRows({ mode, count, overscan, pinned }) => VirtualRows` | Listbox, Tree (OrderedList per its doc) |
| `TL/hierarchy.ts:19-162` | `resolveTaskPlacement`, `resolveReparent`, `resolveIndent`, `resolveOutdent`, `resolveNudge`; typed to `Task.Task` | TaskList, plugin-projects (helpers) |
| `TL/tree-model.ts:57-197` | `buildTaskForest`, `buildTaskGroups`, `createTaskTreeModel`; typed to `Task.Task` | TaskList, plugin-projects (helpers) |
| `TL/anchor-hover.ts:26` | `new AnchorHover({ anchor, open, close })` | TaskList |
| `react-ui-explorer/src/model/columns.ts:169-295` | `centerColumns`, `expandedColumns`, `neighborColumn`, `selectNode`, `columnLinks` | Hypercube |
| `react-ui-document/src/extensions/suggestions.ts:37,166` | `matchSuggestion(state, triggers)`, `applySuggestion` | SuggestionPopover |

## Bugs/hazards

- `TL/TaskList.tsx:245`: `selected = selectedProp ?? selectedState`, and a click always sets `selectedState` (`:252`). A host that controls `selected` and clears it to `undefined` gets the last clicked row back as selected. `collapsed` (`:258`) handles this case on purpose. TaskSetArticle passes `selected={currentId}` (`TaskSetArticle.tsx:359`), so it is exposed.
- `ObjectsInspector.tsx:125,138`: `onValueChange` and the row's `onClick` both call `onSelect`; a click on an unselected row can fire it twice.
- `ObjectsInspector.tsx:122,140`: renders `OrderedList.DragHandle` in a `readonly` list with no move handler.
- `EntityBrowser.tsx:83,287`: production navigation depends on `data-testid`.
- `EntityBrowser.tsx:63`: row key `text:${text}`; two equal text values in one column collide.
- `EntityBrowser.tsx:203`: a text row is not a `Focus.Item`, so arrows skip it. Rows that are not mounted cannot take focus either.
- `FactViewer.tsx:270`: one Listbox per group, so arrows stop at the group edge; the selection reaches no callback. English strings are hard-coded (`:149-179,:208`).
- `SlideEditor.tsx:570`: `role=grid` without rows or arrow keys.
- `SuggestionPopover.tsx:170`: the listbox has no name, and the editor has no `aria-activedescendant`.
- `Hypercube.tsx:409,667`: the `refFor` callback map is never pruned.
- `react-ui-graph/src/graph/projector/graph-drag.ts:38,55-59`: `dragMod` unset means always MOVE; if a host sets it and the key is up, `mode` stays undefined and the drag only adds the `dragging` class.
- ProgressMeter assigns `ProgressMeter.displayName` twice (`:74,:246`); the inner component gets none.
- Docs and source disagree: `TL/hierarchy.ts:159` says Alt+Arrow, the handler uses Shift (`TaskTreeNode.tsx:212`); the comments at `hierarchy.ts:18` and `TaskListContext.ts:40` sit on the wrong symbol; `react-ui-canvas-editor/src/editor/aspects/commands.ts:94-96` stacks three comments for other functions above `mintedEntries`.
- Checked and not a bug: SlideEditor's undo is declared as a menu `keyBinding` and in `handleKeyDown`, but in react-ui-menu I found `keyBinding` read only to show the shortcut (`react-ui-menu/src/util.ts:29`, `ActionMenu.tsx:58`), so it should fire once.
