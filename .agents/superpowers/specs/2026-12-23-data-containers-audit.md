# Data containers and aspects: audit and unification proposal

- **Date:** 2026-12-23
- **Status:** audit complete; the proposal in section 7 is waiting for a decision
- **Evidence:** eight notes in [`2026-12-23-data-containers-audit/`](2026-12-23-data-containers-audit/), with a file and line for each claim

## 1. Findings

A data container renders N items from a collection and owns some of the interaction over them. This audit covers the `react-ui-*` packages, `lit-grid`, and every container in `packages/plugins`.

1. **The duplication is in the aspects, more than in the containers.** The code has 4 row virtualizers, 5 follow-the-tail algorithms, 12 drag implementations and 5 incompatible clipboards.
2. **The headless layer exists, but the containers do not use it.** `useListDisclosure` and `useListGrid` have no consumers. `useSelectionModel` is documented as "the selection model every collection shares", and only the spatial Board uses it.
3. **Plugins repeat what the containers leave out.** Six virtual stacks in plugins are nearly the same component. Reorder-to-ECHO is written 14 times.
4. **One of those repeats loses data.** Reordering a section in a stack removes it (section 6, bug 1).
5. **A layout DSL alone would not simplify most plugin containers.** In 12 containers read in full, layout is 27% of the lines. State, toolbar and data wiring are another 27%, and they shrink only when the aspects are shared.

### Method

The audit is from reading source and counting imports. One claim was run as a test: bug 1. Nothing was checked in the running app. The shape labels in section 5 have about a 10% error rate, measured on a sample of 30.

## 2. Aspects

| Id | Aspect | Implementations today | Best base to keep |
| --- | --- | --- | --- |
| A1 | Collection model | Arrays with `getId`; `ListModel`, `LogBuffer`, `TranscriptModel`, `TreeModel`, `BoardModel`, Ark collections | `ListModel`, plus insert, remove and move |
| A2 | Reactivity | Props, atoms, `useObject`, `subscribe` | Atoms at the model, `useObject` in the row |
| A3 | Virtualization | 4 row engines, plus `lit-grid`, react-virtualized and CodeMirror | `useWindow` for feeds, `useVirtualRows` for lists (section 7) |
| A4 | Scroll control | 5 follow-the-tail algorithms and 8 unconditional jumps to the end; 3 or 4 edge auto-scrolls | `useFollow`, `edgeVelocity` |
| A5 | Paging | `useVirtualizerPagination`, `FeedModel.more`, 3 hand-written in plugins | `useVirtualizerPagination` |
| A6 | Focus and arrow keys | 7 in the list family, 6 in the feed family, 3 for cells | `useFocusGroup`; zag for listbox and tree |
| A7 | Current item | `currentId` on Mosaic, `current` on Listbox, index state in Timeline | An id, never an index |
| A8 | Selection | 5 state owners in lists, 7 shapes in grids, 4 more in feeds | `useSelectionModel`, plus an ordered range |
| A9 | Expansion | `useListDisclosure` (unused), `Collapsible`, Tree atoms, a `collapsed` set in TaskList | A set of ids, with the rules of `useListDisclosure` |
| A10 | Inline edit | 3 commit contracts: on close, on blur, live draft | `GridCellEditor` with `editorKeys` |
| A11 | Drag and drop | 12 | `Dnd.Root` with `resolveDrop`; `useReorderList` |
| A12 | Ordering | Drop target to index written 7 times; 14 commits to ECHO | None: needs one move contract |
| A13 | Transfer between containers | Mosaic `onTake` then `onDrop`; Tree scopes | None: must become one commit |
| A14 | Cut, copy, paste | 5 or more, none can read another's block | Canvas-editor shape: codec, session copy, system text |
| A15 | Create, delete, undo | 3 history implementations; 11 undoable deletes against 13 files with a raw delete | `useHistory<T>`; `SpaceOperation.RemoveObjects` |
| A16 | Custom rendering | Children, `Tile`, render props, HTML strings, node registry, Surface | `Tile` with `Focus.ItemBinding` |
| A17 | Resize | 5 handles, 2 of them with keyboard support | `BoardGuides` behaviour |
| A18 | Sort, filter, group, search | `useSearchListResults`, `usePersistentQuery`, `filterTreeModel`, 4 local text filters | `usePersistentQuery` and `useSearchListResults` |
| A19 | Layout strategy | Linear, tree, columns, tracks, masonry, spatial, document | Keep all: this is where containers really differ |
| A20 | ARIA | Role derived from selection in 4 places | One helper from mode to roles |
| A21 | Actions and hotkeys | `MenuBuilder`; hand-matched chords in 4 editors | `MenuBuilder`; the canvas `keys.ts` table |
| A22 | Loading, empty, error | `Status.Empty` 77 times, and 4 other forms | `Status.Empty`, `Status.Deferred` |
| A23 | View state kept on navigation | `ViewState` only; no container reads it itself | `ViewState` as an optional backing store |

