# @dxos/plugin-deck

## 0.18.0

### Patch Changes

- 2c50285: Dynamic imports made by the app framework (lazy modules, lazy plugins, remote plugin chunks) now fail with a typed `ModuleImportError` and are reported on the new `ModuleImport` channel instead of auto-disabling the plugin; the deck shows a toast that offers to reload the app.
- 02584ce: "Report an issue" in the command palette files a Linear issue from one line, with optional details, severity, screenshot and debug logs, which are attached to the issue, and names the reporter. The report is saved locally and uploads in the background, with a toast for its progress, so submitting survives a reload or being offline. Dialogs such as search and the command palette open without a delay the first time. Binary values stored through `SqlService` stay binary instead of becoming base64 text.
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
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [62415d8]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [a5df320]
- Updated dependencies [89a0c8f]
- Updated dependencies [ab30077]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [38f956b]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [3f25f94]
- Updated dependencies [6f5a3c5]
- Updated dependencies [695e9c0]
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
- Updated dependencies [5080a7d]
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
- Updated dependencies [5a43453]
- Updated dependencies [0d5f1c0]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
  - @dxos/app-toolkit@0.18.0
  - @dxos/compute@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/app-framework@0.18.0
  - @dxos/react-ui-menu@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-form@0.18.0
  - @dxos/react-ui-dnd@0.18.0
  - @dxos/react-ui-mosaic@0.18.0
  - @dxos/app-graph@0.18.0
  - @dxos/async@0.18.0
  - @dxos/plugin-attention@0.18.0
  - @dxos/plugin-graph@0.18.0
  - @dxos/plugin-observability@0.18.0
  - @dxos/react-ui-attention@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/graph@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/react-focus@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- 812ae94: `AppCapability.surface({ roles })` now takes role tokens (`[AppSurface.Article]`) instead of NSID strings, and `@dxos/app-toolkit/AppSurface` can be imported without loading React, so a `dx.config.ts` can name roles as `AppSurface.*`. Breaking: plugin role modules are renamed to `<Plugin>Surface`: `@dxos/plugin-deck/DeckRole` is now `DeckSurface`, `@dxos/plugin-map/MapRole` is now `MapSurface`, `@dxos/plugin-assistant/ChatSurface` is now `AssistantSurface`, and the projects settings role moves from `ProjectView.Settings` to `@dxos/plugin-projects/ProjectSurface`.
- 9a3313a: Workspace switches fade between two live decks instead of running a view transition, and objects open without one, so both settle several times faster in WebKit. `Hooks.createHeightMemory` and `Hooks.useReservedHeight` let a component hold the height it last rendered at while its content reloads; plugin-stack keeps section heights in `StackCapabilities.SectionHeights`, `mermaid()` takes a `cache` of rendered diagrams, and plugin-deck's `ShownDeckState` provides the deck state a non-live deck renders. CodeMirror themes are built once instead of per editor. `Carousel` mounts a slide's media only on its page (images on neighbouring slides too), and `Carousel.Root` no longer accepts `autoSize`, since a slide without its media would size to nothing.
- 92ef425: A link can name an action that runs on the object it opens, so a public link to a presentation opens already presenting. The URL carries the action as `?action=<name>`, its DXN without the `dxn:` prefix. Plugins contribute actions with `AppCapabilities.LinkAction`, each scoped to internal or public links and to the objects it applies to; `@dxos/app-toolkit/LinkAction` adds the action to a link (`withAction`), finds it (`find`) and strips it (`withoutAction`). The deck runs the action once the object is open, and the boot loader stays up until it has run, for 10 seconds at most.
- 0a4580c: `@dxos/plugin-deck` exports the deck's presentational pane parts as the `Pane` namespace (`Pane.Root`, `Toolbar`, `Sigil`, `Title`, `Tabs`, `Content`; also `@dxos/plugin-deck/Pane`), so a page outside the deck can render Composer's plank chrome.

### Patch Changes

