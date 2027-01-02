# @dxos/plugin-space

## 0.18.0

### Minor Changes

- 37c0c6c: Outlines show objects, views and an agent's answers in their rows. A link to a task is a pill with the task's current status, and a link to a view lists the view's live results below it. A view's card and properties are now its editor, where the card showed raw JSON. An item assigned to the assistant with "Assign to Kai" in the row menu is answered in place through the outline's companion chat, with further items nested under it when the answer has several parts. The row menu gains "Toggle checkbox" and "Convert to view", and editor menus show keyboard shortcuts through `EditorMenuItem.keyBinding`. Updating an outline's checkbox by title no longer drops its indentation. Tab nests a row that has no text yet. An inline tag in an indented editor line is no longer clipped.
  
  For plugin authors: `@dxos/ui-editor` adds `liveItems`, `itemRequests`, `requestItem` and `createObjectLinkWatcher`, and `AssistantOperation.RunPromptInChat` takes a `context` that the chat shows folded above the prompt.
- 676fd45: `org.dxos.operation.space.create` and `org.dxos.operation.space.delete` also run on EDGE, where there is no `Client`: there they go through HALO's `Space.Service`, which EDGE serves for the invocation's caller. `Space.ServiceApi` gains `delete` (and `Space.deleteSpace`). `space.delete` now takes `{ spaceId }` instead of a live `{ space }`, and `space.create`'s output `space` is optional, since EDGE has no client to open the space in. Create is marked `write` and delete `destructive`.

### Patch Changes

