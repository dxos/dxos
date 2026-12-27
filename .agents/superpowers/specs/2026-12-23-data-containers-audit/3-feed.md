# 3. Feed, chat, thread, transcription, trace, terminal, debug

Paths are relative to `packages/`; those with no top-level folder are under `packages/ui/`.
Consumers were counted with `grep -rlE` over `*.ts(x)` in `packages/`, excluding node_modules, dist, the own package, stories and tests.
Everything here comes from reading source. Nothing was built or run, so hazards are read from code, not reproduced.

## Summary tables

### Virtualization engines

| # | Engine | Where | Used by | Notes |
|---|---|---|---|---|
| 1 | `Placement` / `useWindow` (own, anchor-relative) | `react-ui-virtual/src/placement.ts:84`, `Window.tsx:156` | MessageList, trace Timeline | exact or measured extents, either axis, prepend-aware |
| 2 | TanStack `useVirtualizer` | `react-ui-mosaic/src/components/Mosaic/Stack.tsx:301` | Mosaic VirtualStack, so Thread.Messages | gap, DnD placeholders, paging hook |
| 3 | TanStack `useVirtualizer` | `react-ui-rdf/src/components/VirtualList/VirtualList.tsx:42` | react-ui-rdf | its doc says: Mosaic's virtualizer without the DnD container |
| 4 | `useVirtualRows` (own, spacer rows) | `react-ui/src/components/Listbox/virtual.tsx:169` | Listbox, react-ui-list Tree and OrderedList; so ProcessTree, TaskList | modes fixed/measured/variable; `pinned` row; row gap; nearest scroll |
| 5 | dx-grid (lit) | `lit-grid` `dx-grid.ts` | grid/table/sheet | not in this scope |
| 6 | CodeMirror viewport | Transcription, MarkdownStream, SpanTreeView | | one document, not rows |

xterm (Terminal) has its own scrollback. Logger, Gantt, ServiceList, Outline and CommentThread have no virtualization.

### Follow-the-tail implementations

| # | Where | At-end threshold | What unpins | Motion |
|---|---|---|---|---|
| 1 | `react-ui-virtual/src/useFollow.ts:93` | 32px | backwards scroll after wheel, touch, key or pointer | velocity glide or instant |
| 2 | `react-ui/src/components/ScrollContainer/ScrollContainer.tsx:49,169` (`pin`) | 1px | wheel only (`:148`) | smooth by default |
| 3 | `ui-editor/src/extensions/streaming/scrolling/auto-scroll.ts:32` | 1px | wheel, scrollbar pointerdown | spring crawler |
| 4 | `react-ui-trace/src/components/Gantt/Gantt.tsx:614-646,886-945` | 4px (`:122`) | leaving the right edge | rAF cubic ease, inline axis |
| 5 | `stories/stories-inbox/src/modules/SwarmTraceModule.tsx:105-124` | 16px | any scroll away | instant |
| 6 | unconditional `scrollTop = scrollHeight` or `scrollTo` | none | nothing | instant |

Sites of #6: `react-ui-debug` `Logger.tsx:425-430`; `react-ui-canvas-compute/src/shapes/Thread.tsx:19`; plugin-script `TestPanel.tsx:54`; plugin-chess `Chessboard/Info.tsx:122`; devtools `WorkflowDebugPanel.tsx:86`; composer-app `recovery/ui.ts:131`; stories-compute `AgentTile.tsx:99`, `PermissionAgentTile.tsx:182`.

Scroll-to-bottom buttons: `react-ui-assistant` `ChatThread.tsx:325`, `ScrollContainer.tsx:240`, `auto-scroll.ts:220` (raw DOM).

### Message-list implementations

| # | Implementation | Live use | Rows |
|---|---|---|---|
| 1 | MessageList via ChatThread | plugin-assistant, plugin-lighthouse | engine 1, one CodeMirror per row |
| 2 | Thread.Messages | plugin-thread MessageThread | engine 2, sender groups |
| 3 | inline `Message.Tile` map | plugin-review `CommentThread.tsx:256`; `SuggestionThread.tsx` (detail unknown) | none |
| 4 | Transcription | plugin-transcription | one CodeMirror document |
| 5 | MarkdownStream | composer-crx `Chat.tsx` (thread rendered to one string, synced by prefix diff) | one CodeMirror document |
| 6 | canvas-compute `shapes/Thread.tsx` | stub: `items` is always `[]` (`:15`) | plain map |
| 7 | plugin-script TestPanel | `TestContainer.tsx:40` | plain map |

