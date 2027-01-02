# @dxos/react-ui-editor

## 0.18.0

### Minor Changes

- 37c0c6c: Outlines show objects, views and an agent's answers in their rows. A link to a task is a pill with the task's current status, and a link to a view lists the view's live results below it. A view's card and properties are now its editor, where the card showed raw JSON. An item assigned to the assistant with "Assign to Kai" in the row menu is answered in place through the outline's companion chat, with further items nested under it when the answer has several parts. The row menu gains "Toggle checkbox" and "Convert to view", and editor menus show keyboard shortcuts through `EditorMenuItem.keyBinding`. Updating an outline's checkbox by title no longer drops its indentation. Tab nests a row that has no text yet. An inline tag in an indented editor line is no longer clipped.
  
  For plugin authors: `@dxos/ui-editor` adds `liveItems`, `itemRequests`, `requestItem` and `createObjectLinkWatcher`, and `AssistantOperation.RunPromptInChat` takes a `context` that the chat shows folded above the prompt.
- ad06e1e: Add slide templates to presentations: a page of nested grid cells that a slide fills, picked in the layout picker and edited with guides and rulers. A markdown document's tables are now edited in place by a table editor, and a tooltip no longer opens over the menu its trigger has opened. A new markdown table is three columns by three rows of empty cells, with the caret in its first cell. The table's toolbar shows only while the focus is in the table, Backspace or Delete beside a table goes into it without deleting it, and a table that holds a suggested change is shown as its markdown so the change stays in view. On a locked canvas the radial menu shows only Copy, where it used to show every command disabled and submenus that did not open. A slide whose frontmatter says `autosize: true` shrinks its body until each region fits its cell.
- ac46f00: Tables in a markdown document draw the formatting inside their cells (bold, italic, struck and code text, and links), and a cell shows its markdown while it is edited. The handle over a column is at the column's left edge. A table larger than its space scrolls with the overlay scrollbar. The table's toolbar has smaller corners and the same inset on every side. An object's form that closes when done (`ObjectProperties` with `onClose`, such as the rename dialog) opens with the name focused, and Enter in a single-line field, or Cmd/Ctrl+Enter in any, saves and closes it; a number out of bounds, or text that is no number, is first replaced in the field by the value that would be saved.
- 04121a9: `TableEditor.Root` takes `readOnly` to show a table that cannot be edited: its cells are read only, no row or column action is offered, and Tab at the table's edge leaves the table instead of adding a row. The `@dxos/react-ui-editor/testing` entry is now part of the library build (with `@dxos/random`, which it uses, as a dependency), and a row or column inserted after the focused cell was removed puts the focus in a cell that still exists.

### Patch Changes

- 77f7838: The editor's `/` menu now has the same 8px inset above and below its rows as at the sides, also when a highlighted row scrolls into view. Its height follows the theme's row size and counts group labels and separators, so `numItems` items always show.
- 4e894d8: Escape now keeps the toolbar beside selected text closed when it is pressed on one of the toolbar's buttons in a heading or formatted text; it used to open again as the focus went back to the editor.
- 0d57954: A selection change in a fitted `GridEditor` draws again only the cells it selects or deselects, and a `TableEditor` cell is drawn again only when its own text, alignment or block changes, so a large table stays responsive as it is edited.
- fa9d751: A fitted `GridEditor` takes the width of what its cells hold rather than its container's, so a grid wider than its host is scrolled by the host instead of squeezing its columns to nothing. `TableEditorFrame` draws its table in its own scroller, at most 32rem tall, with a band above and beside the table for the tracks' handles. A cell's typed text that was not yet written is dropped when `TableEditor.Root` becomes `readOnly`, so the cell shows the table's own text. `TableEditor.Root` takes `maxRows` and `maxColumns`: a table at either limit offers no insert for that track, and Tab past its last cell leaves it rather than adding a row.
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [695e9c0]
- Updated dependencies [73b5fbd]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [37c0c6c]
- Updated dependencies [bd603b7]
- Updated dependencies [b04f8c0]
- Updated dependencies [b930857]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
- Updated dependencies [d3c40db]
- Updated dependencies [b11bcdc]
- Updated dependencies [ad06e1e]
- Updated dependencies [0d57954]
- Updated dependencies [fa9d751]
- Updated dependencies [5a43453]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [65b8f0d]
  - @dxos/react-ui-menu@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/app-graph@0.18.0
  - @dxos/react-ui-grid-layout@0.18.0
  - @dxos/async@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/log@0.18.0
  - @dxos/random@0.18.0
  - @dxos/util@0.18.0
  - @dxos/react-focus@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- f37ae92: The arrow keys stop on an embedded block instead of skipping it. A selected embed has focus, attention and a focus ring. Enter goes into it, Escape from inside selects it again, and Escape on the selection returns to the line after it, or before it when none follows. From a selected embed, the arrows go on to the text or the next embed, Alt+Up and Alt+Down move it, and Backspace or Delete removes it. An embed renders its content in `Editor.BlockFrame`, which takes the focus, draws the ring and answers these keys through `handleBlockWidgetKey`. plugin-markdown contributes its object links and embeds as `MarkdownCapabilities.ObjectEmbeds`. A spec's editor draws them and takes every `MarkdownCapabilities.ExtensionProvider` through `ProjectHooks.useSpecExtensions`, so an embed is the same in a spec and in a Markdown document, and a spec gets what other plugins add to Markdown, such as diagrams.
