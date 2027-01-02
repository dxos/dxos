# @dxos/react-ui-trace

## 0.18.0

### Minor Changes

- 6c0eb0a: The trace panel's process list files processes under the objects they work for, named and drawn as in the sidebar: agent, session, process for a chat's agent, and mailbox, routine, script for a triggered run. Agents show their session's name again instead of "Agent". `ProcessTree` and `TracePanel` take a `describe` prop in place of `resolveLabel`, and a process fired by a trigger names it in `Process.TriggerAnnotation`.

### Patch Changes

- 7fdf7bc: `ObjectNavigator.Root` takes `expanded`, which opens every column of neighbors around the focus instead of one on each side, so a whole connected graph shows on one page; `expandedColumns` builds the same columns outside React.
  
  The devtools services article gains an Explore view built on the ObjectNavigator: pick a service to see what it requires and what requires it, one card each, or show the whole graph starting from the services nothing else requires. In the existing graph view each service card now fills its box, so the arrows meet the card edges.
  
  `ServiceCard` accepts `classNames`.
- Updated dependencies [7f6439e]
- Updated dependencies [ac46f00]
- Updated dependencies [e5add47]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [bc5e2ab]
- Updated dependencies [70fd4dc]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [4a8493f]
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [5b12b57]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [ab30077]
- Updated dependencies [56b78ea]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [97e4a7d]
- Updated dependencies [1f7cddc]
- Updated dependencies [77f7838]
- Updated dependencies [6f5a3c5]
- Updated dependencies [695e9c0]
- Updated dependencies [be7d2db]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [73b5fbd]
- Updated dependencies [664db09]
- Updated dependencies [0471a3a]
- Updated dependencies [06e681f]
- Updated dependencies [48c6e00]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [94efc6d]
- Updated dependencies [37c0c6c]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
- Updated dependencies [bd603b7]
- Updated dependencies [5780381]
- Updated dependencies [b930857]
- Updated dependencies [7690d3c]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [5080a7d]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
- Updated dependencies [6dc833e]
- Updated dependencies [807392a]
- Updated dependencies [d3c40db]
- Updated dependencies [52a4d2f]
- Updated dependencies [2718cd4]
- Updated dependencies [4e894d8]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [41b45cf]
- Updated dependencies [b11bcdc]
- Updated dependencies [c9e6cdc]
- Updated dependencies [ad06e1e]
- Updated dependencies [49790f7]
- Updated dependencies [ac46f00]
- Updated dependencies [0d57954]
- Updated dependencies [04121a9]
- Updated dependencies [fa9d751]
- Updated dependencies [5a43453]
- Updated dependencies [2a3c74c]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [545ec28]
- Updated dependencies [8d2c135]
- Updated dependencies [2752812]
- Updated dependencies [65b8f0d]
  - @dxos/compute@0.18.0
  - @dxos/compute-runtime@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/react-ui-menu@0.18.0
  - @dxos/types@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-components@0.18.0
  - @dxos/react-ui-editor@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/react-ui-virtual@0.18.0
  - @dxos/async@0.18.0
  - @dxos/react-client@0.18.0
  - @dxos/react-ui-syntax-highlighter@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/ui-theme@0.18.0

## 0.17.0

### Patch Changes