Docs disagree: `react-ui-feed/docs/DESIGN.md` principle 2 names five call sites (chat, email, human chat, comments, transcription). Only the assistant chat and lighthouse render MessageList in non-story code.

### Is react-ui-virtual generic enough for non-feed containers?

Yes for a one-axis linear list; not yet as a drop-in for Mosaic or Listbox.

Supports it:
- The model is structural: `{count, getId(index), subscribe}` (`Window.tsx:29`). It has no message or markdown knowledge.
- The host owns the scroller and row markup. Either axis. Extents exact or measured (`placement.ts:19`).
- Timeline is a live non-feed consumer with exact row heights (`Timeline.tsx:321`).
- It follows the tail and keeps the anchor across a prepend; engines 2-4 were not found to do both.

Gaps:
1. Changes are only `prepended | appended | updated` (`list-model.ts`). No insert, remove or move.
2. The anchor is held by index, shifted only by `prepended`; its id is stored but not consulted (`placement.ts`, `setCount`).
3. No pinned row, so a focused or dragged row unmounts when it leaves the window. Engine 4 has `pinned`.
4. No gap or padding option. Engines 2 and 4 handle a gap.
5. `scrollToIndex` aligns only start or end (`Window.tsx:77`). Timeline hand-rolls nearest (`Timeline.tsx:325-338`); engine 4 does nearest.
6. No DnD placeholder slot between rows; Mosaic interleaves them.
7. No lanes, grid or 2D.
8. Position lookups are linear sums from the anchor, and `range()` calls `positionOf` inside its walk, so cost grows with distance even when extents are exact.
9. Paging is in FeedModel, not ListModel.
10. `useFollow` requires a `Placement`, so a non-virtualized log cannot use it.

## Containers

### Window / useWindow — react-ui-virtual
- file: `react-ui-virtual/src/Window.tsx:156` (useWindow), `:499` (Window); src LOC 1820 (Window 569, placement 447, useFollow 382, follow 241, list-model 152, useListModel 28)
- status: live as hooks. The `Window` component is story/testing-only (`react-ui-feed/src/testing/MessageWindow.tsx:84`)
- consumers: 2 packages: react-ui-feed, react-ui-trace. No plugin imports it directly
- data in: `model: WindowModel` (`:29`), `extents: Extents`
- aspects:
  - A1 model: `ListModel` or any `WindowModel` (`list-model.ts:39`)
  - A2 reactivity: sync `subscribe`; `rowsAtom` in a private registry (`list-model.ts`)
  - A3 virtualization: `Placement`; layout-effect measurement (`Window.tsx:355`) plus ResizeObserver with flushSync (`:326`)
  - A4 scroll: `scrollToIndex` (`:77`), `useFollow` through `sticky` (`:517`)
  - A5 paging: `onEdge` hook only
  - A16 rendering: render function per row
  - A19 layout: linear, block or inline
  - absent: A6, A7, A8, A9, A10, A11, A12, A13, A14, A15, A17, A18, A20, A21, A22, A23

### MessageList — react-ui-feed
- file: `react-ui-feed/src/components/MessageList/MessageList.tsx:271` (Root), `:659` (Viewport), `:799` (Item), `:875` (Nav); LOC 1134, plus Block dir about 736
- status: live, only through ChatThread
- consumers: 1: react-ui-assistant ChatThread
- data in: `model: FeedModel` (`:212`)
- aspects:
  - A1 model: `FeedModel extends ListModel` (`model/feed.ts:50`)
  - A2 reactivity: `model.subscribe` plus a revision map (`:405-425`)
  - A3 virtualization: `useWindow` (`:390`)
  - A4 scroll: `useFollow` (`:429`), `scrollToIndex`/`scrollToBottom` (`:458`, `:468`), tail reserve (`:350`)
  - A5 paging: `model.more('start'|'end')` at an edge (`:377-382`); no production caller supplies loaders
  - A6 nav: own keydown, steps between stops (`:521-554`) via `useFeedNavigation`
  - A7 current: first visible row, derived from scroll (`:372`); no `aria-current`
  - A8 selection: `useItemSelection` context, Set of ids (`:665`); no production provider
  - A16 rendering: renderer (markdown, html, custom), Chrome, XML widget registry
  - A18 search: decorations from `searchFeed`; no production provider
  - A19 layout: linear
  - A20 ARIA: `role='group'` on Nav only
  - A21 actions: Nav buttons
  - A23 view state: widget state outlives an unmounted row (`:290`, `Block/widget-state.tsx`); in memory only
  - absent: A9 (list level), A10, A11, A12, A13, A14 (`sliceFeed` exists, unused in production), A15, A17, A22
