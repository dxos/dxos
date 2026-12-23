# 6. Data-driven containers defined in plugins and devtools

Scope: `packages/plugins/*`, `packages/devtools` (excluding the plugin-sheet grid). Paths are relative to `packages/plugins/` unless they start with `ui/`, `sdk/`, `core/` or `devtools/` (relative to `packages/`).

Method: read from source; nothing was built or run (this worktree has no `node_modules`). Consumer = file outside the component's own directory with a JSX/import/surface reference (`rg`, excluding stories, tests, `dist`, `index.ts`). LOC = all non-story, non-test `.ts`/`.tsx` in the component directory, so directories with several components are over-counted (noted).

## Base container usage (JSX occurrences, plugins + devtools/devtools, excluding stories/testing/dist)

| Base | Uses | | Base | Uses |
|---|---|---|---|---|
| Listbox.Root | 38 | | Focus.Group | 8 |
| Mosaic.Container | 20 | | Mosaic.VirtualStack | 7 |
| DynamicTable | 18 | | Board.Root | 6 (react-ui-mosaic Board: KanbanBoard, PipelineComponent, FeatureKanban, TopicBoard; react-ui-board: LightboxArticle, PortfolioDashboard; plus BoardArticle under the alias `BoardComponent`) |
| SearchList.Root | 16 | | OrderedList.Root | 6 |
| Masonry.Root | 15 | | Tree.Root | 6 |
| Mosaic.Stack | 13 | | TaskList.Root | 3 |
| MasterDetailTable | 9 | | Status.Empty | 77 |

## Full entries

### InboxStack — plugin-inbox
- file: plugin-inbox/src/components/InboxStack/InboxStack.tsx:162; 1103 LOC
- status: live
- consumers: 1 (MailboxArticle); `toStackTileData`/`getStackTileId` also used by TopicBoard
- data in: `items: InboxStackItem[]` (Message | MessageGroup)
- A1 collection: heterogeneous rows plus sections, flattened by `toStackTileData` (:371)
- A2 reactivity: per-message atom families (tags, star, inbox, unread)
- A3 virtualization: `Mosaic.VirtualStack`, estimateSize (:150)
- A4 scroll: own `useState` viewport + `getScrollElement`
- A5 paging: `pagination` prop (:317), spinner (:320)
- A6 nav: `Focus.Group`; Enter -> `document.activeElement.click()` (:275)
- A7 current: `currentId`; message id mapped to conversation id (:236-258); `handleCurrentChange` guard (:260)
- A8 selection: `itemProps`/`onActivate` emits `select` (:283-290), which no consumer handles
- A16 custom rendering: tile dispatch (:398), MessageTile (:478), ConversationTile (:645)
- A18 group: `getSection` (:192)
- A21 actions: `onAction` union
- A22: loading row only; empty state is in MailboxArticle
- absent: A9, A10, A11, A12, A13, A14, A15, A17, A23

### EventStack — plugin-inbox
- file: plugin-inbox/src/components/EventStack/EventStack.tsx:43; 164 LOC; live; consumers: 1 (CalendarArticle)
- data in: event array prop
- A3: VirtualStack (estimate 100); A4: `controllerRef.scrollToItem`; A6: Enter->click (:72); A7: guard (:51), tile `setCurrentId` (:126); A8: `itemProps` (:61), `select` unhandled (:64); A16: tile
- absent: A5, A9-A15, A17, A18, A22, A23

### PostStack / SubscriptionStack — plugin-magazine
- file: plugin-magazine/src/components/PostStack/PostStack.tsx:32 (152 LOC); plugin-magazine/src/components/SubscriptionStack/SubscriptionStack.tsx:38 (177 LOC)
- status: live; consumers: 1 each (FeedArticle; magazine SubscriptionsArticle)
- A3: VirtualStack; A6: Enter->click (PostStack:49, SubscriptionStack:57); A7: guards (:37, :45), tile `setCurrentId` (:95, :124)
- A4: `autoScroll={viewport}` although neither is draggable (:58, :66)
- A21: SubscriptionStack Sync/Delete menu, labels hard-coded in English (:128)
- absent: A5, A8-A15, A17, A18, A22, A23

### SegmentStack / OfferStack — plugin-trip
- file: plugin-trip/src/components/SegmentStack/SegmentStack.tsx:26 (94 LOC; tile in components/SegmentCard/SegmentCard.tsx:65); plugin-trip/src/components/OfferStack/OfferStack.tsx:107 (130 LOC)
- status: live; consumers: TripArticle; BookingSearch
- SegmentStack A3 VirtualStack; A6 Enter->click (:57); A7 guard (:33); A8 `itemProps` toggles select/deselect (:43)
- OfferStack: same shape on non-virtual `Mosaic.Stack`; no Enter handler, no `onCurrentChange`
- absent (both): A5, A9-A15, A17, A18, A23