### The seams that already work

- **`Focus.ItemBinding`** (`react-ui/src/components/Focus/Focus.tsx:199`). Mosaic tiles, Masonry and FeatureKanban all take one binding per item, as `itemProps(id)`.
- **`useFocusGroup`** (`react-primitives/react-focus`). It moves focus by DOM geometry, so one hook serves lists, grids and masonry.
- **`FrameStack`** in plugin-studio. It is 75 lines, because navigation, selection and drag all come from OrderedList. Other plugin containers should look like this.

## 3. Containers and their aspects

● present, ○ left to the host (the container only shows it or reports it), blank absent, ? not determined. "Present" includes behaviour the container inherits. In column 2 it includes plain props. Numbers are the aspect ids above. The table has 60 rows.

| Container | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| **Lists and pickers** | | | | | | | | | | | | | | | | | | | | | | | |
| Listbox (react-ui) | ● | ● | ● | ● |  | ● | ● | ● |  |  |  |  |  |  |  | ● |  | ● | ● | ● | ● | ● |  |
| Listbox (react-ui-list) | ● | ● | ● | ● |  | ● | ● | ● |  |  |  |  |  |  |  | ● |  | ● | ● | ● | ● | ● |  |
| OrderedList | ● | ● | ● | ● |  | ● | ● | ● | ● |  | ● | ○ |  |  |  | ● |  |  | ● | ● | ● | ● |  |
| Tree | ● | ● | ● | ● |  | ● | ● | ● | ● |  | ● | ○ | ● |  |  | ● |  | ● | ● | ● | ● | ● | ○ |
| Picker | ● | ● |  | ● |  | ● |  | ● |  |  |  |  |  |  |  | ● |  |  |  | ● |  |  |  |
| SearchList / SearchPanel |  | ● |  | ● |  | ● |  | ● |  |  |  |  |  |  |  | ● |  | ● |  | ● |  | ● |  |
| StatusList |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  | ● | ● |  |  |  |
| List (react-list) |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |  | ● |  |  |  | ● |  |  |  |
| PickerButton / IconPicker |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  | ● |  |  | ● | ● |  |  |  |
| HuePicker |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |
| EmojiPicker |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  | ● | ● | ● |  |  |  |
| CommandPopover |  |  |  | ● |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |
| SuggestionPopover | ? | ? |  | ● |  | ● | ● |  |  |  |  |  |  |  |  |  |  | ● | ? | ● | ? | ? |  |
| NumericTabs |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| ToolList |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  | ● |  | ● |  |  |  |
| ToolResults |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  | ● |  | ● |  | ● |  |
| TaskList | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● | ○ |  | ● | ● | ● |  | ● | ● | ● | ● |  | ○ |
| TaskHistory |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  | ● |  |  |  |
| TaskQuestion | ? | ? |  |  |  |  |  |  |  | ● |  |  |  |  |  | ? |  |  | ? | ● | ? | ? |  |
| Form list fields | ? | ? |  |  |  | ● | ? |  | ● | ? | ● | ? |  |  | ? | ? | ? | ● | ? | ● | ? | ● |  |
| RangeList | ? | ? |  |  |  | ● | ● | ● |  |  |  |  |  |  | ● | ? |  |  |  | ● | ? | ● |  |
| **Stacks, boards and tiles** | | | | | | | | | | | | | | | | | | | | | | | |
| Mosaic.Stack | ● |  |  | ● |  | ○ | ● | ○ |  |  | ● | ○ | ● |  |  | ● | ● |  | ● | ● |  |  |  |
| Mosaic.VirtualStack | ● |  | ● | ● | ● | ○ | ● | ○ |  |  | ● | ○ | ● |  |  | ● |  |  | ● | ● |  |  |  |
| Board (kanban) | ● | ● |  | ● |  | ● |  | ○ |  |  | ● | ● | ● |  | ● | ● |  |  | ● | ? | ● |  |  |
| SearchStack | ? |  | ● | ? |  | ● | ● |  |  |  |  |  |  |  |  | ● |  |  | ? | ? |  |  |  |
| Masonry | ● |  |  |  |  | ● |  | ○ |  |  |  |  |  |  |  | ● |  |  | ● | ● |  | ● | ● |
| Board (spatial) | ● |  |  | ● |  | ● |  | ● |  |  | ● | ● |  |  | ● | ● | ● |  | ● | ● | ● |  | ● |
| GridEditor | ● |  |  |  |  | ● |  | ● |  | ● | ● | ● |  |  | ● | ● | ● |  | ● | ● | ● |  |  |
| GridView |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| SlideEditor | ? | ? |  |  |  | ● | ? | ● |  | ● |  |  |  |  | ● | ● |  |  | ? | ● | ● |  |  |
| Gameboard |  | ● |  |  |  |  |  |  |  |  | ● | ○ |  |  |  | ● |  |  | ● |  |  |  |  |
| Dashboard |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| **Feeds, chat and trace** | | | | | | | | | | | | | | | | | | | | | | | |
| Window | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  |  | ● |  |  | ● |  |  |  |  |
| MessageList | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  | ● |  | ● | ● | ● | ● |  | ● |
| Outline |  |  |  | ○ |  | ● | ● |  |  |  |  |  |  |  |  | ● |  | ● | ● | ● |  |  |  |
| Minimap |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| ChatThread | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  | ● |  | ● |  |  | ● |  | ● |  | ● |
| Thread.Messages |  | ● | ● | ● |  |  | ● |  |  | ● |  |  |  |  |  | ● |  | ● | ● | ● | ● |  |  |
| Transcription | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  | ● |  | ● |  | ● | ● |  | ● |  |  |
| Timeline (commits) | ● |  | ● | ● |  | ● | ● | ● |  |  |  |  |  |  |  |  |  |  | ● | ● |  | ● |  |
| Gantt |  |  |  | ● |  | ● | ● | ● |  |  |  | ● |  |  |  |  |  |  | ● | ● | ● |  |  |
| ProcessTree | ● |  | ● |  |  | ● | ● | ● | ● |  |  | ● |  |  |  |  |  | ● |  | ● | ● |  |  |
| TracePanel |  |  |  | ● |  |  |  | ● | ● |  |  |  |  |  |  |  |  | ● |  |  | ● |  |  |
| ServiceList |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  | ● |  |  |  |  |  |  |  |
| Logger | ● | ● |  | ● |  | ● | ● | ● | ● |  |  |  |  | ● |  |  |  | ● |  | ● | ● | ● | ● |
| **Grids and calendars** | | | | | | | | | | | | | | | | | | | | | | | |
| DxGrid | ● | ● | ● | ● |  | ● | ● | ● |  | ● |  |  |  |  |  | ● | ● |  | ● | ● | ● |  |  |
| Grid | ● | ● | ● | ● |  | ● | ● | ● |  | ● |  |  |  |  |  | ? | ● |  | ● | ● | ● |  |  |
| Table / DynamicTable | ● | ● | ● | ● |  | ● | ● | ● |  | ● |  | ● |  | ● | ● | ● | ● | ● | ? | ● | ● | ● | ● |
| Sheet | ● | ● | ● | ● |  | ● | ● | ● |  | ● |  | ● |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● |
| TableEditor | ● | ● |  |  |  | ● | ● | ● |  | ● |  | ● |  | ● | ● | ● |  |  | ● | ● | ● |  |  |
| Calendar.Grid |  |  | ● | ● |  | ● | ● | ● |  |  |  |  |  |  |  |  |  |  | ? |  | ● |  |  |
| Calendar.Week | ? |  |  | ? |  |  |  |  |  |  | ● | ○ |  |  | ● | ? | ● |  | ● |  |  |  |  |
| Timeline (plot) | ? |  |  | ● |  | ● | ● | ● |  |  |  |  |  |  |  | ● |  | ● | ● | ● | ? |  |  |
| **Graphs, facts and documents** | | | | | | | | | | | | | | | | | | | | | | | |
| VirtualList (rdf) |  |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| EntityBrowser | ? |  | ● | ● |  | ● | ● | ● |  |  |  |  |  |  |  | ● |  | ● | ● | ? | ● | ● |  |
| FactViewer | ? | ? | ● | ? |  | ● |  | ● |  |  |  |  |  |  |  | ? |  | ● | ● | ● | ? | ● |  |
| Hypercube | ● | ? |  | ● |  |  | ? | ● | ● |  |  |  |  |  |  | ● |  | ? | ● | ● | ? | ? |  |
| Graph | ? | ● |  |  |  |  |  | ○ | ● |  | ● |  |  |  |  | ● |  |  | ● |  | ? |  |  |
| Tree (d3) |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  | ● |  | ● |  |  |
| DocumentEditor | ? | ? |  | ? |  | ● |  |  |  | ? |  |  |  |  | ● | ● |  |  | ? | ? | ● | ? |  |