- also: one text selection across row editors, `Block/selection-group.ts:24`

### Outline — react-ui-feed
- file: `react-ui-feed/src/components/Outline/Outline.tsx:103`; LOC 390
- status: live
- consumers: 1: plugin-assistant `components/Chat/Chat.tsx:891` (imported as `OutlineRail`)
- data in: `markers: OutlineMarker[]`, `visibleRange`
- aspects:
  - A4 scroll: none of its own; `onSelect`/`onNavigate` drive the feed
  - A6 nav: arrows call `onNavigate`, or rove focus (`:218-248`)
  - A7 current: pointer, navigated and shown states (`:117-159`)
  - A16 rendering: popover card per marker
  - A18 thinning to capacity (`:89`)
  - A19 layout: vertical rail
  - A20 ARIA: `role='navigation'` with buttons
  - absent: A1, A2, A3, A5, A8, A9, A10, A11, A12, A13, A14, A15, A17, A21, A22, A23

### Minimap — react-ui-feed
- file: `react-ui-feed/src/components/Minimap/Minimap.tsx:38`; LOC 88
- status: story-only
- consumers: 0
- data in: `state?: WindowState`
- aspects:
  - A19 layout: scaled rail
  - absent: all others

### ChatThread — react-ui-assistant
- file: `react-ui-assistant/src/components/ChatThread/ChatThread.tsx:118` (Root), `:239` (Viewport), `:325` (ScrollToBottom); LOC 368, plus MessageChrome 530, TurnSeparator 146
- status: live
- consumers: 2: plugin-assistant `components/Chat/Chat.tsx:790`, plugin-lighthouse `ResearchThread.tsx:53`
- data in: `model: FeedModel`
- aspects:
  - A1-A7, A19, A23: inherited from MessageList; the tail follow is always on
  - A2 reactivity: the plugin wires ECHO edits by hand, `Obj.subscribe` per message to `model.update` (`Chat.tsx:631`)
  - A8 selection: MessageChrome paints `selected`, but no provider is mounted in production
  - A14 copy: per-message copy button
  - A16 rendering: view-typed renderer, assistant widget registry, MessageChrome
  - A21 actions: delegated `data-action` clicks to `ChatThreadEvent` (submit, rewind, fork, ...) (`:242-310`)
  - absent: A9, A10, A11, A12, A13, A15, A17, A18, A20, A22

### ThreadCard — react-ui-assistant
- file: `react-ui-assistant/src/components/ThreadCard/ThreadCard.tsx:95`, `:111` (Flow)
- status: live; a presentational row, not a container that owns items
- consumers: plugin-assistant LaneSurfaceWidget and `containers/ThreadCard`
- data in: single-thread props
- aspects: none of its own beyond A16

### Thread.Messages — react-ui-thread
- file: `react-ui-thread/src/Thread/Thread.tsx:363`; Thread dir LOC 543, Message dir 634
- status: live
- consumers: 1: plugin-thread `components/MessageThread/MessageThread.tsx:83` (used by ChannelArticle, ThreadArticle)
- data in: `messages: readonly Message.Message[]`
- aspects:
  - A2 reactivity: `useObject` in the message tiles
  - A3 virtualization: Mosaic VirtualStack, estimate 80 (`:396`)
  - A4 scroll: Mosaic edge auto-scroll during drag only. No tail follow, no open-at-tail
  - A7 current: `currentId` passed to Mosaic
  - A10 input: `Thread.Textbox`, CodeMirror, Enter sends (`:429`)
  - A11 DnD: Mosaic container that refuses drops, items not draggable (`:381`); still needs a DnD root
  - A16 rendering: `ThreadItemAdapter` to Message.Group or a divider
  - A18 grouping: `groupMessages` (`:255`): 60s sender runs, day dividers, 3h gaps
  - A19 layout: linear
  - A20 ARIA: `role='group'`, `aria-current='location'` on Content
  - A21 actions: edit and delete, first message of a group only
  - absent: A1, A5, A6, A8, A9, A12, A13, A14, A15 (undo), A17, A22, A23