### SearchResultStack — plugin-search
- file: plugin-search/src/components/SearchResultStack/SearchResultStack.tsx:30; 123 LOC; live; consumers: 1 (plugin-search SearchArticle)
- A3 VirtualStack; A6 Focus.Group + Enter->click (:38); A16 `CardContent` surface; A21 `useObjectMenuItems`
- A7: tile calls `setCurrentId` (:89) but the stack passes no `currentId`/`onCurrentChange`, so it is a no-op (see hazards)
- absent: A5, A8-A15, A17, A22, A23

### ConversationStack — plugin-inbox
- file: plugin-inbox/src/components/ConversationStack/ConversationStack.tsx:277 (Content), :202 (Root); 1468 LOC
- status: live; consumers: 1 (MessageArticle)
- data in: `items: MessageOrRef[]` via context
- A2: per-tile `useObject`; A9 expansion: `expanded: ReadonlySet<string>` owned by the article (:129), collapse/expand all; A16: draft composer vs read tile (:377)
- A4: hand-rolled scroll-to-new-item: DOM query by `data-object-id`, `scrollIntoView` re-pinned by ResizeObserver for 1s, MutationObserver to focus the editor (:298-333)
- A11 disabled (`draggable={false}`, :352); A21 per-message actions
- absent: A3 (non-virtual), A5, A6, A7, A8, A12-A15, A17, A18, A22

### MailboxArticle — plugin-inbox
- file: plugin-inbox/src/containers/MailboxArticle/MailboxArticle.tsx:86; 1067 LOC; live; surface-mounted
- data in: ECHO query over the mailbox feed
- A5: `usePagination` (:199-221), the only use of it in plugins; A6: `useArticleKeyboardNavigation` (:309); A7/A8: `useSelection(id,'single')` (:97) + `useDetailNavigation` (:290); A18: `groupByPriority` (:519), post filters (:594); A19: list/board switch (:430); A21: action switch (:311-399); A22: `Status.Deferred` (:429); A23: layout view-state aspect (:116-118)
- absent: A3 (in child), A9-A14, A17

### TopicBoard — plugin-inbox
- file: plugin-inbox/src/components/TopicBoard/TopicBoard.tsx:122; 603 LOC; live; consumers: 1 (MailboxArticle)
- A1: `BoardModel` built from props (:191); A5: own load-more and jump-to-head (:374-403); A6: `Board.Root navigation='grid'` (:277); A11: column handler (:240), item handler per column (:306); A12: columns only, no in-column item order; A13: cross-column transfer = retag
- absent: A9, A10, A14, A17

### CalendarArticle — plugin-inbox
- file: plugin-inbox/src/containers/CalendarArticle/CalendarArticle.tsx:53; 303 LOC; live; surface-mounted
- A2: TagIndex subscribe + reducer (:96-99), where MailboxArticle uses atom families for the same data; A6 j/k (:222); A8: single (:60) and range by inline `LayoutOperation.Select` (:130); detail nav (:138); A22 empty (:245)
- absent: A5, A9-A17, A23

### TripArticle — plugin-trip
- file: plugin-trip/src/containers/TripArticle/TripArticle.tsx:37; 312 LOC; live; surface-mounted
- A6 j/k (:146); A8 single (:46), inline Select (:84, :115); `showItem` twice (:101, :135); A15 delete clears selection (:115)
- absent: A5, A9-A14, A17, A22 (none seen), A23

### Magazine articles — plugin-magazine
- MagazineArticle containers/MagazineArticle/MagazineArticle.tsx:32 (423 LOC): Masonry; single selection (:45); `itemProps.onActivate` (:95); `current` baked into tile data (:82); bespoke empty with a TODO to factor out a common one (:114)
- SubscriptionsArticle:28: inline Select (:41); hand-rolled mobile/companion branching (:46-56) that `useShowItem` provides; `db.remove` (:75)
- FeedArticle:23 (130 LOC): current item is local `useState` (:25), not ViewState; no empty state
- absent in all three: A5, A6 j/k, A11-A14, A17