- af82eb1: Folded planks in the sliding deck (Flatten deck off) render as full-height spines with the plank's icon and title, in both piles. A folded plank used to show as a small icon tile at the deck's mid-height, and planks scrolled past the start slid off-screen instead of piling up on the left.
- 4514d15: Moving between two articles no longer empties the plank. The article already on screen is held for the commit the shell paints alone, instead of being replaced by the loading placeholder — which took the editor and its toolbar out of the DOM for about 90ms on every move, and tore down what was there so the next article measured its container from scratch.
- 2176f79: A follower now lands where the leader is scrolled in any article inside a `ScrollArea`, with no follow code in its plugin, and an article comes back where you left it when its plank remounts. Plugins can opt a viewport out with `follow={false}` on `ScrollArea.Viewport`, follow only some fields of a `ViewState` aspect with `follow: { policy: 'write', fields }`, and mark a section with `HomeSection.Root`'s `anchor` so a follower at another width keeps it at the top.
- 3d22d48: You can follow a peer around a space. Follow sits next to Jump and Go to on a peer's row and follows whichever of their sessions moved last; with the sessions toggle on, each session row has a Follow that stays on that session. While you follow, your deck shows theirs: the same planks in their order, scrolled to the plank at the front of theirs, with each plank keeping their top line at the top and the companions they have open. With no planks reported, it opens the object they attend, at the path they opened it from. None of it moves your caret or focus, and they send their location every 100 ms instead of every second. A plank your deck has no URL binding for (a type from a plugin you lack) is left out, and your deck scrolls to the nearest plank of theirs it holds instead. Scrolling, clicking or typing in a plank, attending an object outside what you show of them, going back or forward in history, or pressing Escape stops it, and so does the leader being gone from the space for five seconds. A follow pauses while you cannot open what they attend and picks up again once you can. The Members tab shows a dot while you follow, and the leader's row sits first in its list with Stop. A `Locator` reveal takes `follow` to scroll without moving the caret and answers whether it revealed the anchor, so a follower whose editor mounts late still lands on the leader's line, a deck companion's `badge` atom can hold `true` to draw a dot, and `LayoutOperation.Set` takes `focus: false` to focus no plank and a `workspace` to set the planks in, as `Open` does. View state can now be followed: a `ViewState` aspect declared with `follow: 'write'` has its values for the space and each open object sent with presence, and a follower writes the leader's into its own view state; one declared `follow: 'reveal'` is sent for the follow to apply. The deck reports its front plank as the space's `ViewLocation` and its open companions as `AppCapabilities.Companions`, and the follow applies them with `LayoutOperation.ScrollIntoView` and `UpdateCompanion`. A project's view state is followed, so a follower sees the leader's tab, spec and chart; so is a presentation's slide, and a drawing's camera in tldraw, excalidraw and the 2D canvas, which a drawing variant takes as `camera` and reports with `onCameraChange`. The 2D canvas editor applies a host camera that changes while it is open. A project's view state is now keyed by its EID, so the tab each project last showed resets once. `GraphPath.getEidFromPath` names the object a graph path points at. A schema form's boolean field carries its JSON path as `data-testid`, as text fields do. Leading shows too, in amber on every screen: the Members tab's dot appears on both sides, a follower's leader row rises to the top of Members and carries Stop, and a leader sees its followers under "Following you". Every plank heading, companions included, washes in amber over a one-pixel underline while you follow or are followed, through a new `AppCapabilities.LayoutAccent` the deck applies, and those people's avatars ring in amber. A deck companion takes a `badgeHue` for its rail dot.
- Updated dependencies [b6d1c9c]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [9cb96c7]
- Updated dependencies [caa28b3]
- Updated dependencies [812ae94]
- Updated dependencies [cb058b9]
- Updated dependencies [710da43]
- Updated dependencies [cab57d0]
- Updated dependencies [df16fba]
- Updated dependencies [e8029c3]
- Updated dependencies [c8d6d86]
- Updated dependencies [f142d06]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [cfc5c42]
- Updated dependencies [b97d8ea]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [6a37f4b]
- Updated dependencies [d45bf58]
- Updated dependencies [f82b258]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [0737c44]
- Updated dependencies [908c301]
- Updated dependencies [78e96da]
- Updated dependencies [416201f]
- Updated dependencies [3aef671]
- Updated dependencies [13bc40d]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [2176f79]
- Updated dependencies [9d66bcd]
- Updated dependencies [49df146]
- Updated dependencies [a18cb35]
- Updated dependencies [b15e5c3]
- Updated dependencies [074e3e6]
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
- Updated dependencies [9c5af4a]
- Updated dependencies [2cebedc]
- Updated dependencies [7da5d17]
- Updated dependencies [8d7d5e1]
- Updated dependencies [f299590]
- Updated dependencies [ca2a4a8]
- Updated dependencies [fba77f7]
- Updated dependencies [02254b0]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [6cd526c]
- Updated dependencies [b159f41]
- Updated dependencies [3b37cd1]
- Updated dependencies [9f2cacf]
- Updated dependencies [101f620]
- Updated dependencies [8a66e4e]
- Updated dependencies [8e2f718]
- Updated dependencies [d00cc85]
- Updated dependencies [0a14251]
- Updated dependencies [768db81]
- Updated dependencies [10b3963]
- Updated dependencies [e7ca5d7]
- Updated dependencies [e1d537b]
- Updated dependencies [1a0fff1]
- Updated dependencies [901c1e4]
- Updated dependencies [e67aa80]
- Updated dependencies [e50d1e5]
- Updated dependencies [df65316]
- Updated dependencies [fe3aaf6]
  - @dxos/app-toolkit@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/app-graph@0.17.0
  - @dxos/react-ui-attention@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/app-framework@0.17.0
  - @dxos/react-ui-form@0.17.0
  - @dxos/react-ui-mosaic@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/util@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/async@0.17.0
  - @dxos/plugin-attention@0.17.0
  - @dxos/plugin-graph@0.17.0
  - @dxos/plugin-observability@0.17.0
  - @dxos/react-ui-dnd@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/graph@0.17.0
  - @dxos/log@0.17.0
  - @dxos/react-focus@0.17.0
  - @dxos/react-hooks@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- dc7785a: Composer UI polish: board and calendar controls show translated labels; board cards truncate their titles and draw a light border; card posters cap at 200px; person cards show a 120px headshot with initials in the header; kanbans gain an optional description, which their card shows under the title; and stacked plot bars are supported. A virtual stack re-measures its tiles when a smooth scroll stops, so mailbox tiles no longer overlap; the companion pane stays open when switching planks; a flat plank's breadcrumb title keeps its size and place; L0 space avatars get a stable colour from their id; canvas inspectors float by default; and the calendar article gets the mailbox's filter box with saved views (`QueryEditor` takes `commandHint={false}` to drop its "Press '#' for commands" hint). Agents can enable the Drawing skill themselves.