Not in the table: `Focus.Group`, `DragHandle`, `CardTile` and `Message.Tile` are parts, not containers. `TableWidget` inherits TableEditor, and `TemplateEditor` inherits GridEditor. `Terminal` and `SpanTreeView` hold no items. `Chain`, `Mesh` and `TypeFilter` were not mapped. The canvas is covered in [note 5](2026-12-23-data-containers-audit/5-document.md), by layer.

### How each container implements the main aspects

| Container | Virtualization | Arrow keys | Selection | Drag and order |
| --- | --- | --- | --- | --- |
| Listbox, both | `useVirtualRows` | zag, active descendant | zag, `string[]` or one id | none |
| OrderedList | `useVirtualRows` | zag | zag, one or range | `useReorderList`; host commits |
| Tree, TaskList, ProcessTree | `useVirtualRows` | zag, roving | atom per path | Tree drag; host commits |
| Picker, SearchList | none | own key handler | highlight only | none |
| Mosaic stacks | TanStack | host adds `Focus.Group` | host, by `itemProps` | `Dnd.Root`; host commits |
| Kanban Board | none | `Focus.Group` | host, by `itemProps` | `Dnd.Root`; host or adapter |
| Masonry | none, every tile mounts | `useFocusGroup` | host, by `itemProps` | none |
| Spatial Board | none | own cell search | `useSelectionModel` | `Dnd.Root` with a resolver |
| GridEditor | none | arrows move the cell, not focus | own, multiple | pointer capture |
| MessageList, ChatThread | `useWindow` | own | context, unused in production | none |
| Thread.Messages | TanStack | none | none | refuses drops |
| Timeline (commits) | `useWindow` | own | one index | none |
| Logger | none | zag | `Set<number>` | none |
| Table, Sheet | `lit-grid` | `lit-grid` | cell range; Table adds a row set | none |
| TableEditor | none | own | rectangular block | menu only |
| Calendar.Grid | react-virtualized | own | date and range | none |
| rdf VirtualList | TanStack | none | none | none |