- 9f2cacf: A spec's text is the only store for its blocks. plugin-projects draws each block of a kind its dialects define as a form over that kind's schema, offers a slash command per kind, and reads and writes blocks with `ProjectOperation.GetSpecBlocks`, `SetSpecBlock` and `DeleteSpecBlock`. The Specs tab's spec picker nests a spec beneath the specs whose `Ref<spec>` fields cite it. In plugin-code a feature is a `feat` block: the board and the feature companion read the blocks through `ProjectHooks.useSpecBlocks`, and tasks and showcases name a feature by its block key through `SpecItem.Implements` and `Showcase.Demonstrates` with `item`. A migration folds existing feature objects into their specs' text.

  The Specs tab has one toolbar, and every Markdown editor's toolbar groups its tools into Format and Insert, which show their buttons while there is room and fold into menus before anything moves into ⋮. A guided tour step opens the folded group that holds its control. Shared form and picker parts gained what the block forms use: inline labels, header grids, typed array rows, lookups of several values, option details and hues.

  Breaking:

  - plugin-code's feature operations (`CreateFeature`, `UpdateFeature`, `DeleteFeature`, `AddFeatureDependency`, `RemoveFeatureDependency`, `LinkFeatureTask`, `GetFeatures`, `ImportSpecFeatures`, `ExportSpecFeatures`, `ImportFeatureLinks`) are removed. Use the block operations, `CodeOperation.CreateSpec` with `breaks`, `UpdateSpec`, `LinkTask` and `CreateShowcase` with `items`.
  - The feature embeds, `/feature`, the feature article and the spec codec are removed; a spec syncs with its file as text.
  - `@feature` code links are no longer stored on features.
  - A read-only Boolean form field is no longer dimmed, and a `Select` shown as a tag is filled in its option's hue.

### Patch Changes

- df16fba: Popups (menus, selects, comboboxes, popovers) no longer draw a focus ring; the highlighted item shows where focus is. In the chat prompt, the placeholder is shortened to "/ for skills, @ for content", "Add an object" is renamed "Add object", and switching between the tasks and context drawers closes the open drawer before the other opens. The search and add-to-collection dialogs keep their input's inner padding. The prompt's command completions render as a react-ui-list Listbox in a popover above the editor, at most 8 rows tall, whose arrow keys stop at the first and last command instead of wrapping; Escape closes it and leaves focus in the editor. An editor no longer moves focus to its host on an Escape CodeMirror already acted on.

  A polyline locked while its vertices are being edited loses its vertex handles, Delete no longer removes a vertex from it, and a vertex drag the lock lands in the middle of neither previews nor commits a change.