### Message.Tile / Message.Group — react-ui-thread
- file: `react-ui-thread/src/Message/Message.tsx:365` (Tile), `:515` (Group)
- status: live; items, not containers
- consumers: Tile: plugin-review `CommentThread.tsx:257`, `Suggestions/SuggestionThread.tsx`. Group: Thread.Messages only
- data in: one message (Tile), a run of messages (Group)
- aspects:
  - A2 `useObject`; A7 `aria-current='location'` (Tile only); A10 edit toggle saved through `Obj.update`; A21 edit, accept, reject, delete (Tile), edit and delete (Group)
- related: `CommentThreadList.tsx:168` is a plain `anchors.map` over threads; its current item comes from an atom and it scrolls with `document.getElementById().scrollIntoView` (`:383`)

### Transcription — react-ui-transcription
- file: `react-ui-transcription/src/components/Transcription/Transcription.tsx:45`; LOC 240, plus `model/transcript-model.ts` 237
- status: live
- consumers: 1: plugin-transcription `TranscriptionArticle.tsx:66`
- data in: `model: TranscriptModel<Message>`, filled by `hooks/useFeedModelAdapter.ts:20` from an ECHO query
- aspects:
  - A1 model: TranscriptModel, chunks mapped to document lines (`transcript-model.ts:82`)
  - A2 reactivity: `model.update` event to `model.sync(document)`
  - A3 virtualization: CodeMirror viewport
  - A4 scroll: ui-editor `scroller()` follow
  - A14 copy: native editor copy
  - A16 rendering: `renderer` to text lines
  - A18 search: CodeMirror search
  - A19 layout: one document
  - A21 actions: timestamp gutter click scrolls to the line
  - absent: A5, A6, A7, A8, A9, A10, A11, A12, A13, A15, A17, A20, A22, A23

### Timeline (commit graph) — react-ui-trace
- file: `react-ui-trace/src/components/Timeline/Timeline.tsx:85`; LOC about 1007
- status: live
- consumers: 3: own TracePanel, plugin-review `ObjectHistory.tsx`, devtools `ExecutionGraphPanel.tsx`
- data in: `commits?: Commit[]`, `branches?`, `branch?`, `scroller: HTMLElement | null`
- aspects:
  - A1 model: `useListModel` (`:310`)
  - A3 virtualization: `useWindow`, exact extents (`:321`)
  - A4 scroll: hand-rolled nearest edge (`:325-338`)
  - A6 nav: native keydown; arrows, Shift = same branch, Meta = ends (`:157-217`)
  - A7 current: index state, `aria-current` (`:414`)
  - A8 selection: single, toggled by Enter or click (`:220`)
  - A19 layout: linear rows with SVG lanes (`timeline-layout.ts:42`, pure)
  - A20 ARIA: list and listitem, `tabIndex=0`
  - A22 empty: message
  - absent: A2, A5, A9, A10, A11, A12, A13, A14, A15, A16, A17, A18, A21, A23

### Gantt — react-ui-trace
- file: `react-ui-trace/src/components/Gantt/Gantt.tsx:289` (Root, approx.), `:387` (Legend), `:585` (Chart); LOC 1607
- status: live
- consumers: plugin-projects `ProjectPipeline.tsx`; plugin-assistant uses the session-timeline mapping
- data in: `groups`, `lanes`, `markers` arrays
- aspects:
  - A4 scroll: own right-edge follow (`:614-646`, `:886-945`), `reveal` (`:806`)
  - A6 nav: 2D neighbour search (`:780`) with `aria-activedescendant`; Space, Enter, Escape (`:843`)
  - A7 current: `currentId`
  - A8 selection: Enter calls the host's select handler
  - A12 ordering: `orderRows` (`gantt-rows.ts:32`, pure)
  - A19 layout: time or unit scale (`gantt-scale.ts`)
  - A20 ARIA: legend rows `role='button'`, svg `role='group'`
  - A21 actions: marker card
  - absent: A1, A2, A3, A5, A9, A10, A11, A13, A14, A15, A16, A17, A18, A22 (not checked closely), A23