- Updated dependencies [c9a38c1]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [cb058b9]
- Updated dependencies [73ed632]
- Updated dependencies [df16fba]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [7a8b279]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [66304b6]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [f37ae92]
- Updated dependencies [3aef671]
- Updated dependencies [59b9d5a]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [853af68]
- Updated dependencies [2176f79]
- Updated dependencies [2bba392]
- Updated dependencies [9d66bcd]
- Updated dependencies [592fdad]
- Updated dependencies [a18cb35]
- Updated dependencies [074e3e6]
- Updated dependencies [17a9e75]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [09d8716]
- Updated dependencies [a843e27]
- Updated dependencies [0166448]
- Updated dependencies [392bed0]
- Updated dependencies [f86f10e]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [f175a2d]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [7da5d17]
- Updated dependencies [8d7d5e1]
- Updated dependencies [4be51c3]
- Updated dependencies [f299590]
- Updated dependencies [ca2a4a8]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [b159f41]
- Updated dependencies [bdb73fb]
- Updated dependencies [39f6b21]
- Updated dependencies [a8e68c5]
- Updated dependencies [9f2cacf]
- Updated dependencies [9864a15]
- Updated dependencies [101f620]
- Updated dependencies [8a66e4e]
- Updated dependencies [8e2f718]
- Updated dependencies [d00cc85]
- Updated dependencies [768db81]
- Updated dependencies [841c4f7]
- Updated dependencies [10b3963]
- Updated dependencies [e7ca5d7]
- Updated dependencies [e1d537b]
- Updated dependencies [1a0fff1]
- Updated dependencies [901c1e4]
- Updated dependencies [c1c6cf4]
- Updated dependencies [6f27147]
- Updated dependencies [e67aa80]
- Updated dependencies [e50d1e5]
- Updated dependencies [df65316]
  - @dxos/types@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/react-ui-editor@0.17.0
  - @dxos/compute-runtime@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/react-ui-syntax-highlighter@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/util@0.17.0
  - @dxos/react-client@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/react-ui-virtual@0.17.0
  - @dxos/async@0.17.0
  - @dxos/react-ui-components@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/log@0.17.0
  - @dxos/react-hooks@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/react-client@0.16.0
  - @dxos/react-ui-components@0.16.0
  - @dxos/react-ui-editor@0.16.0
  - @dxos/react-ui-list@0.16.0
  - @dxos/react-ui-menu@0.16.0
  - @dxos/react-ui-syntax-highlighter@0.16.0
  - @dxos/react-ui-virtual@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/compute-runtime@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ui-editor@0.16.0
  - @dxos/async@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/react-hooks@0.16.0
  - @dxos/ui-theme@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [3b03db7]
- Updated dependencies [5490cbc]
- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [9b2a2c0]
- Updated dependencies [94ec06d]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [b82150a]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1e9c017]
- Updated dependencies [1b33a84]
- Updated dependencies [16bde33]
- Updated dependencies [1bc475e]
- Updated dependencies [5e3e00c]
- Updated dependencies [55bdf55]
- Updated dependencies [098a536]
- Updated dependencies [25af912]
- Updated dependencies [7b47951]
- Updated dependencies [8190cc5]
- Updated dependencies [e398906]
- Updated dependencies [60ef4ec]
- Updated dependencies [2b6a93a]
  - @dxos/ui-editor@0.15.0
  - @dxos/compute-runtime@0.15.0
  - @dxos/react-ui@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/react-ui-components@0.15.0
  - @dxos/async@0.15.0
  - @dxos/react-ui-editor@0.15.0
  - @dxos/react-client@0.15.0
  - @dxos/react-ui-list@0.15.0
  - @dxos/react-ui-menu@0.15.0
  - @dxos/react-ui-syntax-highlighter@0.15.0
  - @dxos/react-ui-virtual@0.15.0
  - @dxos/types@0.15.0
  - @dxos/react-hooks@0.15.0
  - @dxos/util@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/ui-theme@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [0715304]
- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [35217f4]
- Updated dependencies [eb5d14d]
- Updated dependencies [5324de6]
- Updated dependencies [b07f49f]
  - @dxos/compute-runtime@0.14.0
  - @dxos/react-ui@0.14.0
  - @dxos/react-ui-list@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/react-client@0.14.0
  - @dxos/react-ui-components@0.14.0
  - @dxos/react-ui-editor@0.14.0
  - @dxos/react-ui-menu@0.14.0
  - @dxos/react-ui-syntax-highlighter@0.14.0
  - @dxos/react-ui-virtual@0.14.0
  - @dxos/types@0.14.0
  - @dxos/ui-editor@0.14.0
  - @dxos/async@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/react-hooks@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [ecd099a]