- b8e76f9: Peers' avatars now act on what they view. Clicking an avatar opens the object's viewers with that row highlighted, each with Go to (open the object where the peer has it open in the tree, such as under a collection) or Jump (reveal the peer's selection or viewport, once the object is open). A peer with the object open in several tabs or on several devices is one row whose Jump goes to the session that moved last; a toggle in the list's toolbar lists their sessions under it, each named by its device ("Chrome on macOS"), with a dot for whether it moved in the last minute. A "See everyone in this space" button opens a Members companion listing every online peer by the object they view. Revealing an anchor moved from `CommentConfig.scrollToAnchor` to a per-type `AppCapabilities.Locator`, and `LayoutOperation.ScrollIntoView` drops `cursor`. New devices no longer get a placeholder label, and `getDeviceLabel` (from `@dxos/client/halo`) treats the old placeholders as no label, so devices are named from their platform and OS. A graph node that leaves and comes back, such as a peer who visits Settings, is expanded again, so its row keeps Go to and Jump. Jump goes to a peer's caret only once they have placed one, otherwise to the top of their viewport, and the avatars open the viewers list from the keyboard too.
- 9864a15: When the Default spec view setting is unset, a spec now opens on its source rather than its forms. The source shows each feature and requirement by its label (`F-3`, `F-3.2`), as the forms do, in place of the random key the text stores. A key can no longer be edited there, but a label can be selected on its own, and copying it copies the label. Enter at the end of a requirement starts the next one under a fresh key, ready for its text, and Backspace on an empty requirement removes it. A reference field such as `depends` shows the label of the item it names. The editor's view menu now names its views Preview, Source and Read only, where Preview was labelled Markdown and Source was labelled Plain text; the projects plugin's Default spec view setting uses the same names.
- Updated dependencies [caa28b3]
- Updated dependencies [cb058b9]
- Updated dependencies [73ed632]
- Updated dependencies [df16fba]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [2176f79]
- Updated dependencies [9d66bcd]
- Updated dependencies [b15e5c3]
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
- Updated dependencies [8a66e4e]
- Updated dependencies [d00cc85]
- Updated dependencies [10b3963]
- Updated dependencies [e7ca5d7]
- Updated dependencies [e1d537b]
- Updated dependencies [1a0fff1]
- Updated dependencies [e67aa80]
- Updated dependencies [e50d1e5]
  - @dxos/app-graph@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/util@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/async@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/log@0.17.0
  - @dxos/react-hooks@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/app-graph@0.16.0
  - @dxos/react-ui-menu@0.16.0
  - @dxos/ui-editor@0.16.0
  - @dxos/async@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/react-hooks@0.16.0
  - @dxos/ui-theme@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Patch Changes

- 1bc475e: Typing `@` in a document filters the link picker inline again, so focus stays in the editor and arrow keys and Enter pick a row. The query can hold spaces, so a whole phrase can match an object or name a new one; a double space, moving the cursor out of the query, Escape (which keeps the text) or Enter ends it. The picker lists the same objects as `ObjectCombobox`, labelled the same way and with each type's coloured icon; the editor menu gains `multiWordTriggers` and `EditorMenuItem.iconHue` for this. Creating an object from the picker now makes exactly one object, keeps the typed name for a drawing too, and leaves the cursor after the new link: the create dialog ignores a second pick while it closes, and closing any app dialog returns focus to where it was before it opened.
- Updated dependencies [3b03db7]
- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1e9c017]
- Updated dependencies [1b33a84]
- Updated dependencies [55bdf55]
- Updated dependencies [098a536]
- Updated dependencies [25af912]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
  - @dxos/ui-editor@0.15.0
  - @dxos/react-ui@0.15.0
  - @dxos/async@0.15.0
  - @dxos/app-graph@0.15.0
  - @dxos/react-ui-menu@0.15.0
  - @dxos/react-hooks@0.15.0
  - @dxos/util@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/log@0.15.0
  - @dxos/ui-theme@0.15.0
  - @dxos/ui-types@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [b07f49f]
  - @dxos/react-ui@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/app-graph@0.14.0
  - @dxos/react-ui-menu@0.14.0
  - @dxos/ui-editor@0.14.0
  - @dxos/async@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/react-hooks@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [ecd099a]