## 4. Containers defined in plugins

[Note 8](2026-12-23-data-containers-audit/8-components.md) lists all 341 plugin containers with the components each one renders, as `plugin/container/component`.

| Plugin containers | Built on | What each one writes again |
| --- | --- | --- |
| InboxStack, EventStack, PostStack, SubscriptionStack, SegmentStack, SearchResultStack | VirtualStack | Focus and scroll scaffold ×6, Enter to click ×6, current-id guard ×5, `setCurrentId` in the tile ×7 |
| ConversationStack | Mosaic.Stack | Scroll to a new message, focus the editor, expansion |
| StackArticle, NotebookStack | Mosaic.Stack | The same `onDrop`; move up, move down, add after |
| KanbanBoard, FeatureKanban, TopicBoard, PipelineComponent | Kanban Board | Item handler ×3, column handler ×3 |
| MailboxArticle, CalendarArticle, TripArticle, TaskSetArticle | the above | Selection, j/k keys, detail navigation, action switch |
| TypeArticle, ObjectMasonryArticle, MagazineArticle, commerce SearchArticle | Masonry | Current state copied into tile data, open handler, sort and search |
| GalleryArticle, VariantGallery, CardMasonry, ResearchArticle | Masonry | Selection, delete, empty state |
| StoryboardArticle, SlideGallery, FrameStack | OrderedList, Listbox | Little; FrameStack writes nothing again |
| NavTree, L0Menu | Tree; own drag | Two drag implementations for one sidebar |
| PullRequestsArticle, TaskSetArticle | Listbox, TaskList | The same filter, sort and group atom |
| DeckViewport, Matrix, ChatPlane | Mosaic.Stack | Scroll to plank, own keys. Matrix and ChatPlane are used only in stories |
| About 45 smaller lists | Listbox, SearchList, Tree, OrderedList, DynamicTable | Listed in [note 6](2026-12-23-data-containers-audit/6-plugins.md) |