- Updated dependencies [bbe9f18]
- Updated dependencies [d2a6aad]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [32f32a0]
- Updated dependencies [dc16fdd]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [68dc875]
- Updated dependencies [2e96a73]
- Updated dependencies [ab1bddf]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [c7cc480]
- Updated dependencies [7d222fc]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [3e73e53]
- Updated dependencies [7a177b9]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [0ee5ecf]
- Updated dependencies [596728d]
- Updated dependencies [64f1a7a]
- Updated dependencies [7715216]
- Updated dependencies [1b37aa8]
- Updated dependencies [1737cad]
- Updated dependencies [321c99f]
- Updated dependencies [3d05b7f]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [fcbb5c4]
- Updated dependencies [a449958]
- Updated dependencies [49731e1]
  - @dxos/react-ui-menu@0.13.0
  - @dxos/compute@0.13.0
  - @dxos/react-ui@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/util@0.13.0
  - @dxos/types@0.13.0
  - @dxos/ui-editor@0.13.0
  - @dxos/compute-runtime@0.13.0
  - @dxos/react-ui-editor@0.13.0
  - @dxos/react-client@0.13.0
  - @dxos/react-ui-components@0.13.0
  - @dxos/react-ui-list@0.13.0
  - @dxos/react-ui-syntax-highlighter@0.13.0
  - @dxos/react-ui-virtual@0.13.0
  - @dxos/async@0.13.0
  - @dxos/log@0.13.0
  - @dxos/react-hooks@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/ui-theme@0.13.0

## 0.12.0

### Minor Changes

- 26e31c1: The Gantt speaks its own vocabulary — groups, lanes, segments and markers — and no longer knows what it is charting; `sessionTimelineToGantt` maps a session timeline onto it, mapping a process to a band, a task to a lane, and a delegation to the node it opened out of. `GanttLane`'s three references are now distinct (`groupId` is which band, `parentId` is what it nests under, `openedFrom` is what caused it), where one overloaded `parentId` previously carried all three and made a task hierarchy and a process tree mutually exclusive. A lane owns `segments` rather than one interval, so work in bursts draws as several bars with the idle gaps left empty.

  `axis: 'event'` measures the axis in events rather than duration — one fixed step each, so a burst and a lull read alike and an event already drawn never moves, which is what makes a live chart watchable. It is now the default. `animate` slides an arriving event out of the one before it and grows its lane's bar to meet it, and the chart follows the live edge with an eased drift while the reader is at it.

  `Trace.DelegationCompleted` records that a delegated sub-agent reported back — the counterpart of `DelegationSpawned`, and the only durable evidence the return happened, since a child's own trace ends with its operation. The timeline turns it into `returnedTo`, and the chart draws it as `closedInto`.

  Breaking for `@dxos/react-ui-trace`: `GanttLane` drops `kind`, `taskId`, `start`/`end`, `tokens` and `toolCalls` (use `segments` and the opaque `meta`), `GanttMarker.kind` is an uninterpreted string, `Gantt.Root` takes `groups`, and `Gantt.Chart` forwards its ref to a `ScrollArea` rather than the `svg`.

- 7276d38: The session timeline now bounds task lanes by each task's own edit history (first move to `started` to the last move out of it, read with `Obj.getChanges`) and draws its status moves, questions and answers as nodes, so tasks worked outside the trace still show on the pipeline chart.
- f112c37: New `@dxos/react-ui-trace`: the `Timeline` commit graph and `Gantt` (moved from `@dxos/react-ui-components`), the `ProcessTree`, a presentational `TracePanel`, and the pure builders behind them — `buildExecutionGraph` (span tree → commits) and `buildSessionTimeline` (sessions, tasks and sub-agents on a time axis, now over a `Session` input rather than a `Chat`). The agent trace events (`AgentRequestBegin/End`, `CompleteBlock`, `PartialBlock`, `DelegationSpawned`, `RequestPhase`, `McpServerError`) move from `@dxos/assistant` to `@dxos/compute` `Trace`, and `Process.isHarnessHost` identifies a conversation's agent process by its annotation, so the package depends on the compute layer only. `@dxos/react-ui-components` no longer depends on `@dxos/assistant`; the message-based `useExecutionGraph` hook is gone (its two consumers inline it). `@dxos/plugin-assistant` keeps the app-bound `TracePanel` container and `useSessionTimeline`, whose lanes now carry `sessionId` instead of `chatId`.

  TracePanel: processes are multi-selectable (click selects one, meta-click toggles; selection kept in view state) and the trace narrows to the selected processes and their children; each trace line shows a `HH:mm:ss` timestamp. `Tree` gains a `multiple` selection mode where a plain click selects a row alone and a meta-click toggles it (`onSelect` reports `meta`), and `createStaticTreeModel` an `isCurrent` seed. `Accordion.Root` gains `rounded`.