- Updated dependencies [d2a6aad]
- Updated dependencies [cb1e218]
- Updated dependencies [ab1bddf]
- Updated dependencies [7d222fc]
- Updated dependencies [e99ee70]
- Updated dependencies [7a177b9]
- Updated dependencies [1894fc1]
- Updated dependencies [64f1a7a]
- Updated dependencies [1b37aa8]
- Updated dependencies [321c99f]
- Updated dependencies [3d05b7f]
- Updated dependencies [49731e1]
  - @dxos/react-ui-menu@0.13.0
  - @dxos/react-ui@0.13.0
  - @dxos/util@0.13.0
  - @dxos/ui-editor@0.13.0
  - @dxos/app-graph@0.13.0
  - @dxos/async@0.13.0
  - @dxos/log@0.13.0
  - @dxos/react-hooks@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/ui-theme@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Patch Changes

- 2e4c299: A markdown field held open no longer paints an empty box before its editor arrives: the CodeMirror view is built in a layout effect, so a pane that switches subjects — a task's description beside its history — renders in one frame instead of dropping everything below the field by the editor's height a frame later.

  Five hand-rolled empty states (no task selected, no task set, no sessions, no message selected, no result selected) now use `Banner.Empty` from `@dxos/react-ui`, so an empty pane reads the same everywhere and announces itself as a status.

  `Empty` moves from `@dxos/react-ui-list` to `@dxos/react-ui` as `Banner.Empty`: it is the same statement a banner makes — a message in place of content — for the one case that carries no valence and paints no surface, and most of its callers are panes rather than lists. Every call site moves with it, and a package that depended on `react-ui-list` only to say "nothing selected" no longer does.

  A task's history records what happened to the work — status, priority, estimate, assignment — and no longer narrates edits to its text. A title or description is edited by typing and commits on every blur, so logging those filled the history with "Description updated." and buried the entries a reader opens it for. The text is still written; it is simply not narrated, and a caller with something to say about such an edit still says it through `options.description`.

  `Column.Section` joins `Column` in `@dxos/react-ui`: a labelled run of content that spans the column's three tracks and re-exposes them, so a heading and plain content sit in the content track while a `Column.Row` inside still reaches the gutters. It is what a detail pane is made of — headings, prose, and rows with a leading control.

  A task's detail pane is now one column rather than four blocks each choosing its own left edge, and the pieces it is made of are components a host can mount on its own. `TaskEditor` is a task's title and markdown description with nothing around them — no create case, no selection, and no list context — which is what `TaskArticle` now renders instead of the list's editing strip. `TaskProperties` renders status, assignee, priority and estimate as a labelled list, each a menu whose trigger shows the value beside its glyph; the assignee's picker offers the space's people. `TaskTags` is the row's chip set, wrapped into a flow beside `TaskMnemonic`, the chip that copies a task's `@mnemonic`. The three sections share one geometry — a fixed 24px glyph column — so a glyph sits on the same axis in each.

  A GitHub link pasted into a description is now a chip in the editor as well as at rest: `linkWidgets` claims the bare `URL` node a GFM autolink produces, not only `[label](url)`, and `plugin-github` names the chip from the URL — `#123`, or `owner/repo`. The same description used to read two ways depending on which surface showed it.

  **Breaking.** `TaskList.Edit` is `TaskList.Editor`, and it renders the fields only: a task's questions and its history belong to the surface with room to answer and to read, so `showQuestions` and `onQuestionAnswer` are gone from `TaskList.Root`, and rows no longer replay the log under their title. `TaskHistory` and `TaskQuestion` place themselves and no longer take `subgrid` or `cells` (a host previously threaded its own column names into each child). A host that answered questions through the list — plugin-assistant's chat — renders them itself now.

- d4b4919: `dx-anchor` preview cards now open on hover by default (`trigger='click'` opts out) with a
  shadcn-style fade+zoom animation; hosts close on `state: false`. Editor block widgets survive
  replacement (root-keyed unmount) and suspending portals; `#`/`@` link chips resolve the linked
  object's label.
