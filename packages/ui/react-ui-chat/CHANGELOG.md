# @dxos/react-ui-chat

## 0.18.0

### Patch Changes

- Updated dependencies [1aaee09]
- Updated dependencies [5b12b57]
- Updated dependencies [77f7838]
- Updated dependencies [695e9c0]
- Updated dependencies [73b5fbd]
- Updated dependencies [4690e8b]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [37c0c6c]
- Updated dependencies [bd603b7]
- Updated dependencies [b930857]
- Updated dependencies [7e7aa44]
- Updated dependencies [d3c40db]
- Updated dependencies [4e894d8]
- Updated dependencies [b11bcdc]
- Updated dependencies [ad06e1e]
- Updated dependencies [49790f7]
- Updated dependencies [ac46f00]
- Updated dependencies [0d57954]
- Updated dependencies [04121a9]
- Updated dependencies [fa9d751]
- Updated dependencies [5a43453]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [65b8f0d]
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-components@0.18.0
  - @dxos/react-ui-editor@0.18.0
  - @dxos/react-ui-dnd@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/async@0.18.0
  - @dxos/react-ui-pickers@0.18.0
  - @dxos/util@0.18.0
  - @dxos/ui-theme@0.18.0

## 0.17.0

### Patch Changes

- df16fba: Popups (menus, selects, comboboxes, popovers) no longer draw a focus ring; the highlighted item shows where focus is. In the chat prompt, the placeholder is shortened to "/ for skills, @ for content", "Add an object" is renamed "Add object", and switching between the tasks and context drawers closes the open drawer before the other opens. The search and add-to-collection dialogs keep their input's inner padding. The prompt's command completions render as a react-ui-list Listbox in a popover above the editor, at most 8 rows tall, whose arrow keys stop at the first and last command instead of wrapping; Escape closes it and leaves focus in the editor. An editor no longer moves focus to its host on an Escape CodeMirror already acted on.

  A polyline locked while its vertices are being edited loses its vertex handles, Delete no longer removes a vertex from it, and a vertex drag the lock lands in the middle of neither previews nor commits a change.

- f142d06: The chat prompt is redesigned. One picker chooses the agent, where it runs (this device or EDGE) and the model. Skills load as `/` commands, and `@` mentions an object, which joins the chat's context when the message is sent. A "+" menu adds files, objects, commands and MCP servers; "Add an object…" opens the search dialog as a picker (`SearchOperation.SelectObject`). The chat's tasks and its context are two drawers above the prompt, and other plugins can add sections to the context drawer (`ChatSurface.ChatDetails`).

  The `@` menus in the chat and in the markdown editor now run a full-text search once typing pauses, through `ObjectCombobox.useSearch` in `@dxos/app-toolkit`; the markdown `@` menu now matches body text as well as names. `searchQuery`, `searchFilter`, `byRelevance` and `useListedTypeUris` moved to `ObjectCombobox` from plugin-search, which no longer exports `buildSearchQuery`, `buildSearchFilter` or `useSearchableTypeUris`.

  Replies no longer stop rendering when the thread's view is switched while they stream.

- Updated dependencies [cb058b9]
- Updated dependencies [73ed632]
- Updated dependencies [df16fba]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [f37ae92]
- Updated dependencies [2176f79]
- Updated dependencies [9d66bcd]
- Updated dependencies [17a9e75]
- Updated dependencies [09d8716]
- Updated dependencies [0166448]
- Updated dependencies [f86f10e]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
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
- Updated dependencies [9864a15]
- Updated dependencies [d00cc85]
- Updated dependencies [10b3963]
- Updated dependencies [c1c6cf4]
- Updated dependencies [6f27147]
- Updated dependencies [e67aa80]
- Updated dependencies [e50d1e5]
  - @dxos/react-ui@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/react-ui-editor@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/util@0.17.0
  - @dxos/async@0.17.0
  - @dxos/react-ui-components@0.17.0
  - @dxos/react-ui-dnd@0.17.0
  - @dxos/ui-theme@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/react-ui-components@0.16.0
  - @dxos/react-ui-dnd@0.16.0
  - @dxos/react-ui-editor@0.16.0
  - @dxos/ui-editor@0.16.0
  - @dxos/async@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/util@0.16.0
  - @dxos/ui-theme@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [3b03db7]
- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1e9c017]
- Updated dependencies [1b33a84]
- Updated dependencies [1bc475e]
- Updated dependencies [55bdf55]
- Updated dependencies [098a536]
- Updated dependencies [25af912]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
  - @dxos/ui-editor@0.15.0
  - @dxos/react-ui@0.15.0
  - @dxos/react-ui-components@0.15.0
  - @dxos/async@0.15.0
  - @dxos/react-ui-editor@0.15.0
  - @dxos/react-ui-dnd@0.15.0
  - @dxos/util@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/ui-theme@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [b07f49f]
  - @dxos/react-ui@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/react-ui-components@0.14.0
  - @dxos/react-ui-dnd@0.14.0
  - @dxos/react-ui-editor@0.14.0
  - @dxos/ui-editor@0.14.0
  - @dxos/async@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d2a6aad]
- Updated dependencies [cb1e218]
- Updated dependencies [ab1bddf]
- Updated dependencies [7d222fc]
- Updated dependencies [e99ee70]
- Updated dependencies [7a177b9]
- Updated dependencies [1894fc1]
- Updated dependencies [1b37aa8]
- Updated dependencies [321c99f]
- Updated dependencies [3d05b7f]
- Updated dependencies [49731e1]
  - @dxos/react-ui@0.13.0
  - @dxos/util@0.13.0
  - @dxos/ui-editor@0.13.0
  - @dxos/react-ui-editor@0.13.0
  - @dxos/react-ui-components@0.13.0
  - @dxos/react-ui-dnd@0.13.0
  - @dxos/async@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/ui-theme@0.13.0

## 0.12.0

### Patch Changes

- 631df48: A task's ID chip copies the task's full `echo://<space>/<id>` URI rather than `@mnemonic`, so the copied reference resolves wherever it is pasted; in the task list it reads the space from the live task rather than the row's snapshot.

  The terminal prints JSON — an object, or a string holding a JSON object or array — indented and highlighted, with keys, strings, numbers, booleans and null colored through the theme's ANSI palette.

  The terminal leaves a blank line after a command's output, and selected text is readable: the selection took a color token that does not exist, which resolved to the text color.

  The task list's filter button is filled and accented whenever anything narrows the list — a typed query as well as hidden statuses — so a filtered list is recognisable at a glance.

  In the task list a task's tags and artifacts sit on a line of their own under the title and above the description, instead of sharing the title line; the assignee stays right-aligned on the title line. `TaskTags` takes `assignee={false}` for a host that places the assignee itself.

  A task row's menu offers **Add sub-task**, which files an untitled task under that row, expands the row if it was collapsed, and opens the new task. A task editor focuses its title when the task has none, so the new task is named where it opens; an untitled row shows an "Untitled" placeholder.

  An answered question appears in the task's activity as one entry, the question with its answer, dated when it was answered; open questions stay in the article's Questions section, where each option is an item of its own. `TaskHistory` no longer takes `onAnswer`, and `TaskQuestion` no longer takes `date`.

  The task list's create pane takes files dropped or pasted on it (`TaskList.Editor` `acceptFiles`), holding them as chips until the task is created and then handing them to `onTaskCreate` with the draft. `onTaskCreate` may report a `TaskCreateResult`: `error` keeps the whole draft (a refused create no longer clears what was typed), `rejectedFiles` stay on the pane to retry, and a create that lands late clears only fields still holding what was sent; the task set article offers it only where a plugin can store files, and attaches them to the new task.

  In a hierarchical task list `Tab` indents the focused task under its previous sibling and `Shift+Tab` outdents it to follow its parent, alongside the existing `Shift+Arrow` moves; `Tab` is left to move focus when there is nothing to indent under or focus is on a control inside the row.

  The task set's filter — the query text and the statuses shown — is kept per device and per set (`TaskSetView.aspect`, the view-state `local` backend), so it survives navigating away and reloading.

  A tree row keeps focus after a key the consumer handles on it (e.g. a restructuring `Shift+Arrow` or `Tab` in the task list), so consecutive moves work without refocusing the row.

  `.dx-tag` no longer carries a margin, so chips are spaced only by their container's `gap` and tags and tag-styled buttons line up evenly; containers that relied on the margin (select cells in the grid, chat references, plugin list tags, devtools tree, card rows) now own a gap, and tags inline in CodeMirror text and the transcript gutter keep a local `mx-0.5`.

  Which branches of a task set's list are open is kept per device and per set, as a task id → open map on `TaskSetView.aspect`, so a collapsed branch stays collapsed across navigation; a task absent from the map is open, as before.