Repeats across plugins:

| Repeat | Count |
| --- | --- |
| `Ref[]` resolved to live objects in an atom | 16 |
| Reorder committed to ECHO | 14 |
| Selection written, by 4 different routes | 35 places |
| Tile-level `setCurrentId` | 9 |
| Raw delete with no undo | 13 files |
| j/k navigation | 4 articles; the other lists lack it |

## 5. Plugin layouts

The census covers 341 containers in 89 plugins, 59,799 lines, median 110.

| Shape | Containers | Can a declarative layout describe it? |
| --- | --- | --- |
| Settings, form, dialog, delegate | 98 | Yes, once labels, reads and form rows exist |
| List, gallery, detail, dashboard | 79 | Mostly, once rows, queries and Surface exist |
| Card | 32 | Yes, with Surface and object reads |
| Master-detail, tabs, chat, board | 43 | The frame only; the body stays a component |
| Widget | 61 | The frame only; almost no layout inside |
| Chrome | 28 | No |

Of 432 distinct component tags, 331 appear in one container only. Any DSL therefore needs an escape to a named component from the first version.

`ui-template` already has the right core: a plain `Node` tree, with XML as one way to write it. Eight things stop it from describing real containers:

1. No `query` or `ref` binding. 47% of containers read ECHO.
2. No translated labels. 63% use them.
3. No `surface` or component node.
4. A row event does not say which row it came from.
5. A `let` inside a collection is shared by every row.
6. Selectable lists cannot draw custom rows.
7. An async operation replaces the whole UI state with a Promise.
8. An unknown attribute is accepted silently.

These are gaps in the model, not in the syntax. Moving to TSX would not close them.

## 6. Bugs found on the way

All ten are fixed on this branch, separately from the unification. The table describes the code before the fixes, and its line numbers refer to that code.