### TaskSetArticle — plugin-tasks
- file: plugin-tasks/src/containers/TaskSetArticle/TaskSetArticle.tsx:91; 916 LOC; live; surface-mounted, embedded by ProjectArticle
- base: `TaskList` (react-ui-task)
- A2 + A18: `useArrangedTasks` atom (:519), `usePersistentQuery` (:449); A6 j/k (:317); A8: single (:226), multi via `useCheckedTasks` (:473); A9: `useTaskSetExpanded` persisted (:408); A12: MoveTask op with synchronous commit (:287-315); A15: undoable ops; A23: sort/group/milestone/expanded in ViewState
- absent: A3, A5, A14, A17

### NavTree (NavTreeContainer / L1Panel / L0Menu) — plugin-navtree
- file: plugin-navtree/src/containers/NavTreeContainer/NavTreeContainer.tsx:98 (396 LOC); components/Sidebar/L1Panel.tsx:61, L0Menu.tsx:318 (Sidebar dir 828 LOC)
- status: live; consumers: surface-mounted; L0Menu/L1Panel by NavTree
- data in: app-graph nodes
- A1: react-ui-list `Tree.Root` (L1Panel:153); A9: `navTreeOpenAspect` (capabilities/state.ts:98); A11: `monitorForElements` (:260) and `resolveDrop` (:60); L0Menu has its own pragmatic-dnd (:175-230) and insert index (:336-354); A12: `onRearrange`; A21: node actions; A22 `Status.Empty` (L1Panel:110); hover prefetch (:334)
- absent: A3, A5, A8 multi, A14
- `experimental/Tree.tsx` (249 LOC) is story-only

### KanbanBoard — plugin-kanban
- file: plugin-kanban/src/components/KanbanBoard/KanbanBoard.tsx:53; 423 LOC + hooks; live; consumers: 1 (KanbanArticle)
- A1 `BoardModel`; A11/A12: `useKanbanItemEventHandler.ts:29`, `useKanbanColumnEventHandler.ts:25` (writes projection options and `arrangement.order`); A13 cross-column; A15 undoable remove; A16 `CardContent` surface (KanbanCard.tsx:31); A22 bespoke (:96)
- absent: A5, A8, A9, A14, A17

### FeatureKanban — plugin-code; PipelineComponent — plugin-pipeline
- plugin-code/src/components/FeatureKanban/FeatureKanban.tsx:150 (217 LOC; consumer SpecFeatures): `BoardModel` (:165), `useListSelection` (:159), own item handler (:112), columns not droppable (:183), Escape clears (:79)
- plugin-pipeline/src/components/PipelineComponent/PipelineComponent.tsx:84 (312 LOC; consumer PipelineArticle): the only plugin user of `useEventHandlerAdapter` (:87), with `as any` (:90-93); no item reorder (TODO, PipelineColumn.tsx:35)

### StackArticle — plugin-stack; NotebookStack — plugin-script
- plugin-stack/src/containers/StackArticle/StackArticle.tsx:29 (244 LOC; surface-mounted); plugin-script/src/components/NotebookStack/NotebookStack.tsx:37 (446 LOC; consumer NotebookArticle)
- base: `Mosaic.Stack`, draggable
- A9: StackArticle collapsed is local `useState` (:33); A11/A12: near-identical `onDrop` (StackArticle:57-83, NotebookStack:63-93); StackArticle also has move-up (:85), move-down (:98), add-after (:123); A15: delete unlinks the ref, no undo (:111); A2: resolve-refs atom (:232)
- absent: A3, A5, A6 j/k, A8, A14, A17, A18

### Object grids (ObjectMasonry, ObjectMasonryArticle, TypeArticle, CardMasonry) — plugin-space
- ObjectMasonry containers/ObjectMasonry/ObjectMasonry.tsx (dir 316 LOC; consumers TypeArticle, ObjectMasonryArticle); ObjectMasonryArticle.tsx:40 (consumer plugin-projects ProjectBranchArticle ×2); TypeArticle.tsx:66 (dir 721 LOC; surface-mounted); components/CardMasonry/CardMasonry.tsx:45 (127 LOC; plugin-tasks TaskArtifacts, TaskAttachments)
- A8 multi: ObjectMasonryArticle:60, TypeArticle:95; `current` baked into tile data (ObjectMasonryArticle:83, TypeArticle:265); modifier click selects, plain click opens (ObjectMasonry.tsx:21-31)
- A15: TypeArticle deletes via undoable `RemoveObjects` (:152-161); A18: sort by label + `useSearchListResults`, the same block in both (TypeArticle:78-91, ObjectMasonryArticle:46-58); A19: TypeArticle masonry/table/duplicates, layout is local `useState` (:70), not persisted; A22: distinguishes "none" from "no match"
- absent: A5, A6 j/k, A11-A14, A17