- Updated dependencies [6a457ac]
- Updated dependencies [96f94c2]
- Updated dependencies [b47fd84]
- Updated dependencies [c020513]
- Updated dependencies [9714c75]
- Updated dependencies [2d58ea5]
- Updated dependencies [bd6ba8e]
- Updated dependencies [5262408]
- Updated dependencies [d194929]
- Updated dependencies [557e243]
- Updated dependencies [cff33b7]
- Updated dependencies [b63506b]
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
- Updated dependencies [967b130]
- Updated dependencies [098a0bb]
- Updated dependencies [ce194c0]
- Updated dependencies [41e2750]
- Updated dependencies [818a096]
- Updated dependencies [9d2466a]
- Updated dependencies [557e243]
- Updated dependencies [29543ca]
- Updated dependencies [08cddf6]
- Updated dependencies [a04ab6e]
- Updated dependencies [d4b4919]
- Updated dependencies [ec4f4ca]
- Updated dependencies [d1a69fb]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [306f50d]
- Updated dependencies [6c881a2]
- Updated dependencies [b7822a7]
- Updated dependencies [cc9b81f]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [1d6f730]
- Updated dependencies [fc83abd]
- Updated dependencies [178bc6d]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [6fed038]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
- Updated dependencies [1957b39]
- Updated dependencies [e3d7a8c]
- Updated dependencies [32584c9]
- Updated dependencies [631df48]
- Updated dependencies [e8088ea]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [06cbe76]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [b2a44d6]
- Updated dependencies [78433b0]
- Updated dependencies [77976e4]
- Updated dependencies [e0a9adb]
- Updated dependencies [f99a6e9]
  - @dxos/ui-theme@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/react-ui-components@0.12.0
  - @dxos/ui-editor@0.12.0
  - @dxos/react-ui-editor@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/react-ui-dnd@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/debug@0.11.1
- @dxos/echo@0.11.1
- @dxos/invariant@0.11.1
- @dxos/log@0.11.1
- @dxos/react-ui@0.11.1
- @dxos/react-ui-components@0.11.1
- @dxos/react-ui-dnd@0.11.1
- @dxos/react-ui-editor@0.11.1
- @dxos/react-ui-syntax-highlighter@0.11.1
- @dxos/ui-editor@0.11.1
- @dxos/ui-theme@0.11.1
- @dxos/ui-types@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [aea1e6e]
- Updated dependencies [e0e1a9f]
- Updated dependencies [46ec569]
- Updated dependencies [53fde97]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [a256a87]
- Updated dependencies [bce1dbc]
- Updated dependencies [a31ef40]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [3f1fc67]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [717edc0]
- Updated dependencies [2e10525]
- Updated dependencies [2fe5a7a]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [d547045]
- Updated dependencies [ba7aabf]
- Updated dependencies [d958118]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [717edc0]
- Updated dependencies [12fd785]
- Updated dependencies [6e4ac74]
- Updated dependencies [51aaffe]
- Updated dependencies [801b77f]
- Updated dependencies [59a65a8]
- Updated dependencies [5f08a6a]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [3761762]
- Updated dependencies [55bb048]
- Updated dependencies [4bb7e3b]
- Updated dependencies [4df6cf3]
- Updated dependencies [77fff35]
- Updated dependencies [6e624bd]
- Updated dependencies [686fac1]
- Updated dependencies [392c700]
- Updated dependencies [20153c0]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
- Updated dependencies [ac51564]
- Updated dependencies [a1c89fa]
  - @dxos/echo@0.11.0
  - @dxos/async@0.11.0
  - @dxos/react-ui@0.11.0
  - @dxos/react-ui-editor@0.11.0
  - @dxos/ui-editor@0.11.0
  - @dxos/ui-types@0.11.0
  - @dxos/util@0.11.0
  - @dxos/react-ui-components@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/react-ui-dnd@0.11.0
  - @dxos/react-ui-syntax-highlighter@0.11.0
  - @dxos/debug@0.11.0
  - @dxos/invariant@0.11.0