- 2f76f26: A tab, labelled button or other filled control at either end of a `Toolbar` now starts one gap in from the edge, in line with a list's icon column; plank and complementary headers start their leading control 4px in and the companion header 8px in; and a tab that shows its label only when selected keeps its icon in place as selection changes.
- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/plugin-attention@0.16.0
  - @dxos/plugin-observability@0.16.0
  - @dxos/app-framework@0.16.0
  - @dxos/app-graph@0.16.0
  - @dxos/app-toolkit@0.16.0
  - @dxos/react-ui-attention@0.16.0
  - @dxos/react-ui-dnd@0.16.0
  - @dxos/react-ui-form@0.16.0
  - @dxos/react-ui-menu@0.16.0
  - @dxos/react-ui-mosaic@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/plugin-graph@0.16.0
  - @dxos/async@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/graph@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/react-focus@0.16.0
  - @dxos/react-hooks@0.16.0
  - @dxos/ui-theme@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Patch Changes

- 1f72729: - `@dxos/plugin-deck`: the companion comes back after leaving fullscreen (ending a presentation), instead of staying hidden until a reload.
  - `@dxos/plugin-agent`: a relay only uses the agent's current channels, and a DM the backend refuses falls through to the Composer chat.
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
- Updated dependencies [d250ed2]
- Updated dependencies [55bdf55]
- Updated dependencies [098a536]
- Updated dependencies [25af912]
- Updated dependencies [7b47951]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
- Updated dependencies [2b6a93a]
  - @dxos/react-ui@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/app-framework@0.15.0
  - @dxos/async@0.15.0
  - @dxos/app-toolkit@0.15.0
  - @dxos/plugin-attention@0.15.0
  - @dxos/react-ui-form@0.15.0
  - @dxos/plugin-observability@0.15.0
  - @dxos/app-graph@0.15.0
  - @dxos/react-ui-attention@0.15.0
  - @dxos/react-ui-dnd@0.15.0
  - @dxos/react-ui-menu@0.15.0
  - @dxos/react-ui-mosaic@0.15.0
  - @dxos/plugin-graph@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/graph@0.15.0
  - @dxos/react-hooks@0.15.0
  - @dxos/util@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/react-focus@0.15.0
  - @dxos/ui-theme@0.15.0
  - @dxos/ui-types@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [0715304]