### CollectionArticle / ObjectCardStack — plugin-space
- CollectionArticle.tsx:36 (177 LOC): SearchList filter + Mosaic.Stack; `role='button'` card, onClick only (:104); no focus, selection or empty state
- ObjectCardStack.tsx:32 (92 LOC): `@deprecated` but live, mounted twice in SpaceSurfaces.tsx; renders the multi selection as forms; empty = `Banner` (:60)

### Studio (StoryboardArticle, FrameStack, GalleryArticle, VariantGallery) — plugin-studio
- StoryboardArticle.tsx:47 (383 LOC): splitter master/detail; `useSelection` single (:78), `useShowItem` (:87), `Status.Empty` (:171), delete by `db.remove` (:121)
- FrameStack.tsx:25 (75 LOC): thin OrderedList wrapper with nav, selection and DnD all from the base; the cleanest container in scope
- GalleryArticle.tsx:68 (182 LOC): Masonry + `useListSelection` multi in local state (:84), manual delete (:101-122), bespoke empty (:158)
- VariantGallery.tsx:64 (94 LOC): Masonry, selection by `itemProps`, bespoke empty (:70)

### SlideGallery — plugin-presenter
- file: plugin-presenter/src/components/SlideGallery/SlideGallery.tsx:52; 200 LOC; live; consumers: 1 (Deck)
- A6/A7/A8: Listbox tiles; A11/A12: `useReorderList`/`useReorderItem` (:83, :154), the only plugin use of the headless reorder hooks directly; A19 tile width; A21 context menu id, double-click presents
- absent: A3, A5, A14, A18

### ChatPlane — plugin-assistant
- file: plugin-assistant/src/components/ChatPlane/ChatPlane.tsx; 864 LOC
- status: exported as a package subpath (src/ChatPlane.ts) but story-only in this repo: no other file renders it
- A4: recenter + ResizeObserver (:323-342); A6: `useListNavigation` horizontal (:344) plus own arrow stepping (:90-99); A8: `useListSelection` (:345); A11/A12: Mosaic handler reading the active gap rather than the drop target (:427-449), plus custom axis-locked preview; A19 snap strip

### DeckViewport — plugin-deck
- file: plugin-deck/src/containers/Deck/DeckViewport.tsx; 1981 LOC in the file, 2987 in the dir; live; used inside the Deck dir only
- Mosaic.Stack horizontal, `draggable={false}` (:1925); A4 own scroll-to-plank (:1014-1113); A6 own key handling (:1565-1624); A17 `Mosaic.ResizeHandle` (:645) persisted by `plankSizing`; reads `role="listitem"` / `data-object-id` from the DOM (:665, :1068, :1596)
- components/Matrix/Matrix.tsx (207 LOC): second horizontal Mosaic stack with own `scrollTo` (:89-108). Story-only: exported, no non-story consumer

### PullRequestsArticle — plugin-github
- file: plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:72; 608 LOC; live; surface-mounted
- Listbox; A18: `usePersistentQuery` (:83), sort/group menus, `useArrangedRows` atom (:314); A22 none vs no match (:183); A23 persisted
- absent: A3, A5, A7 (not in ViewState), A8, A11-A15

### ObjectsTree / MasterDetailTable — devtools
- devtools/devtools/src/components/ObjectsTree.tsx:47 (703 LOC in the file; 3 consumers): react-ui-list Tree; own paging (:475), IntersectionObserver visibility (:221), filter, delete/restore, clipboard copy
- devtools/devtools/src/components/MasterDetailTable.tsx:23 (99 LOC; 9 uses): DynamicTable + JsonView detail; keeps the selected row object, not its id (:30)

## Remaining containers