### Patch Changes

- eac44e9: The canvas shows its toolbars, palette and debug readout by default; settings saved before the default existed hold neither key and are read as shown. A `CanvasArticle` story opens a drawing through the illustrator's article surface.

  In the session Gantt, a task lane breaks where its task was put down and picked up again, so a question and the work after its answer draw as separate runs with the wait between them left open. `Lane` gains optional `gaps`, which the Gantt mapping splits the lane's segments around.

- b63506b: `SessionConfig` (`@dxos/ai`) describes how an AI session runs — for now its model. **Breaking:** `Chat.model` (a ref whose URI was the model DXN) is replaced by `Chat.session: SessionConfig`, and `AgentService.Conversation.model` by `Conversation.session`; a model stored on an existing chat is not carried over, so that chat starts on the default once. `Project.session` sets the default for the sessions a project starts: a chat it creates, or one it delegates tasks to, is seeded from it (`Chat.seedSession`), and a model later picked in the chat stays the chat's own.

  `Tree` takes `indentGuides`, a vertical line down each open branch's children under the branch's chevron; a windowed tree draws it as per-row segments. The task list always shows them. **Changed geometry:** every tree indents each level by one block (`TREE_BLOCK`, 1.5rem — the icon plus a compact `IconButton`'s padding), which is also the width of the chevron column and the icon cell, so a child's chevron is centred under its parent's icon (previously an 8px step). A windowed tree now animates disclosure: opened rows fade in, and a close conceals the children before the branch collapses. A branch's count badge centres its number.

  The debug console's `report` command sends the title as the issue body when `--body` is omitted. `SystemIconButton.Clipboard` keeps a visible label through a copy, so a chip naming what it copies no longer changes size. A task's mnemonic chip renders in the monospace face, and a file card fits its image inside the card by default. Registry plugin cards carry a shadow, and the neutral surface (neutral tags, callouts, badges) is lighter in light mode.

- a04ab6e: Navigating to a collection in the navtree highlights the collection rather than the documents its deck
  opened in its place (`@dxos/plugin-deck/DeckSeed.sourceOf`), and choosing one of those documents
  selects it (`NavTreeCapabilities.State.pick`); a flattened deck opens the collection itself instead of
  showing its documents as a breadcrumb trail. `Tree` leaves a dragged row in place at half opacity
  (`hideDragSource` restores removal) and declares drags a move, so the cursor no longer flickers to a
  copy "+". `Gantt.Chart` opens scrolled to its newest events.

  Task list rows show a task's pull requests in their own column on the title line, left of the
  assignee; the assignee picker offers the space's members, the owner included (`TaskProperties` takes
  `members`); the assignee chip opens its session card on click rather than hover, which had left it
  stuck open. `tasks.create` and `tasks.update` reject an assignee that names no one — it must carry a
  contact, a member's `identityDid`, or an agent session. Copy-to-clipboard buttons use
  `SystemIconButton.Clipboard`, so they share one icon and the "Copied" confirmation.