### ProcessTree — react-ui-trace
- file: `react-ui-trace/src/components/ProcessTree/ProcessTree.tsx:96`; LOC 784
- status: live, inside TracePanel
- consumers: own TracePanel
- data in: `processes[]`, `runs`
- aspects:
  - A1 model: `createStaticTreeModel` from react-ui-list
  - A3 virtualization: Tree `virtual='fixed'` (`:170`)
  - A6 nav, A7 current, A20 ARIA: react-ui-list `Tree.Root`
  - A8 selection: controlled `string[]`, meta toggles (`:147`)
  - A9 expansion: written to both a ref and an atom (`:114`, `:138`)
  - A12/A18: sort and prune
  - A21 actions: terminate button
  - absent: A2, A4, A5, A10, A11, A13, A14, A15, A16, A17, A19, A22, A23

### TracePanel — react-ui-trace
- file: `react-ui-trace/src/components/TracePanel/TracePanel.tsx:46`; LOC 711
- status: live
- consumers: 1: plugin-assistant `containers/TracePanel/TracePanel.tsx`
- data in: processes and trace messages; composes Accordion, ProcessTree and Timeline
- aspects:
  - A4 scroll: `ScrollContainer.Root pin` (`:159`), its only non-story user
  - A8 selection: picked commit, component state
  - A9 expansion: Accordion sections
  - A18 filter: by environment (`trace-filter.ts`)
  - A21 actions: menu toolbar (`useTraceMenu.ts:30`)
  - absent: A10, A11, A12, A13, A14, A15, A17, A23; the rest belong to its children

### ServiceList — react-ui-trace
- file: `react-ui-trace/src/components/ServiceList/ServiceList.tsx:18`; LOC 158
- status: live
- consumers: 1: plugin-devtools `ServicesPanel.tsx`
- data in: services array
- aspects:
  - A12 ordering: local first
  - A16 rendering: `ServiceCard`
  - absent: all others, including any role

### SpanTreeView — react-ui-trace
- file: `SpanTreeView.tsx:25`; read-only JSON in CodeMirror, not an item container

### Logger — react-ui-debug
- file: `react-ui-debug/src/components/Logger/Logger.tsx:79` (Root), `:420` (Content), `:461` (List); LOC 1044
- status: live
- consumers: plugin-debug LoggerPanel and DebugPortSettings; devtools `App.tsx` imports the package
- data in: `buffer?: LogBuffer` (default: the process-wide `logBuffer`), `rowFilter`
- aspects:
  - A1 model: `LogBuffer` ring, max 1000 (`log-buffer.ts:33`)
  - A2 reactivity: `useSyncExternalStore` (`:103`)
  - A4 scroll: unconditional jump to the end on every change (`:425-430`)
  - A6 nav: react-ui-list Listbox (zag)
  - A7 current: click state plus `data-highlighted` read back from the DOM (`:456`)
  - A8 selection: `checked: Set<number>`
  - A9 expansion: `expanded: Set<number>`, Space
  - A14 copy: checked or visible rows as JSON (`:184`)
  - A18 filter: level, per-file level, text
  - A20 ARIA: listbox and option
  - A21 actions: copy row
  - A22 empty: empty and no-match messages
  - A23 view state: per-file levels in localStorage (`LoggerContext.ts:23`)
  - absent: A3, A5, A10, A11, A12, A13, A15, A16, A17, A19

### Terminal — react-ui-terminal
- file: `react-ui-terminal/src/components/Terminal/Terminal.tsx:61`; LOC 272 plus cli
- status: live
- consumers: 2: plugin-debug DebugConsole, plugin-devtools CliArticle
- data in: none; xterm owns the buffer, scrollback and selection. Not a data-driven item container

### CommandPopover — react-ui-chat
- file: `react-ui-chat/src/components/ChatEditor/CommandPopover.tsx:38`; LOC 121
- status: live
- consumers: own ChatEditor (used by plugin-assistant ChatPrompt and composer-crx Chat)
- data in: `completion: CommandCompletionState`
- aspects:
  - A4 scroll: `scrollIntoView` nearest (`:51`)
  - A6 nav: clamped arrows in a CodeMirror keymap (`commands.ts:167-205`, approx.)
  - A7 current: `data-highlighted` set by hand (`:95`)
  - A20 ARIA: the list is `aria-hidden`
  - absent: all others