| Name | Path | Base | Hand-rolled aspects |
|---|---|---|---|
| SubscriptionsArticle (inbox) | plugin-inbox/src/containers/SubscriptionsArticle/SubscriptionsArticle.tsx:83 | SearchList + Mosaic.Stack | multi select `useState<Set>` (:92), toggle (:106), select-all (:146) |
| NotificationsPanel | plugin-messenger/src/components/NotificationsPanel/NotificationsPanel.tsx:217 | VirtualStack | bespoke empty (:201), viewport state |
| ReviewPanel | plugin-projects/src/components/ReviewPanel/ReviewPanel.tsx:168 | Focus.Group + Mosaic.Stack | tile `setCurrentId` (:228), status filter/sort |
| CommentThreadList | plugin-review/src/containers/CommentsArticle/CommentThreadList.tsx:387 | plain `map` | current, scroll by `getElementById` (:383), filter |
| Home, NavBranch | plugin-mobile/src/components/{Home/Home.tsx:45,NavBranch/NavBranch.tsx:118} | SearchList + Mosaic.Stack | `role=button tabIndex=-1` tile, `registerItem`, duplicated (Home:92, NavBranch:172; both TODO "Use Mosaic.Focus") |
| SearchArticle (commerce) | plugin-commerce/src/containers/SearchArticle/SearchArticle.tsx:32 | Masonry | selection by inline Select (:74, :83), current in tile data |
| ResearchArticle | plugin-lighthouse/src/containers/ResearchArticle/ResearchArticle.tsx (949 LOC) | Masonry | selection (:153), sort/filter/pick (:277-353), layout switch |
| TracePanel (lighthouse) | plugin-lighthouse/src/components/TracePanel/TracePanel.tsx:357 | own `treegrid` | expansion set (:315), ARIA |
| ResultsMap, ModelPanel, ActiveFilters, ResearchList | plugin-lighthouse/src/components | own ARIA lists | nav, selection |
| BoardArticle | plugin-board/src/containers/BoardArticle/BoardArticle.tsx:54 | react-ui-board | resolve-refs atom, splice delete (:115; TODO undo) |
| LightboxArticle | plugin-studio/src/containers/LightboxArticle/LightboxArticle.tsx | react-ui-board | resolve-refs atom (:79) |
| PortfolioDashboard | plugin-finance/src/components/PortfolioDashboard | react-ui-board + DynamicTable | - |
| PipelineProperties | plugin-pipeline/src/containers/PipelineProperties/PipelineProperties.tsx | OrderedList | reorder (:63), delete (:116) |
| RangeList | plugin-sheet/src/containers/RangeList/RangeList.tsx:45 | OrderedList (no drag) | range selection (:52), Banner empty (:111) |
| Mixer | plugin-zen/src/components/Mixer/Mixer.tsx | OrderedList | reorder commit (:133) |
| StyleClassList | plugin-canvas/src/containers/CanvasProperties/StyleClassList.tsx | OrderedList | - |
| PdsBrowser | plugin-atproto/src/containers/PdsBrowser/PdsBrowser.tsx | OrderedList | multi-pane drill-down |
| FileTree (code) | plugin-code/src/components/FileTree/FileTree.tsx:67 | plain `ul` | tree build, sort, expansion, ARIA |
| FileTree (github), RepositoryFileTree (sandbox) | plugin-github/src/components/PullRequestFiles/FileTree.tsx, plugin-sandbox/src/components/RepositoryViewer/RepositoryFileTree.tsx | Tree | path-to-tree model |
| DebugPanelSidebar, PropertyTree | plugin-debug, devtools/devtools | Tree | - |
| CardGrid (PluginList, ServiceResults) | plugin-registry/src/components/CardGrid/CardGrid.tsx:21 | CSS grid `role=list` | no arrow nav |
| ObjectGallery | plugin-projects/src/components/ObjectGallery/ObjectGallery.tsx:36 | Masonry | - |
| Publication, ChessGame, RelatedCards, ProfileGrid, Record, Related, SpaceHomeRecent | blogger, chess-com, github, sidekick, space | Masonry | tile adapters |
| CreateConnection, CreateGame, CreateDrawing, CreateProject, MoveTask, CreateRoutine, CreateObject, AddToCollection, Commands, SearchDialog | connector, game, illustrator, projects, routine, space, navtree, search | SearchList | same Root/Input/Viewport/Item scaffold |
| ~25 small lists (AgentList, AgentActivity, AgentState, ProfileGraph, ChatAttachments, ChatMcpErrors, Invitations, RecoveryCredentials, ConnectionSettings, SyncTargets, DiscordSetup, GraphQuery, FilterPopover, CheckRunList, MeetingList, LayoutPicker, RecordingList, TriggerKindSelector, RelatedItemsList, SearchResultList, TrackList, ChartCompanion, ForeignKeys, PresenceList, SpaceSettings, TelemetryPanel, QueryMetricsTable) | various | Listbox | GraphQuery adds ArrowDown handoff (plugin-explorer GraphQuery.tsx:115) |
| DynamicTable panels | devtools (Queues, Schema, SpaceInfo, SpaceList, Invocations, Swarm, SignalStatus), devtools plugin, finance, ibkr | DynamicTable | - |
| Channel, Thread, TestPanel, WorkflowDebugPanel | plugin-thread, plugin-script, devtools | MessageThread | scroll-to-end in the last two |
| StorageArticle | devtools/devtools/.../StorageArticle.tsx:239 | own `role=tree` | tree ARIA |