- Updated dependencies [b0e4b60]
- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [4820c02]
- Updated dependencies [5324de6]
- Updated dependencies [b07f49f]
  - @dxos/app-framework@0.14.0
  - @dxos/react-ui-form@0.14.0
  - @dxos/react-ui@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/plugin-observability@0.14.0
  - @dxos/plugin-attention@0.14.0
  - @dxos/plugin-graph@0.14.0
  - @dxos/app-toolkit@0.14.0
  - @dxos/app-graph@0.14.0
  - @dxos/react-ui-attention@0.14.0
  - @dxos/react-ui-dnd@0.14.0
  - @dxos/react-ui-menu@0.14.0
  - @dxos/react-ui-mosaic@0.14.0
  - @dxos/graph@0.14.0
  - @dxos/async@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/react-focus@0.14.0
  - @dxos/react-hooks@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Patch Changes

- 9833b46: The deck shows a plank's companion only when the plank and the companion both fit at their minimum widths. It caps the companion so the pair never runs under the end sidebar, which used to hide the companion's close button. In flat mode, with breadcrumbs, a plank header's controls sit at the header's end. Opening settings closes the companion.
- 5e95c71: A dialog opened with `overlayClasses` or `overlayStyle` (the login gate) is shown in the deck's full-screen overlay again, with the surface centred on it, as before the move to the Ark dialog.
- 8412f8b: In the native desktop app, the window can now be dragged from any non-button spot in the L0 and R0 rails, the sidebar header, plank and companion headings, and the empty deck.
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
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [ff92c50]
- Updated dependencies [3e73e53]
- Updated dependencies [9ab98cd]
- Updated dependencies [8fc641a]
- Updated dependencies [38e2ddb]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [0347f09]
- Updated dependencies [8ebe8d6]
- Updated dependencies [596728d]
- Updated dependencies [64f1a7a]
- Updated dependencies [7715216]
- Updated dependencies [1b37aa8]
- Updated dependencies [1737cad]
- Updated dependencies [321c99f]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [6ea9d4d]
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [a449958]
- Updated dependencies [49731e1]
  - @dxos/react-ui-menu@0.13.0
  - @dxos/compute@0.13.0
  - @dxos/react-ui@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/react-ui-form@0.13.0
  - @dxos/util@0.13.0
  - @dxos/app-toolkit@0.13.0
  - @dxos/app-framework@0.13.0
  - @dxos/plugin-observability@0.13.0
  - @dxos/react-ui-attention@0.13.0
  - @dxos/react-ui-mosaic@0.13.0
  - @dxos/plugin-attention@0.13.0
  - @dxos/plugin-graph@0.13.0
  - @dxos/app-graph@0.13.0
  - @dxos/react-ui-dnd@0.13.0
  - @dxos/async@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/graph@0.13.0
  - @dxos/log@0.13.0
  - @dxos/react-focus@0.13.0
  - @dxos/react-hooks@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/ui-theme@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Minor Changes

- 6d28380: Composer renders mobile natively, projecting the active deck as a navigation stack with a companion
  drawer; plugin-simple-layout is retired and the layout mode it reported as `'simple'` is now
  `'mobile'`. `Card` with `fullWidth` tracks its container instead of holding a minimum width.

  The mobile renderer itself lives in the new (unpublished) `@dxos/plugin-mobile`, which reads deck
  state and owns no state of its own. `plugin-deck` keeps every operation, the URL handler and the
  layout state, and `DeckPlugin.make({ platform: 'mobile' })` now means headless: it contributes no
  React root and no mobile surfaces, leaving those to the mobile plugin. Deck additionally exposes a
  `./hooks` entrypoint, `./overlays` (the shared dialog/popover/toaster shell) and `./testing` (the
  story harness) so a co-registered renderer can drive them.

- 329faa0: The URL is now the deck's only record of what is open, and the relationship between the two is one-way: an operation computes a target and pushes the URL, the URL is projected into deck state, the deck renders. Nothing else writes what is open. This replaces a bidirectional sync between the address bar and persisted deck state that needed five separate guards to referee it, and whose failures cleared the URL on reload.

  A URL resolves asynchronously, so the projection applies it twice: once synchronously by the pairs themselves, so the planks the URL names render their chrome immediately, and again once each pair has resolved to a graph node. Per-plank preferences and the closed-plank record hang off a plank's URL segment rather than its id, so they survive that refinement. A plank whose node has no URL binding cannot be opened and is logged with the extension that produced it.

  `AppGraphBuilder` no longer stamps `properties.urlSegment` onto nodes, and the `BuilderNode` type that described the stamped shape is gone. A node's URL representation comes from `PathResolution.representNode`, which reads the producing extension's binding and so still works for a node whose subtree has momentarily left the graph.

  What is open is no longer persisted. `active` and `inactive` moved out of the deck's stored state into `EphemeralDeckState.open`, keyed by workspace, and `DeckCapabilities.getDeck` merges them with the workspace's persisted preferences so nothing downstream has to know which atom a field came from. A workspace's open planks are remembered for the session and no longer: the URL records only the workspace you are in, so a reload seeds any other workspace from its first child as it does on a first visit. The persisted-state migration is deleted along with them, since a stored blob now carries only preferences and dropping a field the deck no longer knows costs nothing.

  Breaking for plugin authors: `LayoutOperation.Open`'s `navigation` option is no longer read, a node needs a `url` binding on its graph-builder extension to be openable as a plank, and the pinned workspaces lost their `!` id prefix. A plugin's own workspace is now named the way a plugin should name one, by its namespace: `dxos:settings`, `dxos:registry` and `dxos:account`. No space id can collide with a name of that shape, so the namespace is what keeps two plugins from claiming the same workspace.