- note: react-ui-chat has no message list. It holds the editor, dialog and status parts

## Duplicates

1. Virtualization: four row engines, listed above. Engines 2 and 3 wrap the same library. Engine 4 has pinned rows and gaps but no prepend anchor or tail; engine 1 is the reverse.
2. Tail follow: five algorithms plus eight unconditional jumps, listed above. They disagree on which gestures unpin and on the at-end distance (1, 4, 16, 32).
3. Model hook: `react-ui-feed/src/model/useListModel.ts:24` (`useFeedModel`) vs `react-ui-virtual/src/useListModel.ts:18` (`useListModel`). Near copies; the feed one adds feed options.
4. Collection models: `ListModel` (`list-model.ts:39`), `LogBuffer` (`log-buffer.ts:33`), `TranscriptModel` (`transcript-model.ts:82`) each implement append and subscribe. LogBuffer evicts; TranscriptModel maps chunks to lines; ListModel tells of prepend.
5. Paging: `FeedModel.more` (`feed.ts:122`) vs `react-ui-mosaic/src/hooks/useVirtualizerPagination.ts:379`.
6. Arrow navigation: `useFeedNavigation.ts:53` (cursor is the scroll position), Timeline (`:157`, index state), Gantt (`:780`, 2D, activedescendant), zag Listbox (Logger, ProcessTree), CommandPopover keymap, Outline roving (`:218`).
7. Same keymap twice in one file: `MessageList.tsx:529` (Viewport) and `:879` (Nav).
8. Selection shapes: `ReadonlySet<string>` (feed), index ref (Timeline), `string[]` (ProcessTree), `Set<number>` (Logger), one id (Thread). `react-ui-list/src/hooks/useListSelection.ts` exists; none of these except the feed file refers to it.
9. Window DOM (sizer plus translated window) written three times: `Window.tsx:549`, `MessageList.tsx:720`, `Timeline.tsx:362`.
10. `changedAtRef` plus subscribe wiring twice: `Window.tsx:512`, `MessageList.tsx:402`.
11. At-end threshold 32: `MessageList.tsx:477` repeats the unexported constant at `useFollow.ts:11`.
12. `Message.Tile` (`Message.tsx:365-491`) vs `Message.Group` (`:515-602`): copied handlers; Group drops accept, reject, select and current.
13. Member lookup: `MessageThread.tsx:63` vs `CommentThreadList.tsx:179`. ObjectTile: `MessageThread.tsx:106` vs `CommentThreadList.tsx:64`.
14. Scroll-to-bottom button: three, listed above.

## Headless already

| What | Where | Signature | Consumers |
|---|---|---|---|
| `Placement` | `react-ui-virtual/src/placement.ts:84` | class; no DOM or React | useWindow |
| `useWindow` | `Window.tsx:156` | `({scrollerRef, model, extents, axis, overscan, reserve, onEdge, onMismatch, onChange, controllerRef}) => {placement, layout, windowRef, sizerExtent, offset, first, last}` | MessageList, Timeline |
| `ListModel` / `useListModel` | `list-model.ts:39` / `useListModel.ts:18` | `useListModel(items, getId)` | FeedModel, Timeline |
| `useFollow` | `useFollow.ts:93` | `({scrollerRef, placement, extent, count, axis, reserve, enabled, glide, changedAt}) => {atEnd, following, onNavigate, pin}` | MessageList, Window |
| `ScrollFollower`, `stepVelocity` | `follow.ts:100`, `:67` | class; pure function | useFollow |
| `useVirtualRows` | `react-ui/src/components/Listbox/virtual.tsx` | `({mode, count, overscan, pinned, measure, rows}) => {listRef, spans, spacer, scrollToIndex, ...}` | Listbox, Tree, OrderedList |
| `useFeedNavigation` | `react-ui-feed/src/hooks/useFeedNavigation.ts:53` | `({controller, stops, current, count, onNavigate}) => {step, jumpTo, first, last}` | MessageList |
| `ItemSelectionProvider` / `useItemSelection` | `hooks/useItemSelection.tsx:33`, `:45` | `useItemSelection(id) => {selected, toggle}` | MessageList reads it; provider in stories only |
| `DecorationsProvider` | `hooks/useDecorations.tsx:34` | provider plus per-id hook | as above |
| `createSelectionGroup` | `components/Block/selection-group.ts:24` | one selection across CodeMirror views | MessageList |
| widget state store | `components/Block/widget-state.tsx` | `useWidgetState(key, initial)`; state that outlives a virtual row | MessageList widgets |
| `FeedModel` | `model/feed.ts:50` | ListModel plus stops, streaming, paging, search | plugin-assistant, plugin-lighthouse |
| `searchFeed`, `sliceFeed` | `model/feed-model.ts:157`, `:195` | pure | FeedModel, stories |
| `groupMessages` | `react-ui-thread/src/Thread/Thread.tsx:255` | pure, not exported | Thread.Messages |
| `LogBuffer` | `react-ui-debug` `log-buffer.ts:33` | ring buffer with subscribe | Logger |
| `TranscriptModel` | `transcript-model.ts:82` | chunks over a `ChunkDocument` (`:22`) | Transcription |
| `layoutTimeline`, `orderRows`, `timeScale`, `unitScale` | `timeline-layout.ts:42`, `gantt-rows.ts:32`, `gantt-scale.ts:69`, `:98` | pure | Timeline, Gantt |
| `filterProcesses`, `filterTraceMessages` | `trace-filter.ts:57`, `:117` | pure | TracePanel |