- 8048e42: Make the trace panel's cost depend on the viewport rather than the history: the timeline windows its rows through `useWindow` from `@dxos/react-ui-virtual`, the debug span tree renders in a read-only CodeMirror view instead of a whole-document syntax highlighter, and the execution graph builds in linear time with its inputs debounced. `SyntaxHighlighter` renders source above 20k characters unhighlighted, since tokenizing it costs tens of seconds in one synchronous render. A controlled `Editor.View` now syncs its `value` by dispatching only the changed ranges, so an update keeps the reader's folds, selection and scroll position. The trace panel opens at the top rather than pinned to its tail, behind a fade of one row: `ScrollContainer.Fade` takes `classNames` to size its gradient, and `Accordion.Root` takes `border` (on by default) so a host can drop the frame around its items.
- Updated dependencies [6a457ac]
- Updated dependencies [96f94c2]
- Updated dependencies [3c7b013]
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
- Updated dependencies [329faa0]
- Updated dependencies [d770fe7]
- Updated dependencies [ab56cfe]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [2e4c299]
- Updated dependencies [4800a6f]
- Updated dependencies [1b62726]
- Updated dependencies [b02fe16]
- Updated dependencies [5b99c47]
- Updated dependencies [813069c]
- Updated dependencies [967b130]
- Updated dependencies [098a0bb]
- Updated dependencies [bf4f1e6]
- Updated dependencies [ce194c0]
- Updated dependencies [41e2750]
- Updated dependencies [818a096]
- Updated dependencies [4aa6a33]
- Updated dependencies [4f760ce]
- Updated dependencies [9d2466a]
- Updated dependencies [557e243]
- Updated dependencies [29543ca]
- Updated dependencies [08cddf6]
- Updated dependencies [efdcf61]
- Updated dependencies [3214dcf]
- Updated dependencies [a04ab6e]
- Updated dependencies [d4b4919]
- Updated dependencies [ec4f4ca]
- Updated dependencies [d1a69fb]
- Updated dependencies [987f7e1]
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
- Updated dependencies [1d6f730]
- Updated dependencies [fc83abd]
- Updated dependencies [178bc6d]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [6fed038]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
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
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [b2a44d6]
- Updated dependencies [77d0026]
- Updated dependencies [78433b0]
- Updated dependencies [77976e4]
- Updated dependencies [e0a9adb]
- Updated dependencies [f99a6e9]
  - @dxos/ui-theme@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/app-graph@0.12.0
  - @dxos/ui-editor@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-ui-menu@0.12.0
  - @dxos/ui-types@0.12.0
  - @dxos/react-hooks@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/app-graph@0.11.1
- @dxos/async@0.11.1
- @dxos/echo-react@0.11.1
- @dxos/invariant@0.11.1
- @dxos/log@0.11.1
- @dxos/react-ui-menu@0.11.1
- @dxos/ui-editor@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Minor Changes

- 2e10525: The editor's object picker is now a combobox: the query is typed into a search input in the popover instead of into the document, opted into per trigger via `searchTriggers`. In markdown, the picker sorts objects by name and leads with a generic "Add object" that opens the create-object dialog and inserts a link to whatever it creates. Links to internal objects no longer show a raw-URI hover tooltip.

### Patch Changes

- 53fde97: Bump CodeMirror packages (`@codemirror/state`, `@codemirror/view`, `@codemirror/lang-markdown`) to their latest patch releases.
- Updated dependencies [5585ec8]
- Updated dependencies [aea1e6e]
- Updated dependencies [e0e1a9f]
- Updated dependencies [a256a87]
- Updated dependencies [bce1dbc]
- Updated dependencies [a31ef40]
- Updated dependencies [ed992c2]
- Updated dependencies [68e61ca]
- Updated dependencies [ed992c2]
- Updated dependencies [3f1fc67]
- Updated dependencies [717edc0]
- Updated dependencies [2fe5a7a]
- Updated dependencies [d958118]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [9cde1c6]
- Updated dependencies [717edc0]
- Updated dependencies [6e4ac74]
- Updated dependencies [51aaffe]
- Updated dependencies [1a989ed]
- Updated dependencies [59a65a8]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [c9da903]
- Updated dependencies [55bb048]
- Updated dependencies [4df6cf3]
- Updated dependencies [77fff35]
- Updated dependencies [6e624bd]
- Updated dependencies [bb63d91]
- Updated dependencies [392c700]
- Updated dependencies [20153c0]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
- Updated dependencies [a1c89fa]
  - @dxos/app-graph@0.11.0
  - @dxos/async@0.11.0
  - @dxos/react-ui@0.11.0
  - @dxos/ui-editor@0.11.0
  - @dxos/util@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/echo-react@0.11.0
  - @dxos/react-client@0.11.0
  - @dxos/react-ui-menu@0.11.0
  - @dxos/invariant@0.11.0