| # | Bug | Where |
| --- | --- | --- |
| 1 | **Reordering a stack section deletes it.** ECHO's `splice` returns the stored form of a ref. Putting that back fails validation, after the removal has been committed. | `StackArticle.tsx:77, 90, 103, 139`; the same call in `NotebookStack.tsx:87` and `PipelineProperties.tsx:66` |
| 2 | **Stored HTML injection in tables.** Array values, select titles and column titles go into HTML without escaping. Anyone who can write to a shared space can reach it. | `table-presentation.ts:211, 256, 270, 391`, rendered at `dx-grid.ts:1532` |
| 3 | **Delete, Backspace or paste on a column header changes the first data row.** | `TableContent.tsx:328` |
| 4 | **A sorted table validates a different row from the one it writes.** | `table-model.ts:817` and `:866` |
| 5 | **Saving the sync-targets dialog unchanged can remove every target.** It copies the query result before the query has loaded. | `SyncTargetsDialog.tsx:59` |
| 6 | **Dropping a pipeline column on an object card stack removes the column.** The source removes it before the target accepts it, and this target ignores it. | `useEventHandlerAdapter.ts:59`, `ObjectCardStack.tsx:45` |
| 7 | **Clearing a controlled selection does nothing.** | `react-ui-list` `Listbox.tsx:57`, `TaskList.tsx:245` |
| 8 | **Resizing a grid row overwrites row sizes with column sizes.** | `dx-grid.ts:1185` |
| 9 | **SearchList drops its query when the items refresh**, while the input still shows it. | `useSearchListResults.ts:51` |
| 10 | **Picker and SearchList do not announce the highlighted option** to screen readers. | `Picker.tsx:326` |

For bug 1 the test ran `arrayMove(refs, 0, 2)` on a saved object holding `[a, b, c]`. It threw `Schema validation failed — refs.2` and left `[b, c]`. An array of structs that contain refs failed the same way, and an array of plain structs did not. The test covered the ECHO call, not the three containers. Notebook cells are affected when they hold a ref, as a cell with a `source` does.

The notes list about 90 more hazards that were reported from reading and not checked a second time.

## 7. Proposal

### Three ways to do it

**1. Contract first, then one aspect at a time (recommended).** Define a small `Collection` contract and one hook per aspect. Then replace the internals of the existing containers, one aspect per PR. Public container APIs mostly stay.
- For: each PR is small and deletes code. Phases 1 and 2 also remove the causes of bugs 1, 6 and 7. The hooks already exist in part.
- Against: old and new implementations live side by side for a time.

**2. One new collection engine.** Build a single `Collection` component with pluggable layouts, and move every container onto it.
- For: the cleanest result, with one place for everything.
- Against: it replaces the inbox, chat, tables and task lists together. Feeds measure rows and hold an anchor, while grids address cells. One engine would need modes for each.

**3. Adopt one outside library for all aspects**, such as Ark/zag collections with TanStack.
- For: less code to own.
- Against: zag already covers listbox and tree here. It does not cover tail-following, ECHO moves, drops between containers, or spatial layouts, which is where most of the duplication is.

### The contract

```ts
/** What changed, as the model knows it. Extends today's ListChange. */
type CollectionChange =
  | { type: 'insert'; ids: readonly string[]; before?: string }
  | { type: 'remove'; ids: readonly string[] }
  | { type: 'move'; ids: readonly string[]; before?: string }
  | { type: 'update'; ids: readonly string[] };

/** Every container binds to this. An array with getId adapts to it. */
type Collection<T> = {
  readonly ids: Atom.Atom<readonly string[]>;
  readonly item: (id: string) => Atom.Atom<T | undefined>;
  readonly subscribe: (listener: (change: CollectionChange) => void) => () => void;
};

/** What an aspect returns: props for the container and for each item. */
type Aspect = {
  readonly containerProps?: HTMLAttributes<HTMLElement>;
  readonly itemProps?: (id: string) => Focus.ItemBinding;
};

/** One move, within or between collections. Committed whole or not at all. */
type Move = {
  readonly ids: readonly string[];
  readonly from: string;
  readonly to: string;
  /** Insert before this id; absent means at the end. */
  readonly before?: string;
};
```

`Move` names a neighbour by id, not an index. That removes the off-by-one cases that seven handlers solve differently today. The ECHO implementation of `Move` lives in one place and makes fresh refs, so no caller can repeat bug 1.

### The aspect hooks