`react-ui-feed/docs/SPEC.mdl` §Aspects already states the rule "a policy the host may swap is an aspect; an invariant the engine must hold is an internal", and names useWindow, useStops, useDecorations, useItemSelection, useFeedNavigation, useFollow and useListSelection.

## Bugs/hazards

Likely user-visible:
1. `Thread.tsx:455-464`: `handleSend` has empty deps, so it keeps the first render's `onSend`.
2. `MessageList.tsx:529-550`: the viewport key handler does not check the event target and prevents default, so an input or select inside a message widget loses its up and down arrows.
3. Thread.Messages has no tail follow and does not open at the tail.
4. `Logger.tsx:425`: each new row pulls a reader who scrolled up back to the end. The list is not virtualized (up to 1000 rows) and reformats all rows on each append (`:467`).
5. `ScrollContainer.tsx:148`: only `wheel` unpins. Keyboard, touch and scrollbar drag are undone at the next growth.
6. `Timeline.tsx:125`: `current` is an index, so a filter or prepend makes it name another commit. The keydown effect omits `onSelect` from its deps (`:217`). With no current row, ArrowDown goes to the last row and ArrowUp to the first.
7. Thread.Messages always renders Message.Group, so Root's `onMessageSelect`, `currentMessageId`, `onAcceptChange` and `onRejectChange` do nothing there. `currentId` matches the URI of a group's first message (`:298`), while `currentMessageId` compares `message.id`.

In the shared engine or models:
8. `placement.ts` `setCount`: an insert, removal or reorder above the viewport re-points the anchor. DESIGN.md principle 4 says "The anchor is a message, never an index".
9. `list-model.ts:126` `replace`: finds a prepend only when the list grew. Prepend with trim, middle insert, delete and reorder publish an empty change; if both ends grew, only `prepended` is reported.
10. `feed.ts:122-145`: one `#loading` flag for both edges, so a short feed can drop the end request. There is no done latch, so an exhausted source is asked again at each edge change. `more` is never called at count 0 (`MessageList.tsx:364-367`). No production caller pages yet.
11. `Placement` never prunes its measured extents.

Hygiene:
12. `MessageList.tsx:491`: `(viewport as any).__feed` ships in production, and position-log runs on each window change.
13. MessageList has no list, log or feed role, no `aria-current` and no live region.
14. Selection, decorations, search, slice, paging and Minimap in react-ui-feed run only in stories.
15. Stale docs: `follow.ts` says it is not wired into MessageList (it is, `useFollow.ts:166`); `MessageList.tsx:95` says arrows move `currentIndex` (it derives from scroll); DESIGN.md "Measurement" and "Scroll anchoring" still describe the replaced virtualizer (`resizeItem`, `virtualizer.test.ts`).
16. Misleading name: `useFeedModelAdapter` in react-ui-transcription has nothing to do with FeedModel.

## Not verified

- `SuggestionThread.tsx` rendering; Gantt loading and empty states; lit-grid internals.
- Lines marked "approx." were not re-checked.