- 3c85350: Composer now unloads the parts of the graph nothing is showing, and rebuilds them when you return. Plugins contribute `AppCapabilities.AppGraphRetention`s naming the nodes they need, as `{ id, depth? }`, and once any is installed the builder releases what none of them reaches below the root's children. A retention also names the relations whose targets live and die with their source (`attached`), so nothing but the policy decides what counts as a level. The deck keeps the whole of the active workspace, the previous one, and any workspace with a plank on screen, and names `action` and `companion` attached; the debug panel keeps its tree for the session.

  A node's URL now comes from the shape of its id rather than from the extension that produced it, so a node has the same URL whether or not it is loaded, and `Open` navigates at once instead of waiting for its subjects to load. A `UrlBinding` declares its shape with `path` (always segments), `minDepth` (the fewest segments its id spans, default 1), and `workspace`, and a singleton is its key below `path`; a data-dependent binding adds `resolve` for forward resolution, and its id is the node's last segment.

  Breaking: `AppGraphNode.actionRelation()` and `childRelation()` are now the constants `AppGraphNode.action` and `AppGraphNode.child`, with `AppGraph.inverseRelation` for the inbound side; companions now attach through `AppNode.companion` rather than `child`, so an extension returning `AppNode.makeCompanion` or `makeDeckCompanion` must declare that relation, and companions are read with `graph.connections(id, AppNode.companion)`. `GraphBuilder.Store` requires `release` and `outgoing`, `GraphBuilderProps.structural` is replaced by `Retention.attached`, `setRetention` takes a list, `AppCapabilities.AppGraphRetention` is a multi capability, `GraphTreeModelOptions` is removed, and `UrlGrammar.linkedKey`/`linkedPrefix` are now `linked: { key, relation, prefix }`, each field defaulting (`'linked'`, `'linked'`, `'~'`); the app graph learns the linked relation from the grammar, and a reader expands the relation itself. `NotFound.expandPath` is now `AppGraph.expandPath`. A `UrlBinding`'s resolver moves from `path` to `resolve`, `urlRepresentation` returns an `Option`, `GraphBuilder.getNodeExtensionId` and `Inline.owned` are removed, database views are addressed as `db/<type>+<id>` rather than `view/<type>+<id>`, commerce providers as `commerce/<id>` rather than `commerce/providers+<id>`, registry plugin nodes sit under a hidden `plugins` node, and a type section with a `sectionUrlKey` is named by that key (`createTypeSectionPaths` takes it too).

- 3294b3d: A list row now opens as its plank's detail: `LayoutOperation.Open` takes `disposition: 'detail'` with a `pivotId`, and the deck shows the detail in a companion tab beside the list when the deck is flattened, as a plank that replaces the pivot's previous detail when it is not, or pushed onto the stack on mobile. A detail is a named plank under a name the deck derives from the pivot, and `Open`'s `name` still reuses the plank holding a name when adding one, unless Shift asks for a new plank. The companion tab is labelled from the detail node's `typeLabel` property or its object's type (`AppNode.getTypeLabel`), and the detail shares its host plank's attention like any companion.

  Breaking: `DeckSpec`, `AppAnnotation.DeckAnnotation`, the `deck` option on `TypeSection`, `DeckSeed` and collection seeding are removed, along with the `root` and `level` fields on `Open`. `useDetailNavigation` takes only `contextId` and `getPath`, and lists in plugin-inbox, plugin-tasks and plugin-projects no longer contribute their own detail companions. On a flattened deck the open detail lives in deck state rather than the URL, so a shared link opens the list without it.

### Patch Changes