- 178bc6d: The session timeline draws a task that no session's checklist holds as a lane of its own, spanned by its edit history, so tasks worked by an external harness (e.g. Claude Code) or by hand appear on the project pipeline chart. Task lanes (bar, nodes, thread and legend dot) and the task mnemonic chip share a hue hashed from the mnemonic, and the chip leads with the Task type's icon instead of a trailing clipboard glyph; `SystemIconButton.Clipboard` takes an optional `icon` for that idle glyph.
- 8048e42: Make the trace panel's cost depend on the viewport rather than the history: the timeline windows its rows through `useWindow` from `@dxos/react-ui-virtual`, the debug span tree renders in a read-only CodeMirror view instead of a whole-document syntax highlighter, and the execution graph builds in linear time with its inputs debounced. `SyntaxHighlighter` renders source above 20k characters unhighlighted, since tokenizing it costs tens of seconds in one synchronous render. A controlled `Editor.View` now syncs its `value` by dispatching only the changed ranges, so an update keeps the reader's folds, selection and scroll position. The trace panel opens at the top rather than pinned to its tail, behind a fade of one row: `ScrollContainer.Fade` takes `classNames` to size its gradient, and `Accordion.Root` takes `border` (on by default) so a host can drop the frame around its items.
- Updated dependencies [a92ea18]
- Updated dependencies [9477170]
- Updated dependencies [0c6c186]
- Updated dependencies [af1c007]
- Updated dependencies [12461e1]
- Updated dependencies [4862c8e]
- Updated dependencies [106d38a]
- Updated dependencies [9049c30]
- Updated dependencies [6186edc]
- Updated dependencies [e3ceced]
- Updated dependencies [6a457ac]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [96f94c2]
- Updated dependencies [c95def4]
- Updated dependencies [a1075de]
- Updated dependencies [b47fd84]
- Updated dependencies [3c7b013]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [c020513]
- Updated dependencies [f82c78f]
- Updated dependencies [9714c75]
- Updated dependencies [63fc847]
- Updated dependencies [2d58ea5]
- Updated dependencies [bd6ba8e]
- Updated dependencies [0fe00c5]
- Updated dependencies [b8762ef]
- Updated dependencies [f3f55a8]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [5262408]
- Updated dependencies [d194929]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [557e243]
- Updated dependencies [864cd0d]
- Updated dependencies [ea11703]
- Updated dependencies [cff33b7]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [34f7d92]
- Updated dependencies [a3d45c4]
- Updated dependencies [dcf911b]
- Updated dependencies [b63506b]
- Updated dependencies [b83b831]
- Updated dependencies [6af89f4]
- Updated dependencies [d770fe7]
- Updated dependencies [da37a13]
- Updated dependencies [0a01ff7]
- Updated dependencies [1c995c4]
- Updated dependencies [6f4a887]
- Updated dependencies [ab56cfe]
- Updated dependencies [1aabb03]
- Updated dependencies [7575cb6]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [d0beedc]
- Updated dependencies [731b264]
- Updated dependencies [a69d861]
- Updated dependencies [ba08e65]
- Updated dependencies [07565c8]
- Updated dependencies [5fcd238]
- Updated dependencies [5e8878c]
- Updated dependencies [6409948]
- Updated dependencies [792c756]
- Updated dependencies [497caab]
- Updated dependencies [35d6e86]
- Updated dependencies [1cf6347]
- Updated dependencies [0cde959]
- Updated dependencies [e094f74]
- Updated dependencies [9ab38fa]
- Updated dependencies [b3673ee]
- Updated dependencies [915db6a]
- Updated dependencies [261c821]
- Updated dependencies [6c25ed3]
- Updated dependencies [2e4c299]
- Updated dependencies [4800a6f]
- Updated dependencies [1b62726]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [b02fe16]
- Updated dependencies [5b99c47]
- Updated dependencies [252ca39]
- Updated dependencies [8fb29b3]
- Updated dependencies [c439ba0]
- Updated dependencies [6af130f]
- Updated dependencies [2c442f9]
- Updated dependencies [0264069]
- Updated dependencies [2922d36]
- Updated dependencies [d62a947]
- Updated dependencies [872f391]
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [66e9264]
- Updated dependencies [813069c]
- Updated dependencies [84362af]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [84622b1]
- Updated dependencies [e5c13e4]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [967b130]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [6139557]
- Updated dependencies [8ca2ac7]
- Updated dependencies [098a0bb]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [0132aab]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [490127e]
- Updated dependencies [851791f]
- Updated dependencies [608a172]
- Updated dependencies [d535d55]
- Updated dependencies [5180720]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bcfe4c5]
- Updated dependencies [12b6618]
- Updated dependencies [ce194c0]
- Updated dependencies [41e2750]
- Updated dependencies [818a096]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [4f760ce]
- Updated dependencies [9d2466a]
- Updated dependencies [557e243]
- Updated dependencies [ca34a80]
- Updated dependencies [9f2557b]
- Updated dependencies [29543ca]
- Updated dependencies [08cddf6]
- Updated dependencies [c0e5651]
- Updated dependencies [efdcf61]
- Updated dependencies [a04ab6e]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [d4b4919]
- Updated dependencies [63e500b]
- Updated dependencies [7c426d4]
- Updated dependencies [02fe893]
- Updated dependencies [cd4da46]
- Updated dependencies [ec4f4ca]
- Updated dependencies [78e5596]
- Updated dependencies [d1a69fb]
- Updated dependencies [19f19a2]
- Updated dependencies [2a41efd]
- Updated dependencies [a09e18e]
- Updated dependencies [142ba02]
- Updated dependencies [e1ee9dd]
- Updated dependencies [8610d9d]
- Updated dependencies [fc8c80c]
- Updated dependencies [f3c02b3]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [256f286]
- Updated dependencies [306f50d]
- Updated dependencies [61becad]
- Updated dependencies [6c881a2]
- Updated dependencies [690dcaa]
- Updated dependencies [14c2fab]
- Updated dependencies [89f2811]
- Updated dependencies [b7822a7]
- Updated dependencies [cc9b81f]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [4cb12a9]
- Updated dependencies [5b504b4]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [16e0588]
- Updated dependencies [2513a52]
- Updated dependencies [17ed864]
- Updated dependencies [1d6f730]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [f4c2702]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [fc83abd]
- Updated dependencies [9a3f01e]
- Updated dependencies [178bc6d]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [6fed038]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [bda45ac]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
- Updated dependencies [1957b39]
- Updated dependencies [e3d7a8c]
- Updated dependencies [d8e9de1]
- Updated dependencies [0c92b44]
- Updated dependencies [72b2984]
- Updated dependencies [5dedae9]
- Updated dependencies [693d1b4]
- Updated dependencies [32584c9]
- Updated dependencies [32353e6]
- Updated dependencies [3ea8217]
- Updated dependencies [559acfa]
- Updated dependencies [1862edc]
- Updated dependencies [8bf4620]
- Updated dependencies [631df48]
- Updated dependencies [97efbaa]
- Updated dependencies [e8088ea]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [78523d2]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [06cbe76]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [4ae2005]
- Updated dependencies [605455c]
- Updated dependencies [ff93962]
- Updated dependencies [9d8fcbd]
- Updated dependencies [e64e2b5]
- Updated dependencies [85bdad2]
- Updated dependencies [b2a44d6]
- Updated dependencies [77d0026]
- Updated dependencies [4a10672]
- Updated dependencies [ee180f6]
- Updated dependencies [c209b42]
- Updated dependencies [78433b0]
- Updated dependencies [77976e4]
- Updated dependencies [e0a9adb]
- Updated dependencies [f99a6e9]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
  - @dxos/echo@0.12.0
  - @dxos/compute-runtime@0.12.0
  - @dxos/ui-theme@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/react-ui-virtual@0.12.0
  - @dxos/react-ui-components@0.12.0
  - @dxos/types@0.12.0
  - @dxos/react-ui-list@0.12.0
  - @dxos/ui-editor@0.12.0
  - @dxos/react-ui-syntax-highlighter@0.12.0
  - @dxos/react-ui-editor@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-ui-menu@0.12.0
  - @dxos/react-hooks@0.12.0
  - @dxos/react-client@0.12.0
  - @dxos/keys@0.12.0