- b930857: Deleting an object now also removes it from the list its parent declares with `ContainerAnnotation` (a presentation's slides), and undo puts it back in place; undo in an automerge-bound editor no longer reverts the document's initial load and blanks the text.
- cc0397f: The tile menu in a type's card view offers Delete for objects filed in a collection, and deleting one removes it from that collection.
- Updated dependencies [6182ac4]
- Updated dependencies [7f6439e]
- Updated dependencies [e5add47]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [95565bc]
- Updated dependencies [70fd4dc]
- Updated dependencies [8352d6b]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [d6ea4ea]
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [5b12b57]
- Updated dependencies [62415d8]
- Updated dependencies [a5df320]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [a5df320]
- Updated dependencies [89a0c8f]
- Updated dependencies [ab30077]
- Updated dependencies [29e7b76]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [e7a9b24]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [38f956b]
- Updated dependencies [0665bc9]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [3f25f94]
- Updated dependencies [6f5a3c5]
- Updated dependencies [695e9c0]
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [174b0e2]
- Updated dependencies [a7af8ed]
- Updated dependencies [664db09]
- Updated dependencies [4690e8b]
- Updated dependencies [0471a3a]
- Updated dependencies [06e681f]
- Updated dependencies [48c6e00]
- Updated dependencies [2c50285]
- Updated dependencies [5dab0a2]
- Updated dependencies [d57c4d2]
- Updated dependencies [fedb60b]
- Updated dependencies [94efc6d]
- Updated dependencies [37c0c6c]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
- Updated dependencies [caaaca2]
- Updated dependencies [352c3fc]
- Updated dependencies [bd603b7]
- Updated dependencies [5780381]
- Updated dependencies [b04f8c0]
- Updated dependencies [7690d3c]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [5080a7d]
- Updated dependencies [02584ce]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
- Updated dependencies [52312c9]
- Updated dependencies [cc0397f]
- Updated dependencies [7e7aa44]
- Updated dependencies [6dc833e]
- Updated dependencies [d3c40db]
- Updated dependencies [2718cd4]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [41b45cf]
- Updated dependencies [b11bcdc]
- Updated dependencies [c9e6cdc]
- Updated dependencies [32f7615]
- Updated dependencies [676fd45]
- Updated dependencies [49790f7]
- Updated dependencies [5a43453]
- Updated dependencies [2a3c74c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
- Updated dependencies [1b4efd0]
  - @dxos/app-toolkit@0.18.0
  - @dxos/compute@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/app-framework@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/client@0.18.0
  - @dxos/react-ui-menu@0.18.0
  - @dxos/types@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-components@0.18.0
  - @dxos/react-ui-form@0.18.0
  - @dxos/plugin-client@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/react-ui-dnd@0.18.0
  - @dxos/react-ui-mosaic@0.18.0
  - @dxos/app-graph@0.18.0
  - @dxos/halo@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/async@0.18.0
  - @dxos/cli-util@0.18.0
  - @dxos/plugin-attention@0.18.0
  - @dxos/plugin-graph@0.18.0
  - @dxos/plugin-settings@0.18.0
  - @dxos/plugin-status-bar@0.18.0
  - @dxos/extractor@0.18.0
  - @dxos/echo-react@0.18.0
  - @dxos/client-protocol@0.18.0
  - @dxos/migrations@0.18.0
  - @dxos/react-client@0.18.0
  - @dxos/react-ui-query@0.18.0
  - @dxos/react-ui-search@0.18.0
  - @dxos/react-ui-table@0.18.0
  - @dxos/echo-protocol@0.18.0
  - @dxos/shell@0.18.0
  - @dxos/react-ui-attention@0.18.0
  - @dxos/react-ui-dashboard@0.18.0
  - @dxos/react-ui-masonry@0.18.0
  - @dxos/react-ui-pickers@0.18.0
  - @dxos/halo-react@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/graph@0.18.0
  - @dxos/context@0.18.0
  - @dxos/display-name@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/progress@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- 92ef425: A link can name an action that runs on the object it opens, so a public link to a presentation opens already presenting. The URL carries the action as `?action=<name>`, its DXN without the `dxn:` prefix. Plugins contribute actions with `AppCapabilities.LinkAction`, each scoped to internal or public links and to the objects it applies to; `@dxos/app-toolkit/LinkAction` adds the action to a link (`withAction`), finds it (`find`) and strips it (`withoutAction`). The deck runs the action once the object is open, and the boot loader stays up until it has run, for 10 seconds at most.
- c9c3867: Add `ExportOperation.Print` and `ExportOperation.Save` with a per-type `AppCapabilities.Exporter` capability. Objects whose type contributes an exporter get "Print…" and "Save as file…" on their article menu. Markdown saves `.md`, sheets save `.csv`, tables save `.dx.json`, and 2D canvas drawings save `.svg`. Print opens the browser print dialog, which can save a PDF. `@dxos/util` gains `printHtml`, `htmlTable` and `escapeHtml`.
- 6cd526c: A space can be published as a read-only copy at a public link, republished or unpublished, and forked from the link into Composer. `SpaceOperation` gains `PublishSpace`, `UnpublishSpace` and `ForkPublication`, and a space gains a `description`. A published space carries `AppAnnotation.PublicationAnnotation` on its properties; `@dxos/plugin-space/PublicationLink` builds the viewer, fork and archive links, and `@dxos/plugin-space/PublicationManifest` is the manifest the viewer host reads. A host contributes `AppCapabilities.ReadOnly` to make the app read-only: plugins read it with `ReadOnly.atom`, `ReadOnly.unless` and `ReadOnly.isActive` from `@dxos/app-toolkit/ReadOnly`, or `Hooks.useReadOnly` and `Hooks.unlessReadOnly` in components, and drop the controls, actions and background work that write. `useObjectMenuItems`, `ObjectForm` and `TableToolbar` take a `readonly` option.
- 97de470: A space can now be migrated off its hypercore control feed onto an Automerge space root that EDGE mints, with `space.internal.migrateSpaceRoot()` or the new "Credential storage → Migrate" button in Composer's space settings. Every other member adopts that same root the next time it opens the space, and `space.internal.data.spaceRootUrl` reports the root a device has adopted. `EdgeHttpClient` gains `migrateSpaceRoot` and `getSpaceRoot`.

### Patch Changes

- 2ffc301: Leaner agent turn prompts. A turn keeps the system prompt it started with: a skill, operation or object bound or unbound mid-turn is announced in a notice instead, in `AiSession` and in code mode, so the prompt cache holds across the turn. Skill definitions are named (`<skill name="…">`). Turns before the last five are compacted: their tool results, reasoning and stats are dropped, and each tool call is kept as a note of its input. The stats block records prompt-cache reads and writes (`cacheReadTokens`, `cacheWriteTokens`). `Dialect` gains `operations`. `queryObjects` names every result by `dxn`, `typename` and `label`, and `includeContent` adds the object's fields beside them.
- df16fba: Popups (menus, selects, comboboxes, popovers) no longer draw a focus ring; the highlighted item shows where focus is. In the chat prompt, the placeholder is shortened to "/ for skills, @ for content", "Add an object" is renamed "Add object", and switching between the tasks and context drawers closes the open drawer before the other opens. The search and add-to-collection dialogs keep their input's inner padding. The prompt's command completions render as a react-ui-list Listbox in a popover above the editor, at most 8 rows tall, whose arrow keys stop at the first and last command instead of wrapping; Escape closes it and leaves focus in the editor. An editor no longer moves focus to its host on an Escape CodeMirror already acted on.

  A polyline locked while its vertices are being edited loses its vertex handles, Delete no longer removes a vertex from it, and a vertex drag the lock lands in the middle of neither previews nor commits a change.

- 2176f79: A follower now lands where the leader is scrolled in any article inside a `ScrollArea`, with no follow code in its plugin, and an article comes back where you left it when its plank remounts. Plugins can opt a viewport out with `follow={false}` on `ScrollArea.Viewport`, follow only some fields of a `ViewState` aspect with `follow: { policy: 'write', fields }`, and mark a section with `HomeSection.Root`'s `anchor` so a follower at another width keeps it at the top.
- 38ebf5e: Tables and sheets show other people's selected cells and ranges. Each one is outlined in the person's member hue and tagged with their name, the same name and color their Markdown cursor shows. A selection stays on its rows when anyone sorts, filters or inserts rows, and focusing a header or a table's draft row clears yours for everyone else. Selecting a commented sheet cell opens its thread only when you move to it, not when someone else's edit shifts its row.

  `react-ui-grid` adds `GridSelectionModel`, the selection state both tables and sheets now use, with cells named by row and column id through a `GridAddressing`. `Grid.Root` takes an `awareness` channel and `Grid.Content` takes `addressing`. `useGridAwareness` creates that channel, a `@dxos/protocols/Awareness` channel on `awareness.selection.<id>` whose value is the selection's corner cells by id, and the grid shows one selection per member. The sheet's cursor and range now come from this model.

  `dx-grid` draws `remoteSelections`, and its `dx-grid-cells-select` event carries the `range` with its plane. It adds `getSelection()`, `getFocusedCell()` and `moveSelection(range, { focus })`, and `refocus(axis, delta)` now moves the selection with focus.

  In the Database section, a type that has a view (such as a table) now shows its caret before it is first expanded. A member who joins a space can now open a table from its type there.

- 1a06754: `queryTypes` called with both `typenames` and `limit` now returns the named types. It used to apply `limit` to the whole sorted type list before picking out the named ones, so a named type sorting past the limit came back as `{ types: [] }`.
- f071de2: The record view and Related panel find related objects by querying the record's references and relations directly, instead of watching every object in the space.
- 9c5af4a: The rename popover for an object now holds its edits until Save, and shows Cancel and Save beneath the form. `ObjectProperties` takes an optional `onClose` that makes it a transient editor rather than a live pane: Save writes every edit at once and calls it, Cancel discards them and calls it. Without `onClose` the component is unchanged, so every properties pane that hosts it still writes each change as it is made. `Form.Viewport` takes a `footer` alongside `scroll`, which pins the actions below the scrolling fields so a form longer than its pane keeps Save in reach.
- 4514d15: An object that no collection lists is now reachable through the object that owns it, so its plank resolves. A presenter slide is the case this fixes: the collection holds the presentation, not the slide, so the walk up the collection tree found nothing, the slide's URL (`object/<id>`) resolved to no path, and the plank it opened from the nav tree sat on "Loading…" for good.
- b8e76f9: Peers' avatars now act on what they view. Clicking an avatar opens the object's viewers with that row highlighted, each with Go to (open the object where the peer has it open in the tree, such as under a collection) or Jump (reveal the peer's selection or viewport, once the object is open). A peer with the object open in several tabs or on several devices is one row whose Jump goes to the session that moved last; a toggle in the list's toolbar lists their sessions under it, each named by its device ("Chrome on macOS"), with a dot for whether it moved in the last minute. A "See everyone in this space" button opens a Members companion listing every online peer by the object they view. Revealing an anchor moved from `CommentConfig.scrollToAnchor` to a per-type `AppCapabilities.Locator`, and `LayoutOperation.ScrollIntoView` drops `cursor`. New devices no longer get a placeholder label, and `getDeviceLabel` (from `@dxos/client/halo`) treats the old placeholders as no label, so devices are named from their platform and OS. A graph node that leaves and comes back, such as a peer who visits Settings, is expanded again, so its row keeps Go to and Jump. Jump goes to a peer's caret only once they have placed one, otherwise to the top of their viewport, and the avatars open the viewers list from the keyboard too.
- 3d22d48: You can follow a peer around a space. Follow sits next to Jump and Go to on a peer's row and follows whichever of their sessions moved last; with the sessions toggle on, each session row has a Follow that stays on that session. While you follow, your deck shows theirs: the same planks in their order, scrolled to the plank at the front of theirs, with each plank keeping their top line at the top and the companions they have open. With no planks reported, it opens the object they attend, at the path they opened it from. None of it moves your caret or focus, and they send their location every 100 ms instead of every second. A plank your deck has no URL binding for (a type from a plugin you lack) is left out, and your deck scrolls to the nearest plank of theirs it holds instead. Scrolling, clicking or typing in a plank, attending an object outside what you show of them, going back or forward in history, or pressing Escape stops it, and so does the leader being gone from the space for five seconds. A follow pauses while you cannot open what they attend and picks up again once you can. The Members tab shows a dot while you follow, and the leader's row sits first in its list with Stop. A `Locator` reveal takes `follow` to scroll without moving the caret and answers whether it revealed the anchor, so a follower whose editor mounts late still lands on the leader's line, a deck companion's `badge` atom can hold `true` to draw a dot, and `LayoutOperation.Set` takes `focus: false` to focus no plank and a `workspace` to set the planks in, as `Open` does. View state can now be followed: a `ViewState` aspect declared with `follow: 'write'` has its values for the space and each open object sent with presence, and a follower writes the leader's into its own view state; one declared `follow: 'reveal'` is sent for the follow to apply. The deck reports its front plank as the space's `ViewLocation` and its open companions as `AppCapabilities.Companions`, and the follow applies them with `LayoutOperation.ScrollIntoView` and `UpdateCompanion`. A project's view state is followed, so a follower sees the leader's tab, spec and chart; so is a presentation's slide, and a drawing's camera in tldraw, excalidraw and the 2D canvas, which a drawing variant takes as `camera` and reports with `onCameraChange`. The 2D canvas editor applies a host camera that changes while it is open. A project's view state is now keyed by its EID, so the tab each project last showed resets once. `GraphPath.getEidFromPath` names the object a graph path points at. A schema form's boolean field carries its JSON path as `data-testid`, as text fields do. Leading shows too, in amber on every screen: the Members tab's dot appears on both sides, a follower's leader row rises to the top of Members and carries Stop, and a leader sees its followers under "Following you". Every plank heading, companions included, washes in amber over a one-pixel underline while you follow or are followed, through a new `AppCapabilities.LayoutAccent` the deck applies, and those people's avatars ring in amber. A deck companion takes a `badgeHue` for its rail dot.
- 7e07e49: Peers viewing the same object show up again. Each plank header shows an avatar for every other member viewing it, the navtree glyph counts them, and a space's row counts the peers viewing the space itself. Avatars keep one order for a given set of peers. Their rings match the attention glyph: accent for a peer attending the object, neutral gray for one who only has it open. Leaving a workspace clears your presence on what it showed. The avatar `current` status now rings with `--color-accent-bg` instead of `--color-focus`.
- e67aa80: `ColorPicker.HueGrid` is a hue-only variant of the color picker whose value is a theme hue's name, and `HuePicker` now opens it in a popover, so every hue fits the grid and the reset button no longer covers a swatch; `HuePicker`'s `onReset` takes no event. `NumberInput` gains `stepper='start'` (the pair before the input), `stepper='split'` (decrement before the input, increment after), `stepperOnHover` (the stepper sits opposite the number and shows only while the row is hovered or focused), `align='end'` for right-aligned figures, and `slider`, a button that opens a slider over `min`..`max`. The space's Database section hides a type whose plugin is disabled (its objects stay reachable), and an object whose plugin is disabled offers a "Find plugin" button that opens the plugin registry filtered by its type. The dev-server variant of the "Composer Plugin" project template has its own id and label, so it no longer appears as a duplicate of plugin-projects' template.
- Updated dependencies [c9a38c1]
- Updated dependencies [b6d1c9c]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [9cb96c7]
- Updated dependencies [caa28b3]
- Updated dependencies [812ae94]
- Updated dependencies [cb058b9]
- Updated dependencies [a458aef]
- Updated dependencies [710da43]
- Updated dependencies [d338edb]
- Updated dependencies [cab57d0]
- Updated dependencies [df16fba]
- Updated dependencies [e8029c3]
- Updated dependencies [c8d6d86]
- Updated dependencies [f142d06]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [1ac444f]
- Updated dependencies [782ee41]
- Updated dependencies [d7dc2fc]
- Updated dependencies [cfc5c42]
- Updated dependencies [7a8b279]
- Updated dependencies [b97d8ea]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [04d5fb1]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [6a37f4b]
- Updated dependencies [d45bf58]
- Updated dependencies [f82b258]
- Updated dependencies [b2d8572]
- Updated dependencies [c80b89d]
- Updated dependencies [6a41aa7]
- Updated dependencies [f3dde57]
- Updated dependencies [68d1c38]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [0737c44]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [1054c31]
- Updated dependencies [416201f]
- Updated dependencies [3aef671]
- Updated dependencies [13bc40d]
- Updated dependencies [59b9d5a]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [2176f79]
- Updated dependencies [2bba392]
- Updated dependencies [38ebf5e]
- Updated dependencies [9d66bcd]
- Updated dependencies [22f759a]
- Updated dependencies [592fdad]
- Updated dependencies [49df146]
- Updated dependencies [a18cb35]
- Updated dependencies [b15e5c3]
- Updated dependencies [ece15ab]
- Updated dependencies [9471682]
- Updated dependencies [074e3e6]
- Updated dependencies [3eefd80]
- Updated dependencies [0d3e4cf]
- Updated dependencies [1a1012b]
- Updated dependencies [92ef425]
- Updated dependencies [17a9e75]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [a843e27]
- Updated dependencies [27b3290]
- Updated dependencies [45e1c93]
- Updated dependencies [03ee407]
- Updated dependencies [6fd1079]
- Updated dependencies [2d585c2]
- Updated dependencies [0166448]
- Updated dependencies [392bed0]
- Updated dependencies [34643a3]
- Updated dependencies [f86f10e]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [8554a26]
- Updated dependencies [80c25fe]
- Updated dependencies [20a14b9]
- Updated dependencies [5970ed3]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [f175a2d]
- Updated dependencies [a9793bf]
- Updated dependencies [9c5af4a]
- Updated dependencies [de25be8]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [7da5d17]
- Updated dependencies [8d7d5e1]
- Updated dependencies [f299590]
- Updated dependencies [ca2a4a8]
- Updated dependencies [fba77f7]
- Updated dependencies [02254b0]
- Updated dependencies [bf1dc0c]
- Updated dependencies [3d06043]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [6cd526c]
- Updated dependencies [b159f41]
- Updated dependencies [97de470]
- Updated dependencies [3b37cd1]
- Updated dependencies [9f2cacf]
- Updated dependencies [101f620]
- Updated dependencies [8a66e4e]
- Updated dependencies [8e2f718]
- Updated dependencies [d00cc85]
- Updated dependencies [0a14251]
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
- Updated dependencies [fe3aaf6]
  - @dxos/types@0.17.0
  - @dxos/app-toolkit@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/app-graph@0.17.0
  - @dxos/react-ui-attention@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/app-framework@0.17.0
  - @dxos/client@0.17.0
  - @dxos/react-ui-form@0.17.0
  - @dxos/react-ui-mosaic@0.17.0
  - @dxos/cli-util@0.17.0
  - @dxos/plugin-client@0.17.0
  - @dxos/context@0.17.0
  - @dxos/react-ui-masonry@0.17.0
  - @dxos/echo-client@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/react-ui-table@0.17.0
  - @dxos/halo@0.17.0
  - @dxos/react-ui-pickers@0.17.0
  - @dxos/client-protocol@0.17.0
  - @dxos/halo-react@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/util@0.17.0
  - @dxos/react-client@0.17.0
  - @dxos/shell@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/async@0.17.0
  - @dxos/react-ui-query@0.17.0
  - @dxos/plugin-attention@0.17.0
  - @dxos/plugin-graph@0.17.0
  - @dxos/plugin-settings@0.17.0
  - @dxos/plugin-status-bar@0.17.0
  - @dxos/extractor@0.17.0
  - @dxos/echo-react@0.17.0
  - @dxos/migrations@0.17.0
  - @dxos/schema@0.17.0
  - @dxos/react-ui-search@0.17.0
  - @dxos/react-ui-components@0.17.0
  - @dxos/react-ui-dashboard@0.17.0
  - @dxos/react-ui-dnd@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/echo-protocol@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/display-name@0.17.0
  - @dxos/graph@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/progress@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [4007fa2]
- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/echo-protocol@0.16.0
  - @dxos/react-ui@0.16.0
  - @dxos/echo-client@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/client@0.16.0
  - @dxos/migrations@0.16.0
  - @dxos/react-client@0.16.0
  - @dxos/plugin-attention@0.16.0
  - @dxos/plugin-client@0.16.0
  - @dxos/plugin-settings@0.16.0
  - @dxos/plugin-status-bar@0.16.0
  - @dxos/app-framework@0.16.0
  - @dxos/app-graph@0.16.0
  - @dxos/app-toolkit@0.16.0
  - @dxos/shell@0.16.0
  - @dxos/react-ui-attention@0.16.0
  - @dxos/react-ui-components@0.16.0
  - @dxos/react-ui-dashboard@0.16.0
  - @dxos/react-ui-dnd@0.16.0
  - @dxos/react-ui-form@0.16.0
  - @dxos/react-ui-list@0.16.0
  - @dxos/react-ui-masonry@0.16.0
  - @dxos/react-ui-menu@0.16.0
  - @dxos/react-ui-mosaic@0.16.0
  - @dxos/react-ui-pickers@0.16.0
  - @dxos/react-ui-query@0.16.0
  - @dxos/react-ui-search@0.16.0
  - @dxos/react-ui-table@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/extractor@0.16.0
  - @dxos/echo-react@0.16.0
  - @dxos/client-protocol@0.16.0
  - @dxos/schema@0.16.0
  - @dxos/types@0.16.0
  - @dxos/cli-util@0.16.0
  - @dxos/plugin-graph@0.16.0
  - @dxos/halo@0.16.0
  - @dxos/halo-react@0.16.0
  - @dxos/async@0.16.0
  - @dxos/context@0.16.0
  - @dxos/display-name@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/graph@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/progress@0.16.0
  - @dxos/protocols@0.16.0
  - @dxos/ui-theme@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Patch Changes

- 3d151fc: In `@dxos/react-ui-canvas`, the view has a fit mode: Fit frames the scene and keeps it framed, refitting once a resize settles and on opening another scene, until the viewer pans or zooms. `SceneView.Root` takes `initialDisplay` / `onDisplayChange` (`SceneDisplay`: snap, guides, fit) so a host can restore and persist those toggles, and a view opens in fit mode unless restored otherwise. A read-only view floats its panels. A link caption on a horizontal run is shortened with an ellipsis to fit between the run's ends, its full text as a tooltip. The camera readout shows only the zoom.

  In `@dxos/plugin-canvas`, the plugin moves to the `beta` tier. A canvas's view is the viewer's own, kept in one view-state object per canvas: read-only, floating panels, grid, guides, fit and camera; the `dockPanels` setting is gone. The drawing menu now lists Read only and Dock/Float panels. A drawing's canvas record may set `readonly` as the default for viewers who have not chosen. A canvas in the section role (a document's embed) is read-only, shows the drawing without its palette or panels, and takes a 3:2 height. The DXOS Architecture space template seeds its drawings, read-only by default, from diagrams laid out ahead of time (`compiled.json`, kept current by a test), plus Composer, DXOS and EDGE documents that link and embed them.

  In `@dxos/plugin-space`, the create-space dialog closes as soon as it is submitted (a failed create is a toast) and its template list aligns with its fields; the collection article is a panel with a Filter… toolbar over a scrolling column of objects, their icons in the hue's text colour; the delete-space dialog's actions sit in `Dialog.Footer`.

  In `@dxos/react-ui`, a field in a toolbar no longer overflows it, and a dialog's action bar has the dialog gutter above as well as below.

  In `@dxos/plugin-registry`, the load-plugin dialog's action sits in `Dialog.Footer`.

- b7fe13f: A relation type described through `space.addType` whose end names a versioned type (`dxn:<typename>:<version>`) now uses that version rather than whichever registration of the typename is found first.
- 6a02061: The status bar's save indicator switches to saving as soon as a change is made, instead of 500 ms later. It no longer reads "saved" while a reload would lose the change.
- 1bddc93: Settings sync no longer fails at startup when the settings space names a settings object that does not exist; it creates a new one and names it instead.
- 743604d: Reordering workspaces in the rail by drag and drop works again, and the new order survives a reload.
- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [9b2a2c0]
- Updated dependencies [94ec06d]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [b7d83c9]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [d0728d8]
- Updated dependencies [460bbc3]
- Updated dependencies [b82150a]
- Updated dependencies [0420f87]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1e9c017]
- Updated dependencies [1b33a84]
- Updated dependencies [16bde33]
- Updated dependencies [d250ed2]
- Updated dependencies [ef9aea9]
- Updated dependencies [55bdf55]
- Updated dependencies [ed1039a]
- Updated dependencies [ce8f092]
- Updated dependencies [9b9a4ca]
- Updated dependencies [37edd53]
- Updated dependencies [098a536]
- Updated dependencies [25af912]
- Updated dependencies [7b47951]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
- Updated dependencies [2b6a93a]
  - @dxos/react-ui@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/echo-client@0.15.0
  - @dxos/echo-protocol@0.15.0
  - @dxos/app-framework@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/plugin-client@0.15.0
  - @dxos/react-ui-components@0.15.0
  - @dxos/async@0.15.0
  - @dxos/app-toolkit@0.15.0
  - @dxos/echo-react@0.15.0
  - @dxos/client@0.15.0
  - @dxos/client-protocol@0.15.0
  - @dxos/plugin-attention@0.15.0
  - @dxos/react-ui-form@0.15.0
  - @dxos/react-ui-query@0.15.0
  - @dxos/plugin-settings@0.15.0
  - @dxos/plugin-status-bar@0.15.0
  - @dxos/app-graph@0.15.0
  - @dxos/react-client@0.15.0
  - @dxos/shell@0.15.0
  - @dxos/react-ui-attention@0.15.0
  - @dxos/react-ui-dashboard@0.15.0
  - @dxos/react-ui-dnd@0.15.0
  - @dxos/react-ui-list@0.15.0
  - @dxos/react-ui-masonry@0.15.0
  - @dxos/react-ui-menu@0.15.0
  - @dxos/react-ui-mosaic@0.15.0
  - @dxos/react-ui-pickers@0.15.0
  - @dxos/react-ui-search@0.15.0
  - @dxos/react-ui-table@0.15.0
  - @dxos/extractor@0.15.0
  - @dxos/cli-util@0.15.0
  - @dxos/migrations@0.15.0
  - @dxos/schema@0.15.0
  - @dxos/types@0.15.0
  - @dxos/plugin-graph@0.15.0
  - @dxos/halo@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/graph@0.15.0
  - @dxos/halo-react@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/display-name@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/progress@0.15.0
  - @dxos/ui-theme@0.15.0
  - @dxos/ui-types@0.15.0

## 0.14.0

### Patch Changes

- 385f3ce: The space Home page no longer holds its sections back or shifts while documents load: Recent reserves placeholder tiles sized from an index-only count, Activity waits for its stats instead of showing zeros, starter prompts show from the cache at once and skip the recent-objects query within the refresh interval, the assistant prompt renders before its chat model opens, and the recent-objects filter no longer repeats types. `Masonry` now lays out at its measured size in its first painted frame instead of starting at zero height, and reveals at once when an earlier mount cached every tile's height.
- 2112757: The navtree's Types section decides which types to show from the space's index-only per-type counts (the same query the space dashboard runs) instead of one live query per type that loaded every object.
- Updated dependencies [0715304]
- Updated dependencies [b0e4b60]
- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [ed52cb7]
- Updated dependencies [6847fe2]
- Updated dependencies [385f3ce]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [4820c02]
- Updated dependencies [5324de6]
- Updated dependencies [b07f49f]
  - @dxos/app-framework@0.14.0
  - @dxos/react-ui-form@0.14.0
  - @dxos/react-ui@0.14.0
  - @dxos/react-ui-list@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/echo-client@0.14.0
  - @dxos/react-ui-masonry@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/cli-util@0.14.0
  - @dxos/plugin-attention@0.14.0
  - @dxos/plugin-client@0.14.0
  - @dxos/plugin-graph@0.14.0
  - @dxos/plugin-settings@0.14.0
  - @dxos/plugin-status-bar@0.14.0
  - @dxos/app-toolkit@0.14.0
  - @dxos/client@0.14.0
  - @dxos/react-ui-table@0.14.0
  - @dxos/app-graph@0.14.0
  - @dxos/react-client@0.14.0
  - @dxos/shell@0.14.0
  - @dxos/react-ui-attention@0.14.0
  - @dxos/react-ui-components@0.14.0
  - @dxos/react-ui-dashboard@0.14.0
  - @dxos/react-ui-dnd@0.14.0
  - @dxos/react-ui-menu@0.14.0
  - @dxos/react-ui-mosaic@0.14.0
  - @dxos/react-ui-pickers@0.14.0
  - @dxos/react-ui-query@0.14.0
  - @dxos/react-ui-search@0.14.0
  - @dxos/extractor@0.14.0
  - @dxos/echo-react@0.14.0
  - @dxos/client-protocol@0.14.0
  - @dxos/migrations@0.14.0
  - @dxos/schema@0.14.0
  - @dxos/types@0.14.0
  - @dxos/graph@0.14.0
  - @dxos/echo-protocol@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/halo@0.14.0
  - @dxos/halo-react@0.14.0
  - @dxos/async@0.14.0
  - @dxos/context@0.14.0
  - @dxos/display-name@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/progress@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Minor Changes

- 9ab98cd: The roots of `@dxos/app-framework`, `@dxos/app-graph`, `@dxos/app-toolkit`, `@dxos/assistant-toolkit`, `@dxos/compute`, `@dxos/effect`, `@dxos/graph`, `@dxos/observability` and every plugin now export namespaces only, and every namespace has its own subpath: import it with `import * as Hooks from '@dxos/app-framework/Hooks'` and call `Hooks.useOperationInvoker()`. A compound component exports its parts (`<ObjectCard.Root>`, `<ObjectCard.Header>`), a single component keeps its own name (`<TracePanel.TracePanel>`), and errors live in the namespace that owns them (`Operation.NoHandlerError`, `Capability.NotFoundError`, `ConnectorSync.DatabaseMissingError`) or in a `<Domain>Error` module (`FunctionsAiError`, `ConnectorError`).

  Breaking: names that were exported flat from a root moved into namespaces, e.g. `ProcessManagerPlugin.make()`, `PluginManager.Context`, `PluginManifest.DEV_SERVER_PORT`, `Progress.makeTraceSink`, `SpaceSurface.RENAME_POPOVER`, `Calendar.getRangeSelectionId`, `AgentSkill.Handlers`, `SlashCommand.resolveSlashCommand`, `SelectionModel.SelectionModel`, `HaloServices.layer`, `PluginStorage.loadPlugins`, `CorePlugins.make()`, `KvsStore.make` (formerly `createKvsStore`), `CardSlot.IconSlot` and `CardSlot.MenuSlot` (formerly `CardIconSlot` and `CardMenuSlot`), `Hooks.useUpdateRow` in `@dxos/app-toolkit` and `OtelTracer.make`/`OtelTracer.layer` in `@dxos/effect`; a plugin's `meta` is `<Name>Plugin.meta`. Flat names nothing imported outside their package are no longer exported. `@dxos/compute/Errors` is removed, `@dxos/app-solid` no longer re-exports `@dxos/app-framework`, and `@dxos/util/Position` is a subpath.

  `HomeSection` and `NamePopover` move from `@dxos/app-framework` to `@dxos/app-toolkit` (`@dxos/app-toolkit/HomeSection`, `@dxos/app-toolkit/NamePopover`), so app-framework no longer depends on `@dxos/react-ui`. A `check-module-structure` guard fails if any app-framework export reaches react-ui again.

### Patch Changes

- 66727e3: Fixes found driving a Composer basics demo. Creating an object from an `@` link keeps the typed name. Creating a type now opens its table, from the create dialog and from the debug object generator. Types and views navigate to their node in the Database section instead of a plank stuck on "Loading…". A table can be created without picking a type: it gets a new type named after it. The table's add-column button appears for a database type. The type and location pickers in the create forms list their options and show their labels. A map created on a table's type offers the type's location properties. Toggling a world-view map shows the whole globe.
- Updated dependencies [ecd099a]
- Updated dependencies [bbe9f18]
- Updated dependencies [d2a6aad]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [44b7b80]
- Updated dependencies [bb2b672]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [32f32a0]
- Updated dependencies [dc16fdd]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [68dc875]
- Updated dependencies [2e96a73]
- Updated dependencies [ec9f207]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [eb14798]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [69a4a85]
- Updated dependencies [c7cc480]
- Updated dependencies [7d222fc]
- Updated dependencies [8980a93]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [ff92c50]
- Updated dependencies [3e73e53]
- Updated dependencies [9ab98cd]
- Updated dependencies [8fc641a]
- Updated dependencies [38e2ddb]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [596728d]
- Updated dependencies [64f1a7a]
- Updated dependencies [7715216]
- Updated dependencies [1b37aa8]
- Updated dependencies [1737cad]
- Updated dependencies [321c99f]
- Updated dependencies [a999417]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [6ea9d4d]
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [fcbb5c4]
- Updated dependencies [a449958]
- Updated dependencies [49731e1]
  - @dxos/react-ui-menu@0.13.0
  - @dxos/compute@0.13.0
  - @dxos/react-ui@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/react-ui-form@0.13.0
  - @dxos/util@0.13.0
  - @dxos/types@0.13.0
  - @dxos/app-toolkit@0.13.0
  - @dxos/client@0.13.0
  - @dxos/plugin-client@0.13.0
  - @dxos/app-framework@0.13.0
  - @dxos/react-ui-attention@0.13.0
  - @dxos/echo-client@0.13.0
  - @dxos/react-ui-mosaic@0.13.0
  - @dxos/react-ui-table@0.13.0
  - @dxos/extractor@0.13.0
  - @dxos/cli-util@0.13.0
  - @dxos/plugin-attention@0.13.0
  - @dxos/plugin-graph@0.13.0
  - @dxos/plugin-settings@0.13.0
  - @dxos/plugin-status-bar@0.13.0
  - @dxos/app-graph@0.13.0
  - @dxos/react-client@0.13.0
  - @dxos/shell@0.13.0
  - @dxos/react-ui-components@0.13.0
  - @dxos/react-ui-dashboard@0.13.0
  - @dxos/react-ui-dnd@0.13.0
  - @dxos/react-ui-list@0.13.0
  - @dxos/react-ui-masonry@0.13.0
  - @dxos/react-ui-pickers@0.13.0
  - @dxos/react-ui-query@0.13.0
  - @dxos/react-ui-search@0.13.0
  - @dxos/echo-react@0.13.0
  - @dxos/client-protocol@0.13.0
  - @dxos/migrations@0.13.0
  - @dxos/schema@0.13.0
  - @dxos/async@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/graph@0.13.0
  - @dxos/log@0.13.0
  - @dxos/echo-protocol@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/halo@0.13.0
  - @dxos/halo-react@0.13.0
  - @dxos/display-name@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/progress@0.13.0
  - @dxos/ui-theme@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Minor Changes

- 4ececc6: Projects and chat sessions can be archived. An archived object leaves the navigation tree but stays
  listed in the space's Database section, where its card shows an "Archived" badge and an Unarchive
  action. Types opt in with `ArchivableAnnotation`; the archive state is `ArchivedAnnotation` in the
  object's meta. `Filter.annotation(annotation)` matches entities carrying any meta annotation, and
  `Filter.annotation(annotation, value)` those whose scalar value is equal, in memory and in SQL.
- 28b7621: Offer themed space templates in the create-space dialog, contributed by any plugin through `AppCapabilities.SpaceTemplate` and built with `@dxos/app-toolkit/SampleSpace`; the onboarding space is one of them, built on demand rather than imported from a bundled archive. Breaking: `ClientEvents.SpacesReady` is now `SpacesAvailable`, and `AppSpace.SAMPLE_SPACE_TAG`/`isSampleSpace` are gone — a space records the template it came from in `AppAnnotation.SpaceTemplateAnnotation` instead.
- 6ef35a6: `Annotation.SetParent` takes options: `set()` makes a field its targets' parent, and `set({ override: false })` claims only targets that have no parent yet, so an object can be listed in several places while one of them owns it. An outgoing reference traversal now returns each array's targets in array order. Collections and project artifacts use this: an object created in a project is filed only there, and a collection that merely lists an object offers Show original and Remove instead of Delete. Breaking: replace `Annotation.SetParent.set(true)` with `Annotation.SetParent.set()`.
- a09e18e: `CreateObjectResult.object` is now optional, and so is the value a `CreateEntryOverride.createObject` resolves to. Some creates legitimately finish without an object: the connector create hands off to an OAuth popup or a credential dialog, and the `Connection` appears later, out of band.

  The contract previously demanded an object, so `plugin-connector` satisfied it with `undefined as unknown as Obj.Unknown` — and every caller that trusted the type then crashed on it. Creating a Connection threw `Invalid argument 'object': expected object` from `Obj.getURI` as the create-object dialog tried to navigate to the thing that did not exist yet. The three call sites that dereferenced the result (`ObjectFormDialog`, the database app-graph-builder extension, and `DefaultProperties`) now check before navigating; `RefField` already did.

  Implementors returning a real object are unaffected. Callers reading `result.object` must now handle `undefined`.

- 5d2ee16: `CreateObjectCustomPanelProps` gains an optional `onCancel`, which the create dialog passes to a plugin's
  `customPanel`. The custom create panels (project, channel, game, drawing, routine, connection) now end
  with Cancel and Save, and their pickers select an option instead of creating it on click.
- a3d45c4: Hide objects from the collection tree when their type is not available in the build, and hide the plugin-registry button in builds without the registry. `Skill`, `Agent` and `Sequence` icons now share the amber hue of `Session`, `Project` and `Routine`, and a curated build no longer offers creating the unfinished `Agent` and `Sequence` types (`AssistantPluginOptions.experimentalTypes`).
- b9d72bb: Reclaim garbage-collected ECHO documents on every peer, and collect objects that were only transitively deleted. `db.runGarbageCollection()` now also sweeps children of deleted parents and relations with a deleted endpoint — objects that query as deleted without carrying a `deleted` flag of their own — and wipes each document's subduction records, which hold most of its bytes. Documents that leave a space directory are wiped locally as the unlink replicates, so one explicit collection frees disk everywhere. Adds `db.retainObjects(keep)`, which replaces the set of objects the space directory tracks by diffing the retained ids against the directory's own maps — clearing a space is now one root change plus a collection, rather than a query over its contents and a soft delete per object. `SpaceOperation.RemoveAllObjects` is built on it and no longer offers undo. Adds `SpaceOperation.CollectGarbage`.
- 77a2d34: Replace `SpaceOperation.OpenCreateObject` with `SpaceOperation.OpenObjectForm`, which returns a reference to the object the user confirmed (or nothing if the dialog was dismissed) instead of taking an `onCreateObject` callback. It also accepts a `schema` for callers with an ad-hoc form schema, and a `mode: 'live'` that adds the object to the database before the form opens — so fields resolving against the database behave as they do after creation — and removes it again on dismissal. This is a breaking rename: replace `OpenCreateObject` with `OpenObjectForm` and `initialFormValues` with `defaults`. A form whose root is a discriminated union now opens on the union's first member, and the required-field asterisk clears once a field holds a value.
- 63e500b: Space object CRUD is now projected from operations, and space operations no longer reach for app
  plugins to do it.

  `addObject`, `getObject`, `updateObject`, `removeObjects` and `queryObjects` are MCP-projected
  operations, so a remote agent reads and writes space objects through the same verbs the app uses.
  `addObject` takes one `object` field that is a union of a live entity and a `{ "@type", ...props }`
  description, so the schema itself admits exactly one form rather than two optional fields policed by
  a handler check; `removeObjects` accepts references alongside live entities,
  and space operations no longer require a capability manager they never use — both so a host without
  the app's UI capabilities can still invoke them.

  Observability events are registered rather than emitted. A plugin contributes an
  `ObservabilityMapping` — the operation, the event name, and how to derive the event's properties
  from the invocation's input and output — through the new `Capabilities.ObservabilityMapping`, and
  plugin-observability listens to the operation invocation stream and sends the event, exactly as undo
  derives an inverse from an `UndoMapping`. `Create`, `Share`, `Migrate`, `AddObject` and `AddType`
  no longer invoke `ObservabilityOperation.SendEvent` themselves, `SpacePlugin`'s `observability`
  option now decides whether the mappings are registered, and `SpaceOperationConfig.observability` is
  removed as a result.

  Skills move to the plugins that own their subject. `@dxos/plugin-connector` now owns the
  `connectors` skill (import `ConnectorsSkill` from it; enabling ConnectorPlugin contributes it), and
  `@dxos/plugin-space` owns the **Database** skill — object CRUD over the projected verbs, exported as
  `DatabaseSkill` from `@dxos/plugin-space/DatabaseSkill`.

  `@dxos/assistant-toolkit`'s own database skill is now chat-context binding alone
  (`contextAdd`/`contextRemove`), so it is renamed: `ChatContextSkill`, keyed `org.dxos.skill.chatContext`,
  exporting `ChatContextHandlers` and `ChatContextOperations`. The `org.dxos.skill.database` key goes
  with the verbs to plugin-space's Database skill, so a chat already bound to it keeps reading and
  writing objects. Everything else either moved to
  plugin-space or was retired as a duplicate: `objectCreate`, `objectDelete`, `objectUpdate`, `query`
  and `load` are covered by the projected verbs; `relationDelete` by `removeObjects`, which already
  accepts relations; `tagAdd`, `tagRemove` and `schemaList` moved as the annotated `addTag`,
  `removeTag` and `queryTypes`; and `relationCreate` and `schemaAdd` merged into plugin-space's
  existing `addRelation` and `addType`, each gaining the described form (a typename, references, or a
  JSON Schema) beside the live one, so the same verb serves an in-process and a remote caller.

  `Capability.getAllAvailable` and `Plugin.activateIfAvailable` are new: they read the app's
  contributions where they exist and return nothing where they do not, declaring no requirement. This
  is what lets `addType` fire `SpaceEvents.TypeAdded` and its `OnTypeAdded` callbacks in the app while
  still running on a host that has neither. Two
  capabilities moved onto the plugin-space verbs with the operations: `queryObjects` gained `in` (scope
  results to objects reachable from the given ones — how queue-backed mail is addressed), and
  `getObject` became `getObjects`, taking an array so a batch of references resolves in one call.

  The `discord` and `linear` skills are removed. Both advertised a tool whose handler set was
  registered nowhere, so invoking either failed at runtime; plugin-discord and plugin-linear already
  own connector-based sync for those services.

  Skill definitions are the atomic unit of MCP projection. A skill's `tools` list decides which
  operations project as MCP tools, and the load-the-skill-first pointer in each tool's description
  derives from that membership (the SEP-2640 shape). **`Operation.mcpTool` is removed** — with
  inclusion decided by skills and safety carried by `Operation.mutation`, nothing was left that the
  operation's own meta could not say: a tool's name is the key's final segment and its description is
  the operation's `description`. The three surviving overrides moved into meta, and
  `ProjectOperation.Create`'s key becomes `projectCreate` (its final segment was a too-generic
  `create`, and the key is now what names the tool). Folding those descriptions into meta also puts
  them in front of the in-app assistant, which never saw the MCP-only text.
  `DatabaseSkill` and `CodeProjectSkill` opt in with `mcpPrompt: true` and list their verbs
  (`CodeProjectSkill` now exports `operations`, spanning the project, task, milestone and outline
  verbs).

  Safety generalized into operation meta: the new `Operation.mutation('none' | 'write' |
'destructive')` annotation classifies an operation's effect on state — side-effect free, mutating
  but recoverable, or irreversible — as a fact about the operation rather than MCP projection
  config. The MCP server maps it to `readOnlyHint`/`destructiveHint` exactly as `safety` did, and
  now also maps the existing `Operation.idempotent` annotation to `idempotentHint`. An unclassified
  operation emits no hints, which clients treat as possibly-destructive.

  The space operations are one namespace: `SpaceObjectOperation`'s verbs (`getObjects`,
  `queryObjects`, `queryTypes`, `updateObject`, `addTag`, `removeTag`) move into `SpaceOperation`, and
  the `@dxos/plugin-space/SpaceObjectOperation` subpath is removed — import them from
  `@dxos/plugin-space/SpaceOperation`. `addType` and `addRelation` also drop their `db` input: the
  database comes from `Database.Service`, which callers key with `{ spaceId }` in the invoke options.

  `addObject`, `addRelation` and `addType` now declare `Database.Service` as a required service, and
  the MCP projection keys the ambient `spaceId` tool parameter off that declaration — only
  space-addressed tools advertise it (`removeObjects` takes its space from the entities or
  space-qualified refs it is given, so it declares nothing and carries no parameter). Resolution is
  strict: the service materializes only from `InvokeOptions.spaceId` (or the parent process's
  environment for nested invocations), so every call site that needs the database passes
  `{ spaceId: db.spaceId }` in options — the create-object entries across the plugins included.

  `@dxos/app-toolkit` gains `NavigationResolver.forType(type, { getPath, getLabel?, position?, pages? })`
  — the whole body of the common custom-section navigation resolver (load the queried object, check it
  is an instance of the type, answer the section's path for it), so contributing one is a one-call
  module. Sections built with `TypeSection.createTypeSectionExtension` still need no resolver at all:
  their url binding ends in the typename, which plugin-space's generic lookup already reads.
  plugin-studio and plugin-inbox now use the helper, and the custom-shaped sections that were missing
  a resolver gained one through it — plugin-blogger (Publication), plugin-code (CodeProject) and
  plugin-commerce (Provider) — so their objects resolve to their sections instead of only the generic
  database path.

  Each plugin exposes one operation handler set, on the subpath convention. `@dxos/plugin-space`'s
  `./operations` subpath is replaced by `./SpaceOperationHandlerSet`, whose single `handlers` set
  carries every space operation — the separate curated "serializable" subset is gone, because the
  constraint that forced it is: the new `Operation.serializable(operations)` serializes a handler
  list tolerantly, dropping (with a warning) the few operations whose input schemas cannot render as
  JSON, so a registry can be fed the full set without an `ImportSpace`-style schema failing the whole
  registration.

  `@dxos/mcp-server`'s two namespaces are renamed. `Gateway` becomes **`McpRegistry`** — "gateway"
  reads as an MCP proxy fronting other servers, which is the opposite of what it is: the host's link
  to its operation registry, which a host implements (`/McpRegistry`). `Server` becomes `McpServer`,
  and it absorbs the skill-backed surface: `McpServer.fromSkills({ skills })` yields the projected MCP surface (prompts, tools,
  `skillLoad`) requiring only `Operation.Service`, beside `McpServer.layer` for a host reading a
  registry through `Gateway`. The name deliberately shadows effect's `McpServer` because it wraps
  it — `toolkit` and `layerStdio` are re-exported, so a host needs one import rather than two under
  different names. The package exports `/Gateway` and `/McpServer`, each with a build entry so the
  published package can resolve them. `Gateway.SkillRecord` carries `tools`.

  Fixed in `@dxos/echo` along the way: a struct with an open rest signature (`Schema.StructWithRest`)
  now survives the JSON Schema round-trip. Effect 4 omits `additionalProperties` when the rest
  signature's value type is unconstrained, and the serializer only restored it for bare records — so
  the decoder rebuilt the struct closed and `addObject`'s draft silently dropped every field beyond
  `@type`. The restore now applies whenever the key is absent, which is unambiguous: a closed struct
  always carries `additionalProperties: false` explicitly.

  `addObject` persists a described object rather than only referencing it. A draft is instantiated detached and `CollectionModel.add` files it by pushing a ref — on the branch that mints a root collection for a space that has none, nothing added the object to the database, so the ref dangled: the call returned an id whose object could not be read back, and nothing replicated. Only the remote path was reachable, since in-process callers pass a live object that is already in a database.

  A database is no longer an operation input. `SpaceOperation.AddObject` and `InboxOperation.AddMailbox` take `target` as an optional _collection_ — absent means the space root — and resolve the database from the invocation's space id instead. A database is an in-process handle that cannot cross an RPC boundary, so accepting one in an input schema only ever worked for in-process callers; naming the space is the form that works for both. Call sites that passed `target: db` drop it (most already passed the matching `spaceId`), and the handlers lose the `Effect.provide(Database.layer(db))` they needed to reconcile an input database against the declared service.

- b72c1a2: Every `LayoutOperation.Open` caller now passes the qualified id of a node the app graph builds, so these opens land on their plank instead of doing nothing: trace-panel links, clipped pages, the routines settings panel (from mailbox, calendar and feed properties and from trigger templates), a newly opened folder (now a workspace switch), messages and events opened from a mailbox or calendar rendered without an `attendableId`, and anything opened from the spotlight window, whose forwarder now passes the whole `Open` input through. The generic database path plugin-space resolves for an object of a stored schema uses the schema's entity id, which is how the database section keys it, and `SpaceOperation.Create` returns the new space's Home path as its `subject`.

  Debug pages have no URL, so `Open` cannot reach them. The debug panel now passes `DebugSurface.PageData`, article data with an `onNavigate(nodeId)` that shows another page, and every page under `root/debug`, in plugin-debug and devtools, registers on the `DebugSurface.Page` role (`org.dxos.plugin.debug.surface.page`) instead of the article role. A plugin that adds a page to the debug panel must register it on that role.

  Breaking: `SettingsPath.getPluginRegistrySectionPath` is removed, along with plugin-settings' `OpenPluginRegistry` handler, which opened a path nothing builds. To open the registry, invoke `SettingsOperation.OpenPluginRegistry` (from `@dxos/app-toolkit/SettingsOperation`, no input); plugin-registry's handler switches to the registry workspace. A build without plugin-registry has no handler for it, so `SettingsOperation.isPluginRegistryAvailable(enabled)` says whether to offer it; the plugin-failure toast drops its registry action when it returns false. The waiting-for-object toast is removed with `SpaceOperation.WaitForObject` and the space plugin's `awaiting` state: the deck already shows a plank that is still loading and fills it in when the object arrives.

- 064a184: `SpaceOperation.DeleteField`, `SpaceOperation.RestoreField`, `KanbanOperation.DeleteCardField`, `KanbanOperation.RestoreCardField` and `TableOperation.AddRow` take the view as a reference (`Ref.Ref(View.View)`) rather than the view object, so their serialized schemas no longer embed the whole View type. Breaking: callers pass `Ref.make(view)`.
- 5662dfc: Render avatar fallbacks whose emoji rely on a variation selector (☀️, ⚙️, ♻️ …) instead of a coloured circle with no symbol. Spaces that are listed but not yet open now hold a place in the sidebar rail, and the account corner holds a plain circle while the client initialises.
- 20e86ba: The Related Objects companion now filters by type: its toolbar offers one toggle per type actually present in the related set, labelled with the type's own icon, label and count, and hidden entirely when there is nothing to narrow. The choice is per-record view state, so the record article's inline Related section — which has no toolbar of its own — narrows with it.

  This replaces the hardcoded exclusion of `org.dxos.type.text` and `org.dxos.type.assistant.chat` from related results; both types are now shown and can be filtered out by the user. Types annotated hidden remain excluded and are never offered as an option. A related-object list no longer includes the subject itself.

- d7bec53: `SpaceOperation.RemoveObjects` now declares `Database.Service`, so a caller must pass `spaceId` in the invoke options: `invokePromise(SpaceOperation.RemoveObjects, { objects }, { spaceId })`. A call without one fails to resolve the service. Every in-repo call site passes it.

  This fixes removal on hosts that have no client `Space`, such as edge operation-service behind composer.dxos.network/mcp, where every `removeObjects` call failed its invariant and nothing was removed.

- 678ba58: App configuration moves out of the personal space and into a dedicated **settings space**, and the personal space becomes an ordinary space.

  The settings space is tagged `org.dxos.space.settings`, locked at genesis so it can never be shared, EDGE-replicated so it follows the user across devices, and hidden from the navtree. It holds the cross-space navtree ordering, the Welcome-dismissed flag, and a new **personal space** setting that stores the id of the space to use as the default target for unscoped content (quick entry, chat, preview and entity lookup). That setting can be repointed at any space from Settings → Your spaces.

  A one-time migration runs on `SpacesReady`: it creates the settings space if absent, copies the space ordering across, designates the existing personal space, and stamps `Personal` into that space's `properties.name` (the display name used to come from a translation).

  `AppSpace.PERSONAL_SPACE_TAG` is deprecated — new profiles no longer set it, and it resolves legacy profiles only. `isPersonalSpace`, `setPersonalSpace` and `resolvePersonalSpace` are renamed to `isLegacyPersonalSpace`, `setLegacyPersonalSpace` and `resolveLegacyPersonalSpace`; `getPersonalSpace` keeps its name but now resolves the setting first. New: `SETTINGS_SPACE_TAG`, `isSettingsSpace`, `getSettingsSpace`, `readPersonalSpaceId`, `setPersonalSpaceId`.

  The space creation dialog gains a **Private space** toggle (default off, ahead of the EDGE replication toggle) which locks membership at genesis. Space sharing UI now keys off `space.membershipPolicy` rather than the personal-space tag, so the Members panel is hidden for any private space, not just the personal one. Renaming, re-iconing and deleting the personal space are no longer blocked, except that the space currently designated as personal still cannot be deleted.

  `HelpOperation.HideWelcome` no longer takes a `space` — the flag is app-wide. It is not migrated, so a dismissed welcome carousel reappears once.

- 7263241: `SpaceOperation.Create` takes an optional `origin` that overrides the invoker's `Database.Origin` for the `space.create` event, so seeded spaces can report `system` rather than `user`. The new `AppAnnotation.addRootCollection(db)` adds a space's root collection as a `system` write, and every place that creates a root collection uses it. Root collections previously reported `unknown`, which counted each new space as a person adding an object.
- 6fed038: Add people you already share a space with to another space: a contact picker on the space members
  article admits them by identity key and returns a `?spaceKey=` join link that brings the guest into
  the space, and the account profile gains a Contacts article. `space.admitContact(contact, role?)`
  takes a role, defaults to Editor instead of Admin, and records the contact's profile; `Contact`
  carries the contact's `did`. `Combobox.Item` forwards extra props, and `Listbox.ItemContent` sizes
  its icon column to wider icons and accepts block content in `description`.

  Breaking: `Clipboard` (`Clipboard.Button`, `Clipboard.IconButton`, `Clipboard.Provider`) and
  `useClipboard` are removed from `@dxos/react-ui`; use `SystemIconButton.Clipboard` with `value` (or
  `onCopy`), adding `iconOnly` for the icon-only form. It needs no provider.

- 77d0026: Added a `RemoveAllObjects` space operation that removes every object from a space except its `SpaceProperties`, emptying the root collection.
- 6a1ec57: Add `Task.attachments`, files a task owns, with `Task.addAttachment`/`Task.removeAttachment` recording each change in the task's history, and the `tasks.addAttachment`/`tasks.removeAttachment` operations. Where plugin-file is installed, files dropped or pasted onto a task's article are stored and attached, with a placeholder card while each uploads and "Remove attachment" in the card's menu.

  `CardMasonry` (plugin-space) is now exported from `@dxos/plugin-space/components`, and `AppSurface.CardMasonryData` gains `size: 'compact'` (cards at three quarters, so a companion fits two columns), `inline` (in the host's flow rather than its own scroller), `pending` placeholder cards, and `CardMenu`, through which a host adds items to each card's menu. The `cardMasonry` surface now activates when requested on its own. A task's attachments and artifacts render through it.

  Image file cards fill the card; agent assignees use a robot glyph; tags centre their content.

  A task delegated to a chat is marked failed when the chat's model request fails, rather than staying started: `DelegationStrategy` gains an optional `onTurnFailed` hook, called when a turn fails (not when it is interrupted), and the supervisor fails the tasks the conversation holds, recording the error in the task's history. Delegating to a chat now names the chat as the assignee's `subject`, so the supervisor no longer mistakes the task for an orphaned sub-agent's; an agent standing for a non-session object reads as "Agent" rather than an id.

  A role-gated surface module (`AppCapability.surface` with `roles`) now logs an error when it loads if one of its surfaces binds a role it did not declare — the omission that left the `cardMasonry` surface unrendered wherever it was requested on its own.

- 5dedae9: A task list's toolbar gains a status selector: a menu of checkboxes, one per status, choosing which statuses the list shows. Hiding a status hides the tasks filed under it too — a sub-task is part of the work its parent stands for — while the query beside it still keeps the ancestors of a match, so searching a narrowed list cannot bring a hidden branch back. Clearing the filter restores every status.

  Arrow keys move through a task list without selecting, and `Enter` opens the focused row. Selecting a task opens its detail, so following focus opened the detail of every row a reader passed on the way to the one they wanted.

  A `cardMasonry` surface renders a list of objects as cards — `plugin-space` implements it, and a host supplies what belongs in the grid rather than the surface deriving it from a subject. A task's companion uses it to show the task's artifacts beneath its editor. Cards also sit a step above the surface behind them (`--color-card-surface` moves to the raised level), so an unbordered card is legible against the plank it is on.

  A windowed tree fills its container again: the row window was positioned with `inline-start-0`/`inline-end-0`, utilities the Tailwind v4 migration dropped, so it had no insets and shrink-wrapped its rows to the width it first measured — a task list or navtree in a wide plank kept a narrow column of rows.

- c209b42: Breaking: static types are hidden unless they opt in with `Annotation.UserType.set()` (types persisted in a space are always shown), and `HiddenAnnotation` and `CollectionItemAnnotation` are removed; mark collection items with `Annotation.UserType.set({ tags: [Collection.ItemTag] })` instead. Collections now accept any user-facing object, objects gain an Add to collection action, `AppCapabilities.DefaultParent` rules decide where an object created without a target is filed (`SpaceOperation.AddObject` consults them and now declares `Capability.Service`), and clicking an object's copy in another collection opens it there.
- 79d5ecf: Project host discovery as operations: `queryPlugins` (plugin-registry, on a new Registry skill), and `queryTypes` now reports each type's version and covers the host registry as well as the space. Invoking an operation that needs no space no longer fails on a session with no spaces. **Breaking:** `invokeOperation` no longer falls back to the session's first space — a space comes only from the call's `spaceId`, an operation's own `spaceId` field, or a space-qualified reference in its arguments, and an operation that acts on a space is refused when the call names none. `McpServer.resolveSpaceId` takes a `{ required }` option accordingly.

### Patch Changes

- 12461e1: Fixes for agent failures seen in the field:

  - `EchoHost.updateIndexes` waits for the changes made before the call, not for the index to go idle.
    A stream of writes (an agent streaming its reply) never left the empty batch idleness needed, so
    every feed-scoped one-shot query issued mid-stream hung until its 20 s timeout. Index sources may
    now report `more` when a limit cut their read short, and `IndexingResult.drained` says a pass
    indexed everything its sources held.
  - An agent no longer fails its whole turn when the between-turn re-read of its context bindings times
    out: `AiContext.Binder.sync` keeps the bindings its live query already holds and logs a warning.
  - A type an agent describes with a closed JSON schema (`additionalProperties: false`) and no `id`
    property now accepts objects: `space-add-type` declares `id` on it, where every `space-add-object`
    used to fail with `Unknown property: id`.
  - The project skill exposes `tasks-move` and `tasks-move-to-set`, so an agent moves a task to another
    project instead of hand-editing both task sets' `tasks` arrays.

- 4862c8e: Fix type-safety and code-quality issues found by an automated code review: eliminated unsafe type casts across compute, echo, and UI-editor packages, normalized half-applied namespace-import usage, replaced flaky sleep-based test synchronization with deterministic waits, and cleaned up duplicated Effect service-layer wiring.
- 6186edc: Fix several surfaces that stayed blank or stale on a cold load because a `Ref`'s `.target` was read without subscribing to it first, a tldraw grid-mode toggle that silently failed to persist, and dozens of invented Tailwind class names that rendered as unstyled text.

  Breaking: `Calendar.Root`'s props (`@dxos/react-ui`) no longer accept `className` — pass `classNames` instead. `@dxos/progress`'s exported `ProgressSnapshot`/`ProgressApi` types are renamed to `Progress.Snapshot`/`Progress.Api`.

- d17d75a: `Ref.loadAll(refs, options?)` loads the targets of a ref array in order. It drops missing targets and, unless `{ deleted: 'include' }` is passed, deleted ones. It replaces `Ref.Array.loadAll`, which rejected when any target was deleted. `Obj.atomReactive(refs, options?)` is its reactive counterpart: it reads loaded targets synchronously, adds the rest as they load, and drops a target once it is deleted. The navtree's collection rows now come from the collection's `objects` array through `Obj.atomReactive` instead of a live query, so a document dragged between collections leaves the old one in the same update that adds it to the new one.
- 938bd20: The space dashboard no longer queries every object in the active space unless a peripheral needs it. Stream Deck reads it only while its bridge is connected, and LaMetric only while a device is configured.
- 318d610: A plugin loaded through Plugins → Dev Server loads from the right server and stays enabled after a reload. `composerPlugin`'s dev and preview servers now fail when their port is taken instead of moving to the next free one, so the setting never loads a plugin from whatever else holds port 3967. Synced plugin settings no longer turn off a plugin the dev plugin depends on, and no longer record the dev plugin's own enabled state as the account's choice.
- 252ca39: A feed append that keeps failing is retried on its backoff only: `db.flush()` and new writes wait for the scheduled retry instead of resending at once, so a persistent storage failure no longer turns every flush into a burst of sends. Errors that cross a service RPC keep their cause chain in the stack, and the space save indicator reports a failed flush as unsaved instead of raising an unhandled rejection.
- cafa240: Fix fresh onboarding creating a duplicate settings space: the settings-space bootstrap now waits for the genesis-created space instead of racing its creation, and profiles already carrying a duplicate resolve the space holding the default-space designation as canonical.
- 279f87b: "Go to connection" on a rejected GitHub token now opens the connection whose token failed, and a navigation error after a successful space import no longer reports the import as failed.
- d90fe83: Modules that require app-shell capabilities (`Client`, attention view state, the app graph) are excluded from the generated capability barrels, so a non-browser host activates these plugins without `MissingProviderError` dependency-graph failures. This covers Node as well as workerd: a Node host no longer activates `NavigationTargetResolver`, `AppGraphBuilder` or `CompanionChatProvisioner`. The browser is unaffected — it resolves the plugin's own `capabilities/index.ts` rather than a generated barrel.
- 9426389: Fix how an operation reads its input and reports a bad one.

  A multi-word text search now narrows instead of widening: the phrase goes to the index whole, where
  the terms are ANDed, rather than being split and OR-ed back together.

  An operation input carrying a property its schema does not declare is now rejected rather than
  dropped, so a misspelled field is an error instead of a plausible-looking wrong answer. An operation
  whose input requires no fields still accepts a no-argument invocation.

  A wire reference reaches a handler decoded when its field is both optional and nullable, so a ref
  field can be set over the wire and not only cleared.

  A rejected reference now names the type expected and the value received, instead of `<Declaration>`,
  and every bad field in a payload is reported at once.

  Loading an object by its own id no longer hangs when a strong dependency of its type is unreachable.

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

- 256f286: Projects gain a lifecycle `status` field (`active | paused | blocked | ended`), surfaced through the MCP-projected verbs, and plugin-projects ships a project-management skill for external agents — including the `/codeProject setup` flow that binds a repo to an existing space. The skill's key segment is `codeProject` because the segment doubles as the projected MCP prompt name and plain `project` belongs to assistant-toolkit's own skill.

  `toEffectSchema` recognizes ECHO's reference sentinel before the generic `type: 'object'` branch, so a reference node widened with structural keywords (as a wire boundary may do for schema-unaware consumers) decodes as a reference instead of a plain struct. Serialization is unchanged — persisted schemas stay byte-identical to previous releases.

  Worker (`workerd`) bundles no longer pull in React. Wrangler resolves `workerd, worker, browser` and never `node`, so a `#capabilities` map offering only `node` and `default` handed workers the browser barrel and its React surfaces. Every plugin with a headless entry now resolves a server-safe barrel under a `workerd` condition, and the `check-module-structure` guards trace with `workerd,worker` — the conditions a worker actually resolves — so a reintroduced leak fails the check instead of passing against a build that is never shipped.

- 3b09a05: `space.queryObjects` now returns `truncated` alongside `results`, so a page capped by `limit` (default 10) can be told from the whole set rather than being read as complete.
- fa79a0e: The object menu offers "Remove from collection" for objects the collection owns, not only ones it links to. Removing an owned object moves it to the space root instead of deleting it. Delete is still only offered for owned objects, and "Show original" only for linked ones.
- efa7836: Fix settings-space duplication on replicating devices, and heal profiles that already carry duplicates.

  Spaces replicate to a freshly joined or recovered device in creation order, so the legacy personal space always landed before the settings space — and because the legacy tag is immutable and outlives migration, the bootstrap concluded "unmigrated legacy profile" and created another settings space on every such boot, which then replicated to every device.

  Absence is unprovable in an eventually-consistent system, so instead of guarding the create the profile now converges. The survivor is the lowest-id tagged space — a pure function of replicated state, so every device picks the same winner and no device can ever tombstone it. Once the survivor is ready, each duplicate's configuration (properties annotations, including the default-space designation, plus the cross-space ordering) is folded into it and the duplicate is tombstoned, which replicates to the user's other devices; a duplicate holding content the salvage does not recognize is kept rather than destroyed.

- 66e5008: The space home page no longer shows the Activity section, which stalled the main thread in large spaces. It will come back once its statistics are computed off the main thread.
- ff45e97: The space home Activity section is back. Its counts and heatmap now come from host-side aggregates, so opening a large space no longer loads every object into the page; the same counts feed the Stream Deck and LaMetric displays.
- 0a27bde: Add `space.resolveUrl` to the database skill, so an MCP agent can turn a pasted Composer URL into
  `echo://` refs for the objects it names and read them with `getObjects`, no `spaceId` needed.
  `UrlPath.readReferences` parses a pathname without the app graph, and `UrlPath.TAIL_SEPARATOR` is
  now the separator the graph builder is configured with.
- baa40a1: Report worker and client startup failures instead of hanging: leader sessions that close or time out release their worker, a worker runtime that fails to start rejects the connection, `ClientProvider` throws initialization errors to the error boundary, an RPC handler defect fails only its own request, and a failed space initialization settles `createSpace` and `waitUntilReady`.
- Updated dependencies [a92ea18]
- Updated dependencies [0280a6a]
- Updated dependencies [5a0fc35]
- Updated dependencies [0c6c186]
- Updated dependencies [86d1482]
- Updated dependencies [af1c007]
- Updated dependencies [12461e1]
- Updated dependencies [4862c8e]
- Updated dependencies [106d38a]
- Updated dependencies [9049c30]
- Updated dependencies [6186edc]
- Updated dependencies [b7d66c8]
- Updated dependencies [e3ceced]
- Updated dependencies [6a457ac]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [96f94c2]
- Updated dependencies [c95def4]
- Updated dependencies [b47fd84]
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [f4e481a]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [c020513]
- Updated dependencies [6388838]
- Updated dependencies [f82c78f]
- Updated dependencies [1a8043c]
- Updated dependencies [6d52561]
- Updated dependencies [520c34f]
- Updated dependencies [28b7621]
- Updated dependencies [9714c75]
- Updated dependencies [3b78bb6]
- Updated dependencies [e954c0f]
- Updated dependencies [9ef5485]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [5df602e]
- Updated dependencies [63fc847]
- Updated dependencies [b4ceea2]
- Updated dependencies [bdb02cd]
- Updated dependencies [48eb05d]
- Updated dependencies [4a0b78b]
- Updated dependencies [2d58ea5]
- Updated dependencies [34a8433]
- Updated dependencies [bd6ba8e]
- Updated dependencies [0fe00c5]
- Updated dependencies [b8762ef]
- Updated dependencies [f3f55a8]
- Updated dependencies [85ad256]
- Updated dependencies [2d4107f]
- Updated dependencies [c56ba34]
- Updated dependencies [ea4093c]
- Updated dependencies [069e8ed]
- Updated dependencies [7becabf]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [fee7666]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [577b434]
- Updated dependencies [7d04444]
- Updated dependencies [5262408]
- Updated dependencies [194b1d3]
- Updated dependencies [d194929]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [557e243]
- Updated dependencies [864cd0d]
- Updated dependencies [ea11703]
- Updated dependencies [5305365]
- Updated dependencies [9c86066]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [9a36b1e]
- Updated dependencies [5dc2419]
- Updated dependencies [a09e18e]
- Updated dependencies [34f7d92]
- Updated dependencies [a3d45c4]
- Updated dependencies [dcf911b]
- Updated dependencies [881f900]
- Updated dependencies [b63506b]
- Updated dependencies [b83b831]
- Updated dependencies [dd17e57]
- Updated dependencies [6d28380]
- Updated dependencies [6af89f4]
- Updated dependencies [329faa0]
- Updated dependencies [d770fe7]
- Updated dependencies [da37a13]
- Updated dependencies [0a01ff7]
- Updated dependencies [1c995c4]
- Updated dependencies [6f4a887]
- Updated dependencies [318d610]
- Updated dependencies [ab56cfe]
- Updated dependencies [1aabb03]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [d0beedc]
- Updated dependencies [731b264]
- Updated dependencies [a69d861]
- Updated dependencies [ba08e65]
- Updated dependencies [2643a00]
- Updated dependencies [362fd0f]
- Updated dependencies [dbff1e4]
- Updated dependencies [3ee20ca]
- Updated dependencies [9817b6f]
- Updated dependencies [f38f3ae]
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
- Updated dependencies [99dcc7c]
- Updated dependencies [b3673ee]
- Updated dependencies [23d2d8c]
- Updated dependencies [915db6a]
- Updated dependencies [3e02201]
- Updated dependencies [6c25ed3]
- Updated dependencies [2e4c299]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [782a442]
- Updated dependencies [b02fe16]
- Updated dependencies [f0d3620]
- Updated dependencies [472ca95]
- Updated dependencies [720c4df]
- Updated dependencies [49271cd]
- Updated dependencies [0426925]
- Updated dependencies [548e82c]
- Updated dependencies [252ca39]
- Updated dependencies [8fb29b3]
- Updated dependencies [c439ba0]
- Updated dependencies [6af130f]
- Updated dependencies [c8b7158]
- Updated dependencies [2c442f9]
- Updated dependencies [0264069]
- Updated dependencies [2922d36]
- Updated dependencies [d62a947]
- Updated dependencies [872f391]
- Updated dependencies [bd792a6]
- Updated dependencies [8608f03]
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [e56276b]
- Updated dependencies [66e9264]
- Updated dependencies [cafa240]
- Updated dependencies [813069c]
- Updated dependencies [84362af]
- Updated dependencies [9d0132f]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [9477170]
- Updated dependencies [eeff74c]
- Updated dependencies [251f586]
- Updated dependencies [3c85350]
- Updated dependencies [967b130]
- Updated dependencies [75d9c7c]
- Updated dependencies [0ef896f]
- Updated dependencies [777d24a]
- Updated dependencies [d2f3d87]
- Updated dependencies [48fd9fe]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [5cf307d]
- Updated dependencies [48ea128]
- Updated dependencies [8ca2ac7]
- Updated dependencies [2c06e2e]
- Updated dependencies [098a0bb]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
- Updated dependencies [a74e9b0]
- Updated dependencies [3ea0b0f]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [4e4c25d]
- Updated dependencies [9c86066]
- Updated dependencies [608a172]
- Updated dependencies [5180720]
- Updated dependencies [b600f72]
- Updated dependencies [3294b3d]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bf4f1e6]
- Updated dependencies [cc45381]
- Updated dependencies [bcfe4c5]
- Updated dependencies [12b6618]
- Updated dependencies [df0ab57]
- Updated dependencies [ce194c0]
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
- Updated dependencies [e26af7e]
- Updated dependencies [ab79741]
- Updated dependencies [08cddf6]
- Updated dependencies [c0e5651]
- Updated dependencies [efdcf61]
- Updated dependencies [3214dcf]
- Updated dependencies [8efc4f1]
- Updated dependencies [a04ab6e]
- Updated dependencies [df22dec]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [1160094]
- Updated dependencies [77a2d34]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [61fe676]
- Updated dependencies [2bb84d8]
- Updated dependencies [d4b4919]
- Updated dependencies [63e500b]
- Updated dependencies [b72c1a2]
- Updated dependencies [7c426d4]
- Updated dependencies [cd4da46]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [5959b41]
- Updated dependencies [2a41efd]
- Updated dependencies [139a3b0]
- Updated dependencies [d308bf8]
- Updated dependencies [07514c2]
- Updated dependencies [987f7e1]
- Updated dependencies [142ba02]
- Updated dependencies [1ab4bb8]
- Updated dependencies [e1ee9dd]
- Updated dependencies [f17ff25]
- Updated dependencies [a5dfa5e]
- Updated dependencies [f3c02b3]
- Updated dependencies [32468c3]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [256f286]
- Updated dependencies [4689d66]
- Updated dependencies [306f50d]
- Updated dependencies [8f372ce]
- Updated dependencies [61becad]
- Updated dependencies [6c881a2]
- Updated dependencies [ddc01c6]
- Updated dependencies [690dcaa]
- Updated dependencies [e207c68]
- Updated dependencies [092f3be]
- Updated dependencies [b7822a7]
- Updated dependencies [cc9b81f]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [c4188a6]
- Updated dependencies [5b504b4]
- Updated dependencies [eb95cd7]
- Updated dependencies [a53cabb]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [5a00dcb]
- Updated dependencies [17ed864]
- Updated dependencies [1d6f730]
- Updated dependencies [f81a4f0]
- Updated dependencies [6668dba]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [9996125]
- Updated dependencies [9e91762]
- Updated dependencies [4f55909]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [dea5df9]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [fc83abd]
- Updated dependencies [9a3f01e]
- Updated dependencies [178bc6d]
- Updated dependencies [58b59d7]
- Updated dependencies [efa7836]
- Updated dependencies [678ba58]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [7263241]
- Updated dependencies [dd039d2]
- Updated dependencies [6fed038]
- Updated dependencies [adcad97]
- Updated dependencies [0a27bde]
- Updated dependencies [f8bfba0]
- Updated dependencies [97b247c]
- Updated dependencies [e288833]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [56276cd]
- Updated dependencies [886453b]
- Updated dependencies [0280a6a]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [582fc22]
- Updated dependencies [892b718]
- Updated dependencies [bda45ac]
- Updated dependencies [63629c5]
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
- Updated dependencies [d205e96]
- Updated dependencies [e8088ea]
- Updated dependencies [bb94124]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [85e6347]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [78523d2]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [a20d4d9]
- Updated dependencies [06cbe76]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [4ae2005]
- Updated dependencies [605455c]
- Updated dependencies [ff93962]
- Updated dependencies [9d8fcbd]
- Updated dependencies [85bdad2]
- Updated dependencies [a1d42c4]
- Updated dependencies [4a10672]
- Updated dependencies [ee180f6]
- Updated dependencies [c209b42]
- Updated dependencies [eda8b55]
- Updated dependencies [11de244]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/app-framework@0.12.0
  - @dxos/app-toolkit@0.12.0
  - @dxos/react-ui-dashboard@0.12.0
  - @dxos/client@0.12.0
  - @dxos/ui-theme@0.12.0
  - @dxos/echo-protocol@0.12.0
  - @dxos/schema@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/react-ui-components@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/app-graph@0.12.0
  - @dxos/graph@0.12.0
  - @dxos/react-ui-attention@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/client-protocol@0.12.0
  - @dxos/echo-client@0.12.0
  - @dxos/types@0.12.0
  - @dxos/plugin-client@0.12.0
  - @dxos/cli-util@0.12.0
  - @dxos/react-ui-list@0.12.0
  - @dxos/react-ui-mosaic@0.12.0
  - @dxos/react-ui-form@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/plugin-settings@0.12.0
  - @dxos/util@0.12.0
  - @dxos/halo@0.12.0
  - @dxos/shell@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-ui-menu@0.12.0
  - @dxos/ui-types@0.12.0
  - @dxos/plugin-graph@0.12.0
  - @dxos/context@0.12.0
  - @dxos/react-ui-search@0.12.0
  - @dxos/extractor@0.12.0
  - @dxos/echo-react@0.12.0
  - @dxos/migrations@0.12.0
  - @dxos/react-client@0.12.0
  - @dxos/react-ui-table@0.12.0
  - @dxos/plugin-attention@0.12.0
  - @dxos/plugin-status-bar@0.12.0
  - @dxos/react-ui-dnd@0.12.0
  - @dxos/react-ui-masonry@0.12.0
  - @dxos/react-ui-pickers@0.12.0
  - @dxos/halo-react@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/display-name@0.12.0
  - @dxos/invariant@0.12.0
  - @dxos/progress@0.12.0

## 0.11.1

### Patch Changes

- @dxos/app-framework@0.11.1
- @dxos/app-toolkit@0.11.1
- @dxos/async@0.11.1
- @dxos/cli-util@0.11.1
- @dxos/client@0.11.1
- @dxos/client-protocol@0.11.1
- @dxos/compute@0.11.1
- @dxos/context@0.11.1
- @dxos/display-name@0.11.1
- @dxos/echo@0.11.1
- @dxos/echo-client@0.11.1
- @dxos/echo-react@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/extractor@0.11.1
- @dxos/halo@0.11.1
- @dxos/halo-react@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/migrations@0.11.1
- @dxos/protocols@0.11.1
- @dxos/react-client@0.11.1
- @dxos/react-ui@0.11.1
- @dxos/react-ui-attention@0.11.1
- @dxos/react-ui-components@0.11.1
- @dxos/react-ui-dashboard@0.11.1
- @dxos/react-ui-dnd@0.11.1
- @dxos/react-ui-form@0.11.1
- @dxos/react-ui-list@0.11.1
- @dxos/react-ui-masonry@0.11.1
- @dxos/react-ui-menu@0.11.1
- @dxos/react-ui-mosaic@0.11.1
- @dxos/react-ui-pickers@0.11.1
- @dxos/react-ui-search@0.11.1
- @dxos/react-ui-table@0.11.1
- @dxos/react-ui-tabs@0.11.1
- @dxos/schema@0.11.1
- @dxos/shell@0.11.1
- @dxos/types@0.11.1
- @dxos/ui-theme@0.11.1
- @dxos/ui-types@0.11.1
- @dxos/util@0.11.1
- @dxos/plugin-attention@0.11.1
- @dxos/plugin-client@0.11.1
- @dxos/plugin-graph@0.11.1
- @dxos/plugin-observability@0.11.1
- @dxos/plugin-settings@0.11.1
- @dxos/plugin-status-bar@0.11.1

## 0.11.0

### Minor Changes

- 179afc6: Add `dx space export` and `dx space import` commands. Export writes a space archive to disk in either the binary storage-dump format (includes document history) or a JSON snapshot of current object state; import reads an archive of either format back as a new space.

### Patch Changes

- 51aaffe: Rename `Message.Content` to `Message.Body` and add a new optional `Message.Content` wrapper that carries the message's default padding. `Card.Root` accepts a `gutter` prop so a card whose body is a form insets its fields like a standalone form.
- 25272e3: Keep the sync status indicator a single colour in every state; the icon and label continue to convey status.
- 0e3a1a9: Distinguish a stalled replication from a lost EDGE connection in the sync status indicator, and stop reporting a stall while replication is still making progress.
- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [aea1e6e]
- Updated dependencies [9da013f]
- Updated dependencies [e0e1a9f]
- Updated dependencies [46ec569]
- Updated dependencies [5b05d75]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [a77e1a2]
- Updated dependencies [eec72c5]
- Updated dependencies [ed992c2]
- Updated dependencies [e510f3b]
- Updated dependencies [ed992c2]
- Updated dependencies [a83d98a]
- Updated dependencies [fe63f19]
- Updated dependencies [a19443b]
- Updated dependencies [3f1fc67]
- Updated dependencies [6df314a]
- Updated dependencies [962c8cd]
- Updated dependencies [2048cb3]
- Updated dependencies [856c4f0]
- Updated dependencies [382d00d]
- Updated dependencies [382d00d]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [6a03a30]
- Updated dependencies [2fe5a7a]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [717edc0]
- Updated dependencies [d547045]
- Updated dependencies [6439417]
- Updated dependencies [277e365]
- Updated dependencies [ba7aabf]
- Updated dependencies [410a019]
- Updated dependencies [d958118]
- Updated dependencies [2a68c3b]
- Updated dependencies [30ae5eb]
- Updated dependencies [6d2afe0]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [9cde1c6]
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [c727a43]
- Updated dependencies [9f7d5ad]
- Updated dependencies [9ded6b9]
- Updated dependencies [6067460]
- Updated dependencies [717edc0]
- Updated dependencies [12fd785]
- Updated dependencies [51aaffe]
- Updated dependencies [801b77f]
- Updated dependencies [d547045]
- Updated dependencies [bda1a02]
- Updated dependencies [0a4bbde]
- Updated dependencies [832d150]
- Updated dependencies [aea1e6e]
- Updated dependencies [f10b1ce]
- Updated dependencies [f7d7735]
- Updated dependencies [717edc0]
- Updated dependencies [5f08a6a]
- Updated dependencies [114fb98]
- Updated dependencies [37874ce]
- Updated dependencies [b591791]
- Updated dependencies [848ba1b]
- Updated dependencies [f15c632]
- Updated dependencies [3761762]
- Updated dependencies [c9da903]
- Updated dependencies [55bb048]
- Updated dependencies [c727a43]
- Updated dependencies [14848a1]
- Updated dependencies [4bb7e3b]
- Updated dependencies [179afc6]
- Updated dependencies [4df6cf3]
- Updated dependencies [7b270f2]
- Updated dependencies [686fac1]
- Updated dependencies [ed992c2]
- Updated dependencies [105dac4]
- Updated dependencies [96109be]
- Updated dependencies [37c17cc]
- Updated dependencies [f0ec728]
- Updated dependencies [08a3eea]
- Updated dependencies [bb63d91]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
- Updated dependencies [a49131a]
- Updated dependencies [5585ec8]
- Updated dependencies [4f24c4e]
- Updated dependencies [ac51564]
- Updated dependencies [499dde4]
  - @dxos/echo@0.11.0
  - @dxos/async@0.11.0
  - @dxos/schema@0.11.0
  - @dxos/react-ui-list@0.11.0
  - @dxos/react-ui@0.11.0
  - @dxos/app-toolkit@0.11.0
  - @dxos/plugin-client@0.11.0
  - @dxos/client@0.11.0
  - @dxos/ui-types@0.11.0
  - @dxos/react-ui-search@0.11.0
  - @dxos/echo-client@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/client-protocol@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/app-framework@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/react-ui-form@0.11.0
  - @dxos/halo@0.11.0
  - @dxos/react-ui-components@0.11.0
  - @dxos/react-ui-attention@0.11.0
  - @dxos/types@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/echo-react@0.11.0
  - @dxos/react-ui-mosaic@0.11.0
  - @dxos/react-ui-masonry@0.11.0
  - @dxos/extractor@0.11.0
  - @dxos/react-client@0.11.0
  - @dxos/shell@0.11.0
  - @dxos/cli-util@0.11.0
  - @dxos/react-ui-tabs@0.11.0
  - @dxos/react-ui-menu@0.11.0
  - @dxos/plugin-status-bar@0.11.0
  - @dxos/migrations@0.11.0
  - @dxos/react-ui-table@0.11.0
  - @dxos/plugin-graph@0.11.0
  - @dxos/plugin-settings@0.11.0
  - @dxos/plugin-attention@0.11.0
  - @dxos/plugin-observability@0.11.0
  - @dxos/react-ui-dashboard@0.11.0
  - @dxos/react-ui-dnd@0.11.0
  - @dxos/react-ui-pickers@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/display-name@0.11.0
  - @dxos/halo-react@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