- f4e481a: Navigation in the deck is smoother in three ways. A plank's heading no longer paints its sigil and title as unattended for a frame before flipping: a newly opened plank is attended from its first painted frame. Opening a plank crossfades the content region where the browser supports a view transition. A deck showing several planks at once no longer opens a companion pane beside every one of them before the reader has opened or closed a single one.
- b4a84e6: Collapsing the complementary sidebar no longer forgets which panel was selected, and the sidebar no longer collapses at startup while its companion panels are still loading.
- dd17e57: Deck companions in the complementary sidebar can set `mount` on their node: `always`, `selected` (the default, today's behaviour), or `open`. The trace panel stays mounted, and the Database panel unmounts while the sidebar is collapsed, which stops its query over the whole space.
- bb22f38: Switching companions in the deck's complementary sidebar no longer shows a blank panel while the selection is saved; the clicked companion mounts and highlights at once.
- 513cac6: - plugin-deck: an in-app navigation opens a plank under the node id it already holds, so the projection no longer mounts a placeholder plank and then re-keys it — which remounted the plank and its companion on every document switch.
  - plugin-deck: a plank and the place its companion sits are one container whether or not a companion is attached, so a companion arriving (or being toggled) resizes a seam that was already there instead of re-parenting the plank and rebuilding its editor.
  - plugin-projects: a project's Sessions and Artifacts branches and everything under them are addressed by the `project` key, extending the project's own id (`project/<project>+sessions+<session>`), so opening one from the navtree no longer fails with "node has no URL binding".
- 57d460a: A new identity's default space opens on first run even when its Home is not in the app graph yet.
- 6af89f4: Clicking the active space on the rail now slides the navigation sidebar instead of snapping it, and opening a companion shows the pane at once rather than after its URL resolves. Sidebar and layout slides run faster: 150 ms with an ease-out curve instead of 200 ms ease-in-out.
- df295b2: Stop the dialog and the app behind it flickering while a view transition runs. The app's dialog overlay now carries a `view-transition-name`, so the content group no longer paints over it and hides it for the length of every transition; the dialog's presentation is held as one value while it exits, so a closing dialog no longer loses its content, alignment and overlay styling while it is still on screen; and an open that crosses workspaces animates the chrome swap rather than hard-cutting to an empty deck.
- 08cddf6: Clicking a document in the navigation tree moves attention to the plank it opens, while focus stays on the tree row so the arrow keys keep working. Before this, attention stayed on the document you left. Opening a document within a workspace now crossfades in 50ms instead of 200ms.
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

- a1d42c4: Stop plank reveals and editor autofocus from stealing focus or dismissing open menus (`ScrollIntoView` accepts `focus: false`), and keep error messages and context errors in logs.
- Updated dependencies [a92ea18]
- Updated dependencies [0280a6a]
- Updated dependencies [0c6c186]
- Updated dependencies [86d1482]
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
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [f4e481a]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [c020513]
- Updated dependencies [f82c78f]
- Updated dependencies [1a8043c]
- Updated dependencies [6d52561]
- Updated dependencies [520c34f]
- Updated dependencies [28b7621]
- Updated dependencies [9714c75]
- Updated dependencies [63fc847]
- Updated dependencies [4a0b78b]
- Updated dependencies [2d58ea5]
- Updated dependencies [34a8433]
- Updated dependencies [bd6ba8e]
- Updated dependencies [0fe00c5]
- Updated dependencies [b8762ef]
- Updated dependencies [2d4107f]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [fd23a8b]
- Updated dependencies [5262408]
- Updated dependencies [d194929]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [557e243]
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
- Updated dependencies [b63506b]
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
- Updated dependencies [6c25ed3]
- Updated dependencies [2e4c299]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [b02fe16]
- Updated dependencies [f0d3620]
- Updated dependencies [472ca95]
- Updated dependencies [548e82c]
- Updated dependencies [252ca39]
- Updated dependencies [8fb29b3]
- Updated dependencies [c439ba0]
- Updated dependencies [6af130f]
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
- Updated dependencies [66e9264]
- Updated dependencies [cafa240]
- Updated dependencies [813069c]
- Updated dependencies [84362af]
- Updated dependencies [8cb5553]
- Updated dependencies [9d0132f]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [251f586]
- Updated dependencies [3c85350]
- Updated dependencies [967b130]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [8ca2ac7]
- Updated dependencies [2c06e2e]
- Updated dependencies [098a0bb]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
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
- Updated dependencies [29543ca]
- Updated dependencies [e26af7e]
- Updated dependencies [ab79741]
- Updated dependencies [08cddf6]
- Updated dependencies [efdcf61]
- Updated dependencies [07531e0]
- Updated dependencies [3214dcf]
- Updated dependencies [8efc4f1]
- Updated dependencies [a04ab6e]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [77a2d34]
- Updated dependencies [b00ee72]
- Updated dependencies [5ae704b]
- Updated dependencies [4804da0]
- Updated dependencies [61fe676]
- Updated dependencies [d4b4919]
- Updated dependencies [63e500b]
- Updated dependencies [b72c1a2]
- Updated dependencies [7c426d4]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [2a41efd]
- Updated dependencies [d308bf8]
- Updated dependencies [07514c2]
- Updated dependencies [987f7e1]
- Updated dependencies [142ba02]
- Updated dependencies [1ab4bb8]
- Updated dependencies [e1ee9dd]
- Updated dependencies [a78a66d]
- Updated dependencies [f3c02b3]
- Updated dependencies [32468c3]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [256f286]
- Updated dependencies [306f50d]
- Updated dependencies [8f372ce]
- Updated dependencies [61becad]
- Updated dependencies [690dcaa]
- Updated dependencies [b7822a7]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [5b504b4]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [2513a52]
- Updated dependencies [17ed864]
- Updated dependencies [1d6f730]
- Updated dependencies [b125655]
- Updated dependencies [f4c2702]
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
- Updated dependencies [6fed038]
- Updated dependencies [0a27bde]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [886453b]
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
- Updated dependencies [e3d7a8c]
- Updated dependencies [72b2984]
- Updated dependencies [5dedae9]
- Updated dependencies [693d1b4]
- Updated dependencies [32584c9]
- Updated dependencies [32353e6]
- Updated dependencies [559acfa]
- Updated dependencies [631df48]
- Updated dependencies [d205e96]
- Updated dependencies [e8088ea]
- Updated dependencies [bb94124]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [78523d2]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [a20d4d9]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [85bdad2]
- Updated dependencies [a1d42c4]
- Updated dependencies [77d0026]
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
  - @dxos/ui-theme@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/app-graph@0.12.0
  - @dxos/graph@0.12.0
  - @dxos/react-ui-attention@0.12.0
  - @dxos/react-ui-mosaic@0.12.0
  - @dxos/react-ui-form@0.12.0
  - @dxos/react-focus@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-ui-menu@0.12.0
  - @dxos/plugin-observability@0.12.0
  - @dxos/ui-types@0.12.0
  - @dxos/plugin-graph@0.12.0
  - @dxos/react-hooks@0.12.0
  - @dxos/plugin-attention@0.12.0
  - @dxos/react-ui-dnd@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/app-framework@0.11.1
- @dxos/app-graph@0.11.1
- @dxos/app-toolkit@0.11.1
- @dxos/async@0.11.1
- @dxos/compute@0.11.1
- @dxos/context@0.11.1
- @dxos/echo@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keyboard@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/operation@0.11.1
- @dxos/react-ui-attention@0.11.1
- @dxos/react-ui-dnd@0.11.1
- @dxos/react-ui-form@0.11.1
- @dxos/react-ui-list@0.11.1
- @dxos/react-ui-menu@0.11.1
- @dxos/react-ui-mosaic@0.11.1
- @dxos/react-ui-tabs@0.11.1
- @dxos/ui-types@0.11.1
- @dxos/util@0.11.1
- @dxos/plugin-attention@0.11.1
- @dxos/plugin-graph@0.11.1
- @dxos/plugin-observability@0.11.1

## 0.11.0

### Minor Changes

- e7f0d9e: The deck companion now opens beside the attended plank instead of at the end of the deck: it shares that plank's container, split by a draggable seam whose geometry is the same for every plank/companion pair and in every presentation, and follows attention as the user moves between planks. Attending a plank also brings it to the front of the deck, collapsing the planks after it into the trailing spine pile. The "open companion" control is offered on every plank that has one, and a URL restoring a companion attends the plank it was anchored to. The sliding deck also runs flush to both ends of the viewport (`--main-spacing` is a gap only), and the plank at the front is capped to exactly the space the two spine piles leave it, so the plank after it folds to a spine instead of wedging a part-drawn header against the current plank.
- 5585ec8: Redesign Composer URLs as pair chains (`/w/<workspace>/<key>/<id>/…`) resolved by the graph builder via per-extension `url: { key, kind, path }` declarations (replacing the `NavigationPathResolver` capability), and collapse the deck's layout modes into a single mode: presentation derives from plank count (fullbleed / tiling / sliding) and fullscreen is transient. Navigation is now gesture-based (no `navigationDefault` setting): nav-tree plain click navigates solo (shift adds a plank), and in-plank/card navigation follows the deck — adding beside the origin when sliding and replacing when solo. `LayoutOperation.Open`'s `disposition` values are `solo | add | auto`. Breaking: `LayoutOperation.SetLayoutMode` is removed, `?plank=` URLs are replaced by the pair-chain grammar, `AppCapabilities.NavigationTargetResolver` now declares its real requirement (`Effect<NavigationTarget[], never, Database.Service>`) so implementations no longer need a cast, and the unused `companionFrameSizing` field is dropped from the deck's persisted state (stripped by the existing migration).

### Patch Changes

- bce1dbc: Fix the companion panel failing to open when a caller names only the variant (`~comments`, `~transcript`, `~settings`) rather than a fully qualified companion id.
- ebb6383: Clicking a folded plank's spine now attends that plank instead of handing attention straight back to whichever plank was already on screen; the plank toolbar's fullscreen and close controls are offered regardless of how many planks are open; and the navtree marks the open item as current immediately rather than up to half a second later.
- 1dad41e: Fix the navigation sidebar disappearing permanently at desktop widths after a dismissal persisted from below the `lg` breakpoint.
- f10b1ce: Plugin-declared decks and deck scroll stability. A type can now declare how the deck behaves when one
  of its objects is the root: `AppAnnotation.DeckAnnotation` carries a `DeckSpec` (initial planks and a
  chain of levels), `LayoutOperation.Open` accepts `root` + `level` so opening at a level reuses that
  level's plank and closes the levels below it, Collections are navigation targets that open their
  contents as planks, and the mailbox declares `mailbox / message / attachment` (meta-click opens a
  message in its own plank; a message swap carries the open companion along). Deck scrolling is now
  strictly intent-driven: an in-deck click yields to the navigation it triggers, navigations re-issue
  if a reflow kills the glide, browser scroll anchoring is disabled on the deck viewport, a companion
  opening past the trailing edge is revealed by exactly the overflow, and stale `companionPlanks`
  entries are pruned.
- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [5585ec8]
- Updated dependencies [aea1e6e]
- Updated dependencies [9da013f]
- Updated dependencies [e0e1a9f]
- Updated dependencies [46ec569]
- Updated dependencies [5b05d75]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [ed992c2]
- Updated dependencies [68e61ca]
- Updated dependencies [ed992c2]
- Updated dependencies [a19443b]
- Updated dependencies [3f1fc67]
- Updated dependencies [2048cb3]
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
- Updated dependencies [277e365]
- Updated dependencies [d958118]
- Updated dependencies [2a68c3b]
- Updated dependencies [30ae5eb]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [9f7d5ad]
- Updated dependencies [6067460]
- Updated dependencies [717edc0]
- Updated dependencies [12fd785]
- Updated dependencies [51aaffe]
- Updated dependencies [1a989ed]
- Updated dependencies [f10b1ce]
- Updated dependencies [f7d7735]
- Updated dependencies [717edc0]
- Updated dependencies [5f08a6a]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [3761762]
- Updated dependencies [55bb048]
- Updated dependencies [4bb7e3b]
- Updated dependencies [4df6cf3]
- Updated dependencies [7b270f2]
- Updated dependencies [686fac1]
- Updated dependencies [ed992c2]
- Updated dependencies [105dac4]
- Updated dependencies [37c17cc]
- Updated dependencies [08a3eea]
- Updated dependencies [bb63d91]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
- Updated dependencies [5585ec8]
- Updated dependencies [ac51564]
- Updated dependencies [499dde4]
  - @dxos/echo@0.11.0
  - @dxos/app-graph@0.11.0
  - @dxos/async@0.11.0
  - @dxos/react-ui-list@0.11.0
  - @dxos/react-ui@0.11.0
  - @dxos/app-toolkit@0.11.0
  - @dxos/ui-types@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/app-framework@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/react-ui-form@0.11.0
  - @dxos/react-ui-attention@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/react-ui-mosaic@0.11.0
  - @dxos/react-ui-tabs@0.11.0
  - @dxos/react-ui-menu@0.11.0
  - @dxos/operation@0.11.0
  - @dxos/plugin-graph@0.11.0
  - @dxos/plugin-attention@0.11.0
  - @dxos/keyboard@0.11.0
  - @dxos/plugin-observability@0.11.0
  - @dxos/react-ui-dnd@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