## Repeated blocks (what the base containers do not provide)

| Block | Count | Occurrences |
|---|---|---|
| Enter -> `document.activeElement.click()` | 6 | SegmentStack:57, InboxStack:275, EventStack:72, PostStack:49, SubscriptionStack:57, SearchResultStack:38 |
| `handleCurrentChange` id guard | 5 | InboxStack:260, EventStack:51, PostStack:37, SubscriptionStack:45, SegmentStack:33 |
| Tile-level `setCurrentId(id)` callback | 9 | InboxStack:507,678; EventStack:126; PostStack:95; SubscriptionStack:124; SegmentCard:71; OfferStack:41; SearchResultStack:89; ReviewPanel:228 |
| `Focus.Group > Mosaic.Container > ScrollArea > VirtualStack` scaffold + viewport state | 6 (+ NotificationsPanel without Focus.Group) | the six stacks in row 1 |
| `useSelection` single read | 15 | FrameCompanion:40, StoryboardArticle:78, commerce SearchArticle:41, TripArticle:46, magazine SubscriptionsArticle:34, MagazineArticle:45, MailboxArticle:97, CalendarArticle:60, WorldMapSurface:20, FeatureCompanion:41, spec-map-actions:14, VideoSection:26, TaskSetArticle:226, ResearchArticle:153, lighthouse ResultArticle:51 |
| `useSelection` multi read | 7 | ProjectArticle:717, DrawingArticle:45, assistant TracePanel:64, ObjectMasonryArticle:60, TypeArticle:95, ObjectCardStack:37, TaskSetArticle:475 |
| Selection write, inline `LayoutOperation.Select` | 13 | TripArticle:84,115; commerce SearchArticle:74,83; MapSurface:50; magazine SubscriptionsArticle:41; TypeArticle:135; ObjectMasonryArticle:66; CalendarArticle:130; TranscriptSection:42; ResultArticle:200,206; draft-email-and-open.ts:47 |
| Selection write, `useSelectionActions` | 11 | ProjectArticle:718, DrawingArticle:46, FeatureCompanion:43, spec-map-actions:15, TracePanel:65, RangeList:53, SheetContent:186, SheetCharts:32, TypeArticle:96, ObjectMasonryArticle:61, TaskSetArticle:476 |
| Selection write, `useDetailNavigation` | 5 | ProjectArticle:250, MailboxArticle:290, CalendarArticle:138, TaskSetArticle:227, BaseRegistryArticle:120 |
| Selection write, `useShowItem` | 6 files | MagazineArticle:43, TripArticle:39, StoryboardArticle:80, MailboxArticle:98, spec-map-actions:16, ResearchArticle:148 |
| j/k `useArticleKeyboardNavigation` | 4 | TripArticle:146, MailboxArticle:309, CalendarArticle:222, TaskSetArticle:317; absent from the feed, magazine, subscriptions, search, type, pull-request articles |
| Reorder commit to ECHO | 14 implementations | StackArticle:57-83, 85-96, 98-109, 138-141; NotebookStack:63-93; PipelineProperties:63; Mixer:133; Storyboard.ts:56; Presentation.ts:418; Topics.ts:165; NavTreeContainer:290; L0Menu:350; useKanbanItemEventHandler:29; useKanbanColumnEventHandler:25; Feature.ts:282; TaskSet.ts reorder (sdk/types/src/types/TaskSet.ts:424); useEventHandlerAdapter:76 (StackArticle's four counted once) |
| Resolve `Ref[]` to live objects in an atom | 16 | StackArticle:235, StoryboardArticle:56, StoryboardView.ts:50, LightboxArticle:79, BoardArticle:62, CardMasonry:56, FrameCompanion:46, SpecCompanion:122, useRefTargets.ts:18, Chat.tsx:1039, magazine-posts.ts:30, magazine/studio/presenter app-graph-builder (:62,85 / :79 / :141), CollectionArticle:131. `useObjects` (core/echo/echo-react/src/useObject.ts:251) returns snapshots, so it does not replace these |
| Selected/current baked into tile data | 5 | MagazineArticle:82, ObjectMasonryArticle:83, TypeArticle:265, commerce SearchArticle:98, inbox SubscriptionsArticle:156 |
| Hand-set `aria-current` on masonry tiles | 4 | ResultTile:23, MagazineTile:43, ObjectTile:110, ResearchArticle:932 |
| Sort by label + search | 2 | TypeArticle:78-91, ObjectMasonryArticle:46-58 |
| Paging | 1 hook use + 3 own | MailboxArticle:199; TopicBoard:374-403, RepositoryHistory:65, ObjectsTree:221,475 |
| Scroll to end / to item | 7 | WorkflowDebugPanel:86, TestPanel:54, chess Info:122,128, ConversationStack:298, CommentThreadList:383, Matrix:108 |
| Undoable `SpaceOperation.RemoveObjects` | 11 | TableArticle:77, ProjectArticle:304, ConnectionArticle:54,68, ConnectorCompanion:76, MediaArtifactForm:213, PublicationArticle:81, TypeArticle:156, MessageArticle:251, EventArticle:98, AgentsSettings:86 |
| Raw delete from UI, no undo | 13 files | magazine SubscriptionsArticle:75, MediaArtifactVariants:121, GalleryArticle:119, StoryboardArticle:121, PipelineProperties:127, TaskAttachments:99, ReaderArticle:258,261, DiscordAgentSetup:145, AgentKnowledge:53, AgentActivity:53,93, SpaceHomePrompt:131, CodeSettings:58, ObjectsTree:150 (which offers Restore) |

Empty states take five forms: `Status.Empty` (77 uses, the norm); `Status.Deferred` (MailboxArticle:429); `Banner` (RangeList:111, ObjectCardStack:60); bespoke centred `Flex role=status` (MagazineArticle:116, KanbanBoard:98, NotificationsPanel:201, GalleryArticle:158, VariantGallery:70); `Listbox/OrderedList/SearchList.Empty`. None at all: FeedArticle, CollectionArticle, SubscriptionStack, SearchResultStack.

## Duplicates

- Six virtual stacks (InboxStack:162, EventStack:43, PostStack:32, SubscriptionStack:38, SegmentStack:26, SearchResultStack:30). Differences: InboxStack adds paging, sections and id mapping; EventStack a scroll controller; SegmentStack deselect; SearchResultStack drops current tracking. OfferStack:107 is the non-virtual seventh, without Enter.
- StackArticle:57-83 and NotebookStack:63-93: same `onDrop`; differ only in id lookup. Both diverge from `useEventHandlerAdapter:76-123`, which has two later fixes (see hazards).
- `useCheckedTasks` is defined twice, ProjectArticle:716 and TaskSetArticle:473, over the same view-state key; ProjectArticle also repeats the task-tree query atom of `useTasks` (TaskSetArticle:494 region) with more subscribed properties.
- `useArrangedTasks` (TaskSetArticle:519) and `useArrangedRows` (PullRequestsArticle:314): the same filter/sort/group atom shape, over the same `usePersistentQuery` + `SortMenu` + `GroupMenu` toolbar.
- TypeArticle:78-91,132-147 and ObjectMasonryArticle:46-77: sort-by-label, search and open. They differ in selection key: TypeArticle reads `typeUri` and writes `attendableId`; ObjectMasonryArticle uses `attendableId` for both.
- L0Menu:175-230,336-354 and NavTreeContainer:260-292: two drag implementations for one sidebar; `onRearrange` receives ids from the first (:351) and node `data` from the second (:291).
- Four react-ui-mosaic boards: three write their own item handler (useKanbanItemEventHandler:29, FeatureKanban:112, TopicBoard:306) and PipelineComponent:87 uses the adapter, for columns only.
- File trees: plugin-code FileTree:67 (plain buttons, no arrow nav; own expansion) vs github and sandbox (react-ui-list Tree).
- mobile Home:92 and NavBranch:172: same tile focus workaround.
- MailboxArticle atom families vs CalendarArticle:96-99 subscription + reducer, both for tag reads.
- WorkflowDebugPanel:86 and TestPanel:54: identical scroll-to-end.

## Headless already

| Unit | Path | Signature | Plugin consumers |
|---|---|---|---|
| useArticleKeyboardNavigation | ui/react-ui-attention/src/hooks/useArticleKeyboardNavigation.ts:63 | `({articleId, items, currentId, onSelect…})` | 4 |
| useDetailNavigation | sdk/app-toolkit/src/ui/hooks/useDetailNavigation.ts:31 | `({contextId, getPath}) => (id, {modified}) => void` | 5 |
| useShowItem | sdk/app-toolkit/src/ui/hooks/useShowItem.ts:35 | `() => ({contextId, selectionId, companion…}) => Promise` | 6 |
| useSelection / useSelectionActions / useViewState | ui/react-ui-attention/src/components/ViewStateProvider/view-state-hooks.ts:89,103,39 | `(contextId, mode) => result` | 22+ |
| useListSelection / useListNavigation | ui/react-ui-list/src/hooks | `({mode, value, onValueChange}) => {bind, clear}` | 3 (Gallery, FeatureKanban, ChatPlane) / 1 |
| useReorderList / useReorderItem | ui/react-ui-list/src/hooks/useReorder.ts:112,359 | `({items, getId, onMove, axis, readonly}) => {controller}` | 1 directly (SlideGallery) |
| useEventHandlerAdapter | ui/react-ui-mosaic/src/hooks/useEventHandlerAdapter.ts:48 | `({items, getId, get, make, onChange}) => DndContainerHandler` | 1 (PipelineComponent) |
| usePersistentQuery | ui/react-ui-query/src/hooks/usePersistentQuery.ts:26 | `(aspect, contextId, editorRef) => [query, setQuery]` | 2 |
| useSearchListResults | ui/react-ui-search/src/components/SearchList/hooks/useSearchListResults.ts:40 | `({items, extract, fuzzy}) => {results, handleSearch}` | 15 files |
| usePagination | core/echo/echo-react/src/usePagination.ts:214 | query, options | 1 |
| useLabels | core/echo/echo-react/src/useLabel.ts:39 | `(entities) => ReadonlyMap<T, string>` | 4 |

Plugin-local, liftable as they stand: `useRefTargets` (plugin-projects/src/hooks/useRefTargets.ts:16), `getRearrangeIndex` (plugin-navtree/src/util.ts:59), `toStackTileData`/`getStackTileId` (InboxStack:371,367), `useTaskSetExpanded` (TaskSetArticle:408), `useStatusFilter` (ReviewPanel), order-preserving `Storyboard.moveFrame` (plugin-studio/src/types/Storyboard.ts:56).

## Bugs/hazards

From reading only; none was reproduced.

1. **Reinserting what `splice` returned from an ECHO array.** `arraySplice` returns the raw stored elements (core/echo/echo-client/src/echo-handler/echo-handler.ts:633-653) and `_validateValue` (:485-522) checks every inserted item against the schema. Comments at useEventHandlerAdapter:105, Topics.ts:179, Presentation.ts:423 and TaskSet.ts:424 all say the reinsert is rejected, and by then the removal is applied. Sites that do it on ref arrays: StackArticle:77 (`arrayMove`), 90-91, 103-104, 139-140. NotebookStack:87 (cell structs) and PipelineProperties:66 (column structs that hold refs) use `arrayMove` too; whether a struct's stored form fails is unknown. Worth one test before anything else. The comments also disagree: the adapter reads the ref first and reinserts it, while Presentation.ts:423 says a ref already held by the array fails and builds a fresh one.
2. **Stale tile location on drop.** StackArticle:63-69 and NotebookStack:73-79 use `target.location` for tile targets; useEventHandlerAdapter:82-85 and useKanbanColumnEventHandler:70-79 document this as off by one and avoid it. For container targets both pass `length` as the post-removal index; the adapter (:100-102) says one past the end throws on an ECHO array.
3. **ObjectMasonryArticle selection is lost on open.** `handleOpen` writes `{mode:'single', id: URI}` (:66) to the context whose `multi` selection it reads (:60); `Selection.resolve` returns the default when modes differ (ui/react-ui-attention/src/types/Selection.ts:66-67). It also mixes URIs (:65) with object ids (:83).
4. **InboxStack fires twice.** Clicking a message in a conversation calls `handleCurrentChange` (emits `current` for the latest message) and then `current` for the clicked one (:690-698), so MailboxArticle's navigate runs twice.
5. **Dead selection plumbing.** `select` emitted by InboxStack:290, EventStack:64, SegmentStack:48 has no case in MailboxArticle:311-399, CalendarArticle:151-170 or TripArticle:97-124.
6. **SearchResultStack activation does nothing.** The tile is `role='button'` with no `onClick`, and `setCurrentId` only calls `onCurrentChange` (ui/react-ui-mosaic/src/components/Mosaic/Container.tsx:126), which is not passed. Opening is through the actions menu.
7. **ObjectCardStack** passes an inline `Tile` (:69), so forms remount on each render (the pitfall NotebookStack:41 documents), and `canDrop: () => true` with no `onDrop` (:45).
8. **Deletes that bypass undo**: 13 files, table above. BoardArticle:107 carries a TODO for it.
9. `useKanbanItemEventHandler:93-98` computes `closestEdge` only for placeholders but uses it only for tiles, so its `top` branch is unreachable.
10. MagazineArticle:91 omits `subject` from the tile memo's dependencies.
11. FeedArticle:25, GalleryArticle:84, StackArticle:33 and TypeArticle:70 keep current / selection / collapsed / layout in `useState`, so they reset on navigation.