| Hook | Replaces |
| --- | --- |
| `useSelectionModel` | `useListSelection`, Table `SelectionModel`, the feed, Logger and Timeline sets. Click replaces, Cmd toggles, Shift selects a range in collection order. An optional `ViewState` store keeps it across navigation |
| `useCursor` | Current-id guards, `setCurrentId` in tiles, Enter to click, j/k. Built on `useFocusGroup` |
| `useMove` | 7 index derivations and 14 commits. Pointer and keyboard moves both end in one `Move` |
| `useWindow` | TanStack in Mosaic and rdf. `useVirtualRows` stays for Listbox and Tree until `useWindow` has pinned rows and gaps |
| `useFollow` | The 5 tail algorithms and 8 jumps. It must first work without a virtualizer |
| `useDisclosure` | `useListDisclosure`, TaskList `collapsed`, local expansion state |
| `useHistory` | The 3 undo stacks, starting with the two in memory |
| `useClipboard` | Per-type codecs, with plain text and TSV on the system clipboard |
| `useEdgeScroll` | The hand-written edge auto-scrolls |

### What happens to the containers

| Action | Containers |
| --- | --- |
| Merge | The two Listboxes. `Stack` and `VirtualStack`, with windowing as an option. Picker, SearchList, CommandPopover, SuggestionPopover and the editor menu, over one input-driven option list |
| Build on another | OrderedList becomes Listbox with `useMove`. Kanban Board becomes a row of Stacks. The six plugin stacks become one Stack and six tiles. Thread.Messages moves to `useWindow` with `useFollow` |
| Delete | `SearchStack`, `react-list` after its 2 consumers move, rdf `VirtualList`, `NumericTabs`, `ObjectCardStack` after its 2 mounts move |
| Rename | Kanban `Board` to `Kanban`; d3 `Tree` to `TidyTree`; plot `Timeline` to `EventTimeline` |
| Keep, and share only hooks | Tree, Masonry, spatial Board, GridEditor, MessageList, Table, Sheet, TableEditor, Calendar, Gantt |
| Leave out | Canvas, Graph, DocumentEditor, Terminal, Hypercube. They can share `keys.ts`, `useHistory` and the clipboard shape |

After this a container is a layout strategy plus parts. The strategies are linear, tree, columns, tracks, masonry, spatial and document.

### The layout DSL

Extend `ui-template`; do not start another one. Keep the `Node` tree as the model, and XML as its text form. Close the eight gaps in section 5, starting with `query`, `label`, `surface` and `component`. A list article would then read like this:

```xml
<panel use="inbox.subscriptions as subs">
  <header><actions from="subs.actions" /></header>
  <body>
    <show when="subs.items">
      <stack items="subs.items" selection="multi" cursor="detail" virtual="true">
        <component name="inbox.SubscriptionTile" item="item" />
      </stack>
      <fallback><empty label="subscriptions.empty" /></fallback>
    </show>
  </body>
</panel>
```

`selection`, `cursor` and `virtual` name the aspect hooks. That is why the aspects come first: the DSL can offer as an attribute only what a hook already does. The syntax here is a sketch and does not parse today.

### Order of work

| Phase | Content | Proves |
| --- | --- | --- |
| 0 | Fix bugs 1 to 6, with a test for each | Safe on its own |
| 1 | `useMove` and one ECHO commit; move StackArticle, NotebookStack, Pipeline and Kanban onto it | The `Move` contract |
| 2 | One selection hook and `useCursor`; merge the two Listboxes | Rules for click, Shift and clearing |
| 3 | One plugin stack replacing six; `useFollow` without a virtualizer | The amount of code removed |
| 4 | Windowing: pinned rows, gaps and moves in `useWindow` | Whether one row engine is enough |
| 5 | DSL pilot on settings, a dialog and one list | Whether plugin layouts get shorter |

Phase 2 changes what a click does in some lists, and phase 3 touches the inbox. Both need a before-and-after check in the app. No screen should look different.

### Open decisions

1. Which of the three ways to take.
2. Shift-click: range everywhere, as proposed, or keep "add one" on the spatial Board, which has no linear order.
3. Whether the DSL pilot belongs to this work or to the existing MOSAIC project, which owns `ui-template`.
