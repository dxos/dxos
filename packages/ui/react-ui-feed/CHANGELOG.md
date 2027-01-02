# @dxos/react-ui-feed

## 0.18.0

### Minor Changes

- 1aaee09: Channels and thread chats support replies, editing and deleting your own messages, emoji reactions to other people's, `@` mentions that alert people through their inbox, `+` object links, `/` commands, shortcodes for every emoji and starting a call, and a meeting can be created without a calendar event. Mentioning `@Kai` in a channel or thread chat gets a reply from the assistant, which works in a sub-thread of the chat's feed (`AppCapabilities.ChatAgentRunner`), shows the step it is at and can be stopped from the message's toolbar, as it now also does in comment threads (`PendingReply` in `@dxos/app-toolkit`). Its replies link the objects it created, and comments draw such links as chips. A new comment's input takes focus also when another companion tab was showing. It can create and edit objects from there but not delete them: `Process.Authority.withhold` refuses a process, and whatever it spawns, the operations of a mutation class. A chat's messages fade out under its top edge (`MessageList.Fade`; `ScrollContainer.Fade` takes `visible` from a host that scrolls its own viewport), and an SVG drawing spans its whole card. A call that cannot be joined now shows why, and the call button is disabled for an identity with no DXOS account. The assistant, chats and comments share one input (`ChatComposer` in `@dxos/react-ui-chat`) and one message list, and the assistant links objects with `+` instead of `@`. Breaking: `Message.Textbox`, `Message.Group` and the `editable` and `currentId` props are removed from `@dxos/react-ui-thread`; pass `onMessageUpdate`, `onMessageDelete` and `onMessageReply` to `Thread.Root` to offer editing, deleting and replying.

### Patch Changes

- 5a19b61: Reopening a long assistant chat shows its last answer in well under half the time: the thread appears before the session finishes opening and stays ready for five minutes after the chat closes, and tool payloads are no longer parsed as markdown.
- Updated dependencies [1aaee09]
- Updated dependencies [ab30077]
- Updated dependencies [695e9c0]
- Updated dependencies [73b5fbd]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [37c0c6c]
- Updated dependencies [bd603b7]
- Updated dependencies [b930857]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [d3c40db]
- Updated dependencies [b11bcdc]
- Updated dependencies [5a43453]
- Updated dependencies [2a3c74c]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [8d2c135]
  - @dxos/types@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-virtual@0.18.0
  - @dxos/ui-theme@0.18.0

## 0.17.0

### Patch Changes

- f142d06: The chat prompt is redesigned. One picker chooses the agent, where it runs (this device or EDGE) and the model. Skills load as `/` commands, and `@` mentions an object, which joins the chat's context when the message is sent. A "+" menu adds files, objects, commands and MCP servers; "Add an object…" opens the search dialog as a picker (`SearchOperation.SelectObject`). The chat's tasks and its context are two drawers above the prompt, and other plugins can add sections to the context drawer (`ChatSurface.ChatDetails`).

  The `@` menus in the chat and in the markdown editor now run a full-text search once typing pauses, through `ObjectCombobox.useSearch` in `@dxos/app-toolkit`; the markdown `@` menu now matches body text as well as names. `searchQuery`, `searchFilter`, `byRelevance` and `useListedTypeUris` moved to `ObjectCombobox` from plugin-search, which no longer exports `buildSearchQuery`, `buildSearchFilter` or `useSearchableTypeUris`.

  Replies no longer stop rendering when the thread's view is switched while they stream.

- 711e08a: A permission card shows its answer as soon as you click it, instead of keeping its buttons until the chat is reopened. A message changed in place now re-renders its row in the message list.
- Updated dependencies [c9a38c1]
- Updated dependencies [2ffc301]
- Updated dependencies [cb058b9]
- Updated dependencies [73ed632]
- Updated dependencies [df16fba]
- Updated dependencies [7a8b279]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [59b9d5a]
- Updated dependencies [2176f79]
- Updated dependencies [2bba392]
- Updated dependencies [9d66bcd]
- Updated dependencies [592fdad]
- Updated dependencies [17a9e75]
- Updated dependencies [09d8716]
- Updated dependencies [0166448]
- Updated dependencies [f86f10e]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [ed0d367]
- Updated dependencies [7da5d17]
- Updated dependencies [4be51c3]
- Updated dependencies [ca2a4a8]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [bdb73fb]
- Updated dependencies [39f6b21]
- Updated dependencies [a8e68c5]
- Updated dependencies [9f2cacf]
- Updated dependencies [8a66e4e]
- Updated dependencies [d00cc85]
- Updated dependencies [841c4f7]
- Updated dependencies [10b3963]
- Updated dependencies [e7ca5d7]
- Updated dependencies [e67aa80]
  - @dxos/types@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/react-ui-virtual@0.17.0
  - @dxos/ui-theme@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/react-ui-virtual@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ui-editor@0.16.0
  - @dxos/ui-theme@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [3b03db7]
- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1b33a84]
- Updated dependencies [55bdf55]
- Updated dependencies [098a536]
- Updated dependencies [25af912]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
  - @dxos/ui-editor@0.15.0
  - @dxos/react-ui@0.15.0
  - @dxos/react-ui-virtual@0.15.0
  - @dxos/types@0.15.0
  - @dxos/ui-theme@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [b07f49f]
  - @dxos/react-ui@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/react-ui-virtual@0.14.0
  - @dxos/types@0.14.0
  - @dxos/ui-editor@0.14.0

## 0.13.0

### Patch Changes

- 4b50966: Scrolling a long message feed no longer janks. Rows no longer re-render on every scroll event, a jump fills in a few rows per frame (visible rows first) instead of mounting the whole window in one task, and CodeMirror's shared stylesheet is no longer rewritten each time a row mounts (`style-mod` 4.1.4). `TogglePanel.Root` takes `lazyMount` to build its body on first open.
- Updated dependencies [d2a6aad]
- Updated dependencies [dc16fdd]
- Updated dependencies [ab1bddf]
- Updated dependencies [7d222fc]
- Updated dependencies [3e73e53]
- Updated dependencies [7a177b9]
- Updated dependencies [246ee3c]
- Updated dependencies [1b37aa8]
- Updated dependencies [321c99f]
- Updated dependencies [3d05b7f]
- Updated dependencies [fcbb5c4]
- Updated dependencies [49731e1]
  - @dxos/react-ui@0.13.0
  - @dxos/types@0.13.0
  - @dxos/ui-editor@0.13.0
  - @dxos/react-ui-virtual@0.13.0
  - @dxos/ui-theme@0.13.0

## 0.12.0

### Minor Changes

- cc9b81f: `@dxos/react-ui-feed` publishes: the feed engine (a model-driven, anchor-placed virtualized message
  list), the standalone virtualizer (`@dxos/react-ui-feed/virtualizer`), the follow/navigation/
  decoration/selection hooks, and the debug instrumentation (`@dxos/react-ui-feed/debug`). The
  `Outline` rail (formerly `Minimap` in `@dxos/react-ui-components`) now lives there — import it from
  `@dxos/react-ui-feed`. Along the way the rail gained even thinning to any height, a hover card that
  tracks the tick's centre, and keyboard stepping through the host's `onNavigate`.
- 4cb12a9: The virtualizer graduates to `@dxos/react-ui-virtual` (anchor-relative placement, `useWindow`/`Window`, the follow aspect, and the told-model `ListModel`), and the assistant chat surface ships as `@dxos/react-ui-assistant` — the `ChatThread` composite on the feed engine, with the view-typed renderer, the XML widget registry, and the prompt/answer chrome. `@dxos/react-ui-feed` now depends on `@dxos/react-ui-virtual` and no longer exposes its `/virtualizer` entry point.

### Patch Changes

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

- Updated dependencies [6a457ac]
- Updated dependencies [96f94c2]
- Updated dependencies [a1075de]
- Updated dependencies [c020513]
- Updated dependencies [9714c75]
- Updated dependencies [2d58ea5]
- Updated dependencies [bd6ba8e]
- Updated dependencies [f3f55a8]
- Updated dependencies [5262408]
- Updated dependencies [d194929]
- Updated dependencies [557e243]
- Updated dependencies [cff33b7]
- Updated dependencies [b63506b]
- Updated dependencies [b83b831]
- Updated dependencies [6af89f4]
- Updated dependencies [d770fe7]
- Updated dependencies [ab56cfe]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [2e4c299]
- Updated dependencies [4800a6f]
- Updated dependencies [1b62726]
- Updated dependencies [5b99c47]
- Updated dependencies [813069c]
- Updated dependencies [098a0bb]
- Updated dependencies [12b6618]
- Updated dependencies [41e2750]
- Updated dependencies [818a096]
- Updated dependencies [557e243]
- Updated dependencies [9f2557b]
- Updated dependencies [29543ca]
- Updated dependencies [08cddf6]
- Updated dependencies [a04ab6e]
- Updated dependencies [d4b4919]
- Updated dependencies [cd4da46]
- Updated dependencies [ec4f4ca]
- Updated dependencies [d1a69fb]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [306f50d]
- Updated dependencies [b7822a7]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [4cb12a9]
- Updated dependencies [a574300]
- Updated dependencies [1d6f730]
- Updated dependencies [f962a7d]
- Updated dependencies [fc83abd]
- Updated dependencies [178bc6d]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [6fed038]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
- Updated dependencies [e3d7a8c]
- Updated dependencies [d8e9de1]
- Updated dependencies [32584c9]
- Updated dependencies [3ea8217]
- Updated dependencies [1862edc]
- Updated dependencies [8bf4620]
- Updated dependencies [631df48]
- Updated dependencies [97efbaa]
- Updated dependencies [928e0b2]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [b2a44d6]
- Updated dependencies [4a10672]
- Updated dependencies [ee180f6]
- Updated dependencies [78433b0]
- Updated dependencies [77976e4]
- Updated dependencies [e0a9adb]
- Updated dependencies [f99a6e9]
  - @dxos/ui-theme@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/react-ui-virtual@0.12.0
  - @dxos/types@0.12.0
  - @dxos/ui-editor@0.12.0
