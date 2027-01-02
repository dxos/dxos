# @dxos/app-toolkit

## 0.18.0

### Minor Changes

- 6182ac4: Documents and outlines can be read for names and facts while people write in them, and one Insights companion shows the names, facts and pipeline runs of a document, an outline, a chat or an email in place of the Facts and Pipeline companions.
  
  An outline row's menu opens on a press rather than on hover, and editor menus highlight the item under the pointer.
  
  A document can turn its spelling and grammar checks on or off, each by itself, in its properties; one it leaves alone follows the user's settings.
  
  The comment agent is now the comments agent: `AppCapabilities.CommentAgentRunner` is renamed `CommentsAgentRunner`.
  
  The number of a numbered markdown heading is the size of its heading again.
  
  A canvas has its zoom buttons in a floating bar at the bottom left instead of in the toolbar, whose display buttons stay at the right in a read-only scene, and the inspectors in its panel have no frame around them.
  
  `Toolbar.Separator` is replaced by `Toolbar.Gap`, which parts two groups of items, and `Toolbar.Spacer`, which pushes what follows to the end. A gap is a short space, and a line only in a toolbar with the new `framed` prop, which draws a border around it. In `@dxos/react-ui-menu`, `MenuBuilder.separator('line')` is now `gap()` and `separator('gap')` is `spacer()`; `createLineSeparator` and `createGapSeparator` are `createGap` and `createSpacer`. In `@dxos/app-toolkit`, `makeToolbarSeparator` is `makeToolbarGap`.
  
  A channel opened right after joining its space shows its messages once its feed has loaded, instead of staying empty.
  
  Clients made with `TestBuilder`, `createInitializedClients` or `withMultiClientProvider` can share a `MemoryEdgeFeeds` (from `@dxos/client-services/testing`) as their `feedRelay`, so what one appends to a feed reaches the others without EDGE.
- 1aaee09: Channels and thread chats support replies, editing and deleting your own messages, emoji reactions to other people's, `@` mentions that alert people through their inbox, `+` object links, `/` commands, shortcodes for every emoji and starting a call, and a meeting can be created without a calendar event. Mentioning `@Kai` in a channel or thread chat gets a reply from the assistant, which works in a sub-thread of the chat's feed (`AppCapabilities.ChatAgentRunner`), shows the step it is at and can be stopped from the message's toolbar, as it now also does in comment threads (`PendingReply` in `@dxos/app-toolkit`). Its replies link the objects it created, and comments draw such links as chips. A new comment's input takes focus also when another companion tab was showing. It can create and edit objects from there but not delete them: `Process.Authority.withhold` refuses a process, and whatever it spawns, the operations of a mutation class. A chat's messages fade out under its top edge (`MessageList.Fade`; `ScrollContainer.Fade` takes `visible` from a host that scrolls its own viewport), and an SVG drawing spans its whole card. A call that cannot be joined now shows why, and the call button is disabled for an identity with no DXOS account. The assistant, chats and comments share one input (`ChatComposer` in `@dxos/react-ui-chat`) and one message list, and the assistant links objects with `+` instead of `@`. Breaking: `Message.Textbox`, `Message.Group` and the `editable` and `currentId` props are removed from `@dxos/react-ui-thread`; pass `onMessageUpdate`, `onMessageDelete` and `onMessageReply` to `Thread.Root` to offer editing, deleting and replying.
- 62415d8: Local Claude Code runs on the space's connected Claude subscription token: the Claude Code connect form can fetch the token by running `claude setup-token`, the local agent host lends it to `claude` in place of the machine's own login, and the connection page shows the subscription's plan usage. Credential forms can declare a fill operation, and app-toolkit adds `Hooks.useAction`, which runs an app-graph-style action from a UI event with pending state, an optional error toast and cancellation. GitHub pull request and issue links in assistant chat render as pills, and a pull request card's menu has an "Open in Composer" action.
- b3a4549: `dx eval` and the MCP server's `runScript` now run a program the way a Composer agent's `eval` call runs: as a script process spawned through the host's process manager, and in the CLI on a worker thread with its own ECHO client, so a program that outruns its timeout is stopped. `dx eval` also reaches the operations and skills of the plugins enabled in the profile, not only the CLI's built-in set, and binds the service broker to the space it opens, so a program reaches space-scoped services that read the space's credentials. Breaking: `evaluate` needs `Process.ManagerService` in its `runtime`, and `McpServer`'s `script: { sandbox }` option also takes `processes`. `WorkerSandbox.echoServices` builds the worker's services from a client's rpc surface. A script that ran and failed is logged at info level instead of error, since the failure is the program's answer.
  
  Services can now be discovered through the `ServiceBroker`. A contract may declare `metadata`, a record of schemas like its methods and properties, and several providers can then serve it at once, each declared with `Service.provide(contract, { id, metadata, … })`. `ServiceBroker.query(contract, filter?)` returns every provider the broker reaches, in its own host and over rpc, as a list of `Service.Instance`: each carries the provider's typed metadata and, yielded, gives its client. The filter is an ECHO `Filter` over the metadata, so it is data a broker can forward. `ServiceBroker.get(contract)` picks the first provider when there are several. Code that holds no contract uses `ServiceBroker.list`, and `ServiceBroker.query(key, filter?)`, whose instances call each method by name with plain JSON. `ServiceInfo` gains `contract` and `metadata`. plugin-finance uses it: `GetPriceHistory` now asks the `PriceSource` services whose metadata names the instrument's asset class, and plugin-yahoo provides one instead of handling the operation.
  
  Catalogs too large to list are `ServiceRegistry`s, which plugins contribute through `Capabilities.ServiceRegistry` (`AppCapability.serviceRegistry`). Every broker now has `search({ text, key, filter, limit })`, answering `{ services, errors }`: the app's broker asks its own services and every contributed registry in parallel, reports a registry that fails instead of failing the search, and resolves a registry's listing under the caller's space, so `ServiceBroker.query(key)` finds and calls a listing a search returned. `ServiceBroker.fromRegistries` builds such a broker. The new plugin-apis-guru, plugin-modelcontextprotocol and plugin-apify cover the APIs.guru directory, the official MCP registry and the Apify Store, which bills runs to the Apify token stored in the space. Code mode's worker sandbox reaches `list`, `search`, `query` and the found services through the process's broker.
  
  plugin-studio adds a second discoverable contract, `VideoGenerator`, whose metadata states a price per second, and two operations on it: `listVideoGenerators` lists the generators the broker reaches, cheapest first, and `generateClip` makes one clip with a generator whose listed price fits a budget, reporting what is left. The new plugin-cloudflare-ai provides the contract once per text-to-video model in Cloudflare's AI catalog, billed to the account connected through plugin-cloudflare.
  
  Spend on services is recorded and capped as an aspect, without changing any type. Every call a process makes through its broker to a priced service writes a `Trace.ServiceCall` to the space's trace, billed to the tool call that made it and to the operations that call started; a provider can state what a call cost with `Budget.reportCost`, as plugin-apify does from the run's usage. `Budget` reads spend from those records and a cap from the `org.dxos.annotation.budget` annotation on any object, such as a chat or a task. The new plugin-budget shows both through three new surface roles that hosts render where they have room: `AppSurface.PromptAspect` (a budget strip by the prompt), `AppSurface.ItemAspect` (spend on a task row) and `AppSurface.ToolCallAspect` (the cost of a tool row, and the total in a run's header). plugin-registry adds a Services page to space settings that shows the space's registries and searches them.
- 38f956b: Markdown and rich text documents now flag misspellings, suggest links to people and organizations in the space, and can check grammar with a small model. A right-click (or Mod+.) menu offers the fixes, Ignore and Stop ignoring, Cut, Copy and Paste, and actions that other plugins contribute through `ContextMenuExtension`; an action receives the document's URI as `document`.
  
  plugin-brain adds a Facts companion beside every object that takes comments, showing the facts of its space. plugin-deck exports its companion pane as `@dxos/plugin-deck/Companion`.
  
  Comments can carry a suggested change that is applied in place. `CommentOperation.Suggest` posts a comment from the comment agent (its `AgentIdentity`) holding a `change` block and an explanation; the suggestion is shown above the explanation, with Apply and Dismiss. `CollaborationOperation.AcceptChange` takes an optional `branch`: without one it replaces the anchored text with `change.after`, only while the text still reads `change.before`, and can be undone.
  
  The rich text toolbar's block style menu shows its translated names, and choosing a style keeps the caret where it was and returns the focus to the document.
- 3f25f94: plugin-meeting contributes the meeting participant as a durable operation, so EDGE can host it from the plugin's bundle. On EDGE it reaches calls-service through `CallsWire`, a new plugin-calls export that adapts a host service answering in plain data to `CallsService`, and the agent WebSocket opens in the plugin's own isolate. A process a bundle hosts now also gets EDGE's `Agent.Service` when EDGE offers it over the service broker. The Mandelbrot and agent-demo sample processes move from the compute stories to a private dev plugin, `@dxos/plugin-compute-samples`, with their keys unchanged. `HeadlessPluginSummary` lists the process keys a plugin contributes, and the EDGE bundle check accepts a plugin whose only contributions are processes.
- b382ee0: Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
  
  A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, runs any other plugin's through `COMPUTE`, and reaches the services only EDGE holds through `SERVICE_BROKER`, bound to its space; both are bindings in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.
  
  A plugin host now routes every call through its env bindings: other plugins' operations through `COMPUTE`, host services and other plugins' contracts through `SERVICE_BROKER`, and credentials through `CREDENTIALS_SERVICE`, whose request names its space. A nested call carries the caller's `InvocationContext` (`PluginProtocol.InvocationContext`); the access token service, working set and agent pass only to a call in the same space.
  
  `PluginProtocol.AgentService` replaces the flattened `AgentSession`: one method per verb. A plugin drives processes, including `spawn`, `enqueueMessage` and `setAlarm` on the session, through ProcessManager, whose targets are `{ spaceId, pid }`. `SessionControlRpcs` moves from `@dxos/agent-runtime` to `Agent` in `@dxos/compute`. `DiscordSource.DiscordHttp` is gone: a host serves Discord HTTP through `DiscordService.fetch`.
  
  Env bindings are renamed: `FUNCTIONS_AI_SERVICE` is `AI_SERVICE` for bundles and functions, a function's `ACCESS_TOKEN_SERVICE` is `CREDENTIALS_SERVICE`, and a bundle reads `REGISTRY` only, no longer `TYPE_REGISTRY`. EDGE still binds the old names for bundles built before this release, but a bundle built from this release needs an EDGE that serves the new ones, so deploy EDGE first.
  
  `Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.

### Patch Changes

- 8352d6b: A space invitation link opened while signed out is held behind the welcome gate and redeemed once the user signs in or signs up, including when sign-in finishes in another tab. `LayoutOperation.UpdateDialog` with a `subject` and `state: false` now closes the dialog only while that subject is shown, in every layout.
- 32f7615: A space's members settings can invite someone by email address. If the address has no Composer account, the link also carries an account invitation, so the person confirms their address and lands in the space. Invitation codes and addresses in such a link are removed from telemetry.
- Updated dependencies [7f6439e]
- Updated dependencies [e5add47]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [95565bc]
- Updated dependencies [70fd4dc]
- Updated dependencies [38ced3f]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [d6ea4ea]
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [a5df320]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [89a0c8f]
- Updated dependencies [ab30077]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [0665bc9]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [695e9c0]
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [c0626bd]
- Updated dependencies [2464771]
- Updated dependencies [664db09]
- Updated dependencies [0471a3a]
- Updated dependencies [06e681f]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [2c50285]
- Updated dependencies [5dab0a2]
- Updated dependencies [d57c4d2]
- Updated dependencies [fedb60b]
- Updated dependencies [94efc6d]
- Updated dependencies [52152cd]
- Updated dependencies [37c0c6c]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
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
- Updated dependencies [6dc833e]
- Updated dependencies [d3c40db]
- Updated dependencies [2718cd4]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [41b45cf]
- Updated dependencies [b11bcdc]
- Updated dependencies [c9e6cdc]
- Updated dependencies [49790f7]
- Updated dependencies [5a43453]
- Updated dependencies [2a3c74c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [545ec28]
- Updated dependencies [acb123f]
- Updated dependencies [65b8f0d]
  - @dxos/compute@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/app-framework@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/client@0.18.0
  - @dxos/react-ui-menu@0.18.0
  - @dxos/types@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/link@0.18.0
  - @dxos/app-graph@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/client-protocol@0.18.0
  - @dxos/migrations@0.18.0
  - @dxos/react-client@0.18.0
  - @dxos/credentials@0.18.0
  - @dxos/edge-client@0.18.0
  - @dxos/config@0.18.0
  - @dxos/react-ui-attention@0.18.0
  - @dxos/react-ui-syntax-highlighter@0.18.0
  - @dxos/halo-react@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/graph@0.18.0
  - @dxos/context@0.18.0
  - @dxos/display-name@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/i18n@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/progress@0.18.0
  - @dxos/react-focus@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- 9cb96c7: Composer's context menu replaces the browser's everywhere: right-click opens the node's actions, then the clipboard and link actions the browser would have offered, a container's undo and redo (registered with `AppNode.registerEditCommands`), and Home, Back and Forward. An inline object preview in a markdown document shows its label and open button together, inset at the bottom, only while hovered.
- 812ae94: `AppCapability.surface({ roles })` now takes role tokens (`[AppSurface.Article]`) instead of NSID strings, and `@dxos/app-toolkit/AppSurface` can be imported without loading React, so a `dx.config.ts` can name roles as `AppSurface.*`. Breaking: plugin role modules are renamed to `<Plugin>Surface`: `@dxos/plugin-deck/DeckRole` is now `DeckSurface`, `@dxos/plugin-map/MapRole` is now `MapSurface`, `@dxos/plugin-assistant/ChatSurface` is now `AssistantSurface`, and the projects settings role moves from `ProjectView.Settings` to `@dxos/plugin-projects/ProjectSurface`.
- cb058b9: `AttentionGlyph` draws activity in four slots (fill, mark, edge, corner) from a `treatments` prop; each treatment names its slot, hue, mark, priority and whether it animates, and at most one slot animates. The navtree glyph shows the progress monitors keyed `<uri>#<suffix>` to an object (new `useObjectProgressMonitors` hook): a pulsing star while one runs, a red edge when one fails. Agent turns report themselves as trace status updates (`withTurnStatus` in `@dxos/agent-runtime`), on the chat and on a companion chat's subject (`Chat.getCompanionSubject`), so a turn shows wherever it runs; `@dxos/compute` exports the terminal status messages (`Trace.StatusComplete`, `StatusFailed`, `StatusError`, `StatusCancelled`), and `StatusError` (`Failed`) ends a run that is not a sync without calling it one. Breaking: the glyph's `presence` and `syncing` props are removed; pass `treatments`. `@dxos/ui-types` exports `Hue`, which `IconHue` aliases; `Icon` accepts the `primary` hue.
- cfc5c42: The comment agent's reply shows in the comment thread again. `AppCapabilities.CommentAgentRunner.run` now returns the text of the turn's final reply (or `undefined` when there is none), and the review plugin posts it in the agent's name; a runner that appended its own reply to the thread's feed should return the text instead.
- d45bf58: Drawings show collaborators' live mouse cursors, each labelled with the member's name in their presence hue. This covers tldraw sketches and svg architecture diagrams. `Hooks.useAwareness` binds a `@dxos/protocols/Awareness` channel to an object and the local identity; `Hooks.usePointerAwareness` and `Hooks.usePointerCursors` share a `Hooks.Point` in the surface's own coordinates, with a 50 ms throttle, a 5 s heartbeat and a 60 s idle withdraw. `react-ui-attention` adds `RemoteCursor` and `RemoteCursorLayer`, an overlay that places cursors on any surface through a coordinate projection.
- 2176f79: A follower now lands where the leader is scrolled in any article inside a `ScrollArea`, with no follow code in its plugin, and an article comes back where you left it when its plank remounts. Plugins can opt a viewport out with `follow={false}` on `ScrollArea.Viewport`, follow only some fields of a `ViewState` aspect with `follow: { policy: 'write', fields }`, and mark a section with `HomeSection.Root`'s `anchor` so a follower at another width keeps it at the top.
- 92ef425: A link can name an action that runs on the object it opens, so a public link to a presentation opens already presenting. The URL carries the action as `?action=<name>`, its DXN without the `dxn:` prefix. Plugins contribute actions with `AppCapabilities.LinkAction`, each scoped to internal or public links and to the objects it applies to; `@dxos/app-toolkit/LinkAction` adds the action to a link (`withAction`), finds it (`find`) and strips it (`withoutAction`). The deck runs the action once the object is open, and the boot loader stays up until it has run, for 10 seconds at most.
- c9c3867: Add `ExportOperation.Print` and `ExportOperation.Save` with a per-type `AppCapabilities.Exporter` capability. Objects whose type contributes an exporter get "Print…" and "Save as file…" on their article menu. Markdown saves `.md`, sheets save `.csv`, tables save `.dx.json`, and 2D canvas drawings save `.svg`. Print opens the browser print dialog, which can save a PDF. `@dxos/util` gains `printHtml`, `htmlTable` and `escapeHtml`.
- 80c25fe: The transcription microphone shows in every chat prompt again, just before Send: the Space Home prompt, the assistant companion before its first message, an agent's chat, and stored chats. Each prompt reads the buttons other plugins add to it from a hidden prompt node under the node that hosts it, which `AppNode.makePrompt`, `AppNode.getPromptId` and `AppNode.PROMPT_TYPE` describe; contributors file app-graph actions on it with the `prompt` disposition. Every surface that hosts a chat article now passes its graph node as `nodeId`, which is where the prompt finds its host. `ObjectAction` is deprecated in favour of app-graph actions on the subject's node.
- 5970ed3: Add an "Update on startup" setting to the PWA and native plugins. While the app starts, it holds the boot loader, checks for a newer build, shows its download progress, and then reloads or relaunches onto it. Offline, or when the check fails or finds no update within 3 s, the app starts on the version it has. With the setting off, updates still download in the background and the app asks to refresh or restart. The `defaultAutoUpdate` option sets the setting's default. `AppUpdate.makeBootGate` is the shared driver. In the PWA plugin, `serviceWorker: false` checks a build that has no service worker by comparing its entry script with the server's.
- fba77f7: `@dxos/app-toolkit/ResetDialog` is the fatal error dialog an app shows in place of itself: the error, its stack, a copy of both and Reload, with optional handlers that each add a button (reset, safe mode, recovery, log download, a crash report). `SceneEditor.Root` takes an `overlay` that its viewport draws in every role, so a section or card shows what an article does, such as collaborators' cursors.
- 02254b0: Comments on sheet cells stay on their cells when rows and columns are inserted, deleted or moved: the anchor names the cells by row and column id, and selecting a commented cell or a thread now finds the other. Anchors stored in A1 or `col,row` form are still read, by position. `CommentConfig.anchorFromSelection` lets a plugin build the comment anchor from its selection.
- b8e76f9: Peers' avatars now act on what they view. Clicking an avatar opens the object's viewers with that row highlighted, each with Go to (open the object where the peer has it open in the tree, such as under a collection) or Jump (reveal the peer's selection or viewport, once the object is open). A peer with the object open in several tabs or on several devices is one row whose Jump goes to the session that moved last; a toggle in the list's toolbar lists their sessions under it, each named by its device ("Chrome on macOS"), with a dot for whether it moved in the last minute. A "See everyone in this space" button opens a Members companion listing every online peer by the object they view. Revealing an anchor moved from `CommentConfig.scrollToAnchor` to a per-type `AppCapabilities.Locator`, and `LayoutOperation.ScrollIntoView` drops `cursor`. New devices no longer get a placeholder label, and `getDeviceLabel` (from `@dxos/client/halo`) treats the old placeholders as no label, so devices are named from their platform and OS. A graph node that leaves and comes back, such as a peer who visits Settings, is expanded again, so its row keeps Go to and Jump. Jump goes to a peer's caret only once they have placed one, otherwise to the top of their viewport, and the avatars open the viewers list from the keyboard too.
- 3d22d48: You can follow a peer around a space. Follow sits next to Jump and Go to on a peer's row and follows whichever of their sessions moved last; with the sessions toggle on, each session row has a Follow that stays on that session. While you follow, your deck shows theirs: the same planks in their order, scrolled to the plank at the front of theirs, with each plank keeping their top line at the top and the companions they have open. With no planks reported, it opens the object they attend, at the path they opened it from. None of it moves your caret or focus, and they send their location every 100 ms instead of every second. A plank your deck has no URL binding for (a type from a plugin you lack) is left out, and your deck scrolls to the nearest plank of theirs it holds instead. Scrolling, clicking or typing in a plank, attending an object outside what you show of them, going back or forward in history, or pressing Escape stops it, and so does the leader being gone from the space for five seconds. A follow pauses while you cannot open what they attend and picks up again once you can. The Members tab shows a dot while you follow, and the leader's row sits first in its list with Stop. A `Locator` reveal takes `follow` to scroll without moving the caret and answers whether it revealed the anchor, so a follower whose editor mounts late still lands on the leader's line, a deck companion's `badge` atom can hold `true` to draw a dot, and `LayoutOperation.Set` takes `focus: false` to focus no plank and a `workspace` to set the planks in, as `Open` does. View state can now be followed: a `ViewState` aspect declared with `follow: 'write'` has its values for the space and each open object sent with presence, and a follower writes the leader's into its own view state; one declared `follow: 'reveal'` is sent for the follow to apply. The deck reports its front plank as the space's `ViewLocation` and its open companions as `AppCapabilities.Companions`, and the follow applies them with `LayoutOperation.ScrollIntoView` and `UpdateCompanion`. A project's view state is followed, so a follower sees the leader's tab, spec and chart; so is a presentation's slide, and a drawing's camera in tldraw, excalidraw and the 2D canvas, which a drawing variant takes as `camera` and reports with `onCameraChange`. The 2D canvas editor applies a host camera that changes while it is open. A project's view state is now keyed by its EID, so the tab each project last showed resets once. `GraphPath.getEidFromPath` names the object a graph path points at. A schema form's boolean field carries its JSON path as `data-testid`, as text fields do. Leading shows too, in amber on every screen: the Members tab's dot appears on both sides, a follower's leader row rises to the top of Members and carries Stop, and a leader sees its followers under "Following you". Every plank heading, companions included, washes in amber over a one-pixel underline while you follow or are followed, through a new `AppCapabilities.LayoutAccent` the deck applies, and those people's avatars ring in amber. A deck companion takes a `badgeHue` for its rail dot.
- 6cd526c: A space can be published as a read-only copy at a public link, republished or unpublished, and forked from the link into Composer. `SpaceOperation` gains `PublishSpace`, `UnpublishSpace` and `ForkPublication`, and a space gains a `description`. A published space carries `AppAnnotation.PublicationAnnotation` on its properties; `@dxos/plugin-space/PublicationLink` builds the viewer, fork and archive links, and `@dxos/plugin-space/PublicationManifest` is the manifest the viewer host reads. A host contributes `AppCapabilities.ReadOnly` to make the app read-only: plugins read it with `ReadOnly.atom`, `ReadOnly.unless` and `ReadOnly.isActive` from `@dxos/app-toolkit/ReadOnly`, or `Hooks.useReadOnly` and `Hooks.unlessReadOnly` in components, and drop the controls, actions and background work that write. `useObjectMenuItems`, `ObjectForm` and `TableToolbar` take a `readonly` option.
- 3b37cd1: Space templates now run in the new space's process: `SpaceOperation.ApplyTemplate` applies them, so a template's `build` can schedule operations. Breaking: `SpaceTemplate.apply` returns an `Effect` (requiring `Operation.Service`) instead of a `Promise`, and `SampleSpace.Definition`, `applyTo` and `buildArchive` take an `R` type parameter for what `build` needs. The magazine plugin adds an AI Briefing template with five live AI news feeds and a magazine that curates itself after creation, and feed and magazine cards share one layout.
- 9f2cacf: A spec's text is the only store for its blocks. plugin-projects draws each block of a kind its dialects define as a form over that kind's schema, offers a slash command per kind, and reads and writes blocks with `ProjectOperation.GetSpecBlocks`, `SetSpecBlock` and `DeleteSpecBlock`. The Specs tab's spec picker nests a spec beneath the specs whose `Ref<spec>` fields cite it. In plugin-code a feature is a `feat` block: the board and the feature companion read the blocks through `ProjectHooks.useSpecBlocks`, and tasks and showcases name a feature by its block key through `SpecItem.Implements` and `Showcase.Demonstrates` with `item`. A migration folds existing feature objects into their specs' text.

  The Specs tab has one toolbar, and every Markdown editor's toolbar groups its tools into Format and Insert, which show their buttons while there is room and fold into menus before anything moves into ⋮. A guided tour step opens the folded group that holds its control. Shared form and picker parts gained what the block forms use: inline labels, header grids, typed array rows, lookups of several values, option details and hues.

  Breaking:

  - plugin-code's feature operations (`CreateFeature`, `UpdateFeature`, `DeleteFeature`, `AddFeatureDependency`, `RemoveFeatureDependency`, `LinkFeatureTask`, `GetFeatures`, `ImportSpecFeatures`, `ExportSpecFeatures`, `ImportFeatureLinks`) are removed. Use the block operations, `CodeOperation.CreateSpec` with `breaks`, `UpdateSpec`, `LinkTask` and `CreateShowcase` with `items`.
  - The feature embeds, `/feature`, the feature article and the spec codec are removed; a spec syncs with its file as text.
  - `@feature` code links are no longer stored on features.
  - A read-only Boolean form field is no longer dimmed, and a `Select` shown as a tag is filled in its option's hue.

- 0a14251: Connector syncs report a progress meter. `Progress.withReporter` (with `makeReporter` and `createSyncKey`) starts a meter for one run and ends it with the run's outcome. Trello, Linear, GitHub, Slack and Google Contacts report one meter per synced board, team, repo, channel or group, with the exact total set from the listing before anything is processed. The magazine feed sync's total is now the posts it adds rather than every post it fetched. Google Calendar reports a count of events synced, since its API returns no total.

### Patch Changes

- b6d1c9c: Documents, sheets and presentations an agent creates on EDGE, and drawings it copies with `convert`, are filed into the space's collection again: these operations hand the new object to `SpaceOperation.AddObject`, which plugin-space runs with its filing rule, instead of looking for that rule in a bundle that does not have it. `DefaultParent.resolve` warns when a collection item has no filing rule at all.
- f142d06: The chat prompt is redesigned. One picker chooses the agent, where it runs (this device or EDGE) and the model. Skills load as `/` commands, and `@` mentions an object, which joins the chat's context when the message is sent. A "+" menu adds files, objects, commands and MCP servers; "Add an object…" opens the search dialog as a picker (`SearchOperation.SelectObject`). The chat's tasks and its context are two drawers above the prompt, and other plugins can add sections to the context drawer (`ChatSurface.ChatDetails`).

  The `@` menus in the chat and in the markdown editor now run a full-text search once typing pauses, through `ObjectCombobox.useSearch` in `@dxos/app-toolkit`; the markdown `@` menu now matches body text as well as names. `searchQuery`, `searchFilter`, `byRelevance` and `useListedTypeUris` moved to `ObjectCombobox` from plugin-search, which no longer exports `buildSearchQuery`, `buildSearchFilter` or `useSearchableTypeUris`.

  Replies no longer stop rendering when the thread's view is switched while they stream.

- 6a37f4b: PostHog events no longer carry a space invitation code in `$current_url`, `$referrer` or their `$initial_*` forms. `@dxos/observability/OtelProxy` forwards OTLP from a Cloudflare Worker to PostHog with the project token. The `ResetDialog` stack trace scrolls inside the dialog instead of running past its edge.
- f175a2d: An EDGE run's progress meter now takes over from the pending meter a sync button starts, instead of timing out with "sync reported no progress". The remote trace subscription ignores messages that are not trace broadcasts and skips a payload that does not decode, where either used to end it for the session. Progress broadcasts may arrive in any order: a run's count no longer moves back, and an update from the same run that lands within 10 s after its terminal no longer reopens its meter.
- 1a0fff1: Keep guided tours working on a narrow plank: a step pointing at a toolbar control now opens the overflow menu when the toolbar has folded that control away, and a step whose target never appears is stepped over rather than ending the tour.
- Updated dependencies [d65fd2a]
- Updated dependencies [c9a38c1]
- Updated dependencies [6f6547f]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [caa28b3]
- Updated dependencies [cb058b9]
- Updated dependencies [a458aef]
- Updated dependencies [710da43]
- Updated dependencies [d338edb]
- Updated dependencies [cab57d0]
- Updated dependencies [df16fba]
- Updated dependencies [e8029c3]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [782ee41]
- Updated dependencies [d7dc2fc]
- Updated dependencies [7a8b279]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [04d5fb1]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [498840b]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [f82b258]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [0737c44]
- Updated dependencies [a245692]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [3aef671]
- Updated dependencies [59b9d5a]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [2176f79]
- Updated dependencies [2bba392]
- Updated dependencies [9d66bcd]
- Updated dependencies [592fdad]
- Updated dependencies [49df146]
- Updated dependencies [a18cb35]
- Updated dependencies [b15e5c3]
- Updated dependencies [ece15ab]
- Updated dependencies [9471682]
- Updated dependencies [6ba7a88]
- Updated dependencies [074e3e6]
- Updated dependencies [0d3e4cf]
- Updated dependencies [1a1012b]
- Updated dependencies [17a9e75]
- Updated dependencies [2f4eb26]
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
- Updated dependencies [20a14b9]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [7da5d17]
- Updated dependencies [8d7d5e1]
- Updated dependencies [d159a7d]
- Updated dependencies [f299590]
- Updated dependencies [ca2a4a8]
- Updated dependencies [bf1dc0c]
- Updated dependencies [3d06043]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [b159f41]
- Updated dependencies [97de470]
- Updated dependencies [9f2cacf]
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
- Updated dependencies [df65316]
  - @dxos/edge-client@0.17.0
  - @dxos/types@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/ai@0.17.0
  - @dxos/app-graph@0.17.0
  - @dxos/react-ui-attention@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/app-framework@0.17.0
  - @dxos/client@0.17.0
  - @dxos/context@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/client-protocol@0.17.0
  - @dxos/halo-react@0.17.0
  - @dxos/link@0.17.0
  - @dxos/react-ui-syntax-highlighter@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/util@0.17.0
  - @dxos/react-client@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/migrations@0.17.0
  - @dxos/schema@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/credentials@0.17.0
  - @dxos/config@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/display-name@0.17.0
  - @dxos/graph@0.17.0
  - @dxos/log@0.17.0
  - @dxos/react-focus@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/i18n@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/progress@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/client@0.16.0
  - @dxos/migrations@0.16.0
  - @dxos/react-client@0.16.0
  - @dxos/app-framework@0.16.0
  - @dxos/app-graph@0.16.0
  - @dxos/react-ui-attention@0.16.0
  - @dxos/react-ui-list@0.16.0
  - @dxos/react-ui-menu@0.16.0
  - @dxos/react-ui-syntax-highlighter@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/link@0.16.0
  - @dxos/client-protocol@0.16.0
  - @dxos/schema@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ai@0.16.0
  - @dxos/config@0.16.0
  - @dxos/context@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/graph@0.16.0
  - @dxos/i18n@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/progress@0.16.0
  - @dxos/credentials@0.16.0
  - @dxos/edge-client@0.16.0
  - @dxos/protocols@0.16.0
  - @dxos/react-focus@0.16.0
  - @dxos/ui-theme@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Minor Changes

- d250ed2: `AppSpace.AGENT_SPACE_TAG` marks the space an agent's own identity owns, and `AppSpace.agentsNotAdministeredBy` lists the agents in those spaces that an identity may not add elsewhere. A space's "Add from contacts" picker leaves those agents out, so it offers only the agents you administer, as ordinary contacts.
- 098a536: `SampleSpace.phase` is replaced by `SampleSpace.partial`: the content one `CONTENT.md` spec describes, which may compose smaller partials and carries their schemas. `SampleSpace.make` takes `partials` instead of `phases`. The debug plugin adds a Fieldstone Labs space template, a software team run mostly by agents, built from four partials plus the DXOS architecture diagrams; `@dxos/plugin-canvas` now publishes and exports its architecture partial from `@dxos/plugin-canvas/Architecture`. A contact card shows the employer's name instead of only an icon, related events no longer swap recent and upcoming, a conversation's message header keeps its date and actions to the right with the subject at full width, an event's star sits beside its title, cards have a visible edge in light mode, a calendar card lists at most three attendees, a sheet embedded in a document renders instead of failing, and object links past a document's first screen render as links instead of raw markdown.

### Patch Changes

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
- Updated dependencies [d84f9b8]
- Updated dependencies [b82150a]
- Updated dependencies [0420f87]
- Updated dependencies [cd70a43]
- Updated dependencies [0d81167]
- Updated dependencies [45ab961]
- Updated dependencies [71fc002]
- Updated dependencies [1b33a84]
- Updated dependencies [16bde33]
- Updated dependencies [ef9aea9]
- Updated dependencies [55bdf55]
- Updated dependencies [37edd53]
- Updated dependencies [25af912]
- Updated dependencies [7b47951]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
- Updated dependencies [2b6a93a]
  - @dxos/react-ui@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/edge-client@0.15.0
  - @dxos/app-framework@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/ai@0.15.0
  - @dxos/link@0.15.0
  - @dxos/client@0.15.0
  - @dxos/client-protocol@0.15.0
  - @dxos/app-graph@0.15.0
  - @dxos/react-client@0.15.0
  - @dxos/react-ui-attention@0.15.0
  - @dxos/react-ui-list@0.15.0
  - @dxos/react-ui-menu@0.15.0
  - @dxos/react-ui-syntax-highlighter@0.15.0
  - @dxos/migrations@0.15.0
  - @dxos/schema@0.15.0
  - @dxos/types@0.15.0
  - @dxos/credentials@0.15.0
  - @dxos/config@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/graph@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/i18n@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/progress@0.15.0
  - @dxos/react-focus@0.15.0
  - @dxos/ui-theme@0.15.0
  - @dxos/ui-types@0.15.0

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
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [5324de6]
- Updated dependencies [b07f49f]
  - @dxos/app-framework@0.14.0
  - @dxos/react-ui@0.14.0
  - @dxos/react-ui-list@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/client@0.14.0
  - @dxos/app-graph@0.14.0
  - @dxos/react-client@0.14.0
  - @dxos/react-ui-attention@0.14.0
  - @dxos/react-ui-menu@0.14.0
  - @dxos/react-ui-syntax-highlighter@0.14.0
  - @dxos/ai@0.14.0
  - @dxos/link@0.14.0
  - @dxos/client-protocol@0.14.0
  - @dxos/migrations@0.14.0
  - @dxos/schema@0.14.0
  - @dxos/types@0.14.0
  - @dxos/graph@0.14.0
  - @dxos/edge-client@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/config@0.14.0
  - @dxos/credentials@0.14.0
  - @dxos/context@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/i18n@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/progress@0.14.0
  - @dxos/react-focus@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Minor Changes

- 69a4a85: Add `activateHeadlessPlugins` to `@dxos/app-toolkit/testing`, which activates plugins without a UI (as the EDGE operation-service does) and reports activation failures plus the operation keys and schema typenames they contribute. Headless hosts such as workerd no longer activate modules that need an app-only capability: the assistant's question resumer, and the sheet's compute-graph registry and markdown extension, are now node-only.
- e99ee70: `NativePasskey.getPasskeySupport()` now reports `'native'` in the Composer iOS app, which creates and redeems passkeys through its own AuthenticationServices bridge, and `'none'` when that bridge is missing, never WebAuthn. `createNativePasskey` and `loginNativePasskey` invoke whichever bridge the shell names. New: `NativePasskey.isNativePasskeyError()` recognises the iOS bridge's structured rejection, so `PasskeyError` treats only a dismissed sheet as a dismissal and reports every other `ASAuthorizationError` as a failure.

  `@dxos/util`'s storage cleanup helpers (`clearServiceWorkers`, `clearCaches`, `clearOPFS`, `clearIndexedDB`) resolve where their API is absent, as in a WKWebView on a custom scheme, instead of throwing.

- ff92c50: Composer links now carry a `?title=` parameter naming the object they open — in the address bar (kept in step with the attended plank) and in "Copy link" — so messenger previews can name the object. `UrlPath.withTitle` in `@dxos/app-toolkit` builds it.
- 3e73e53: Chats can run on a coding agent other than Composer's own. `SessionConfig` gains `harness` (which agent runs the chat) and `host` (the device that runs it). Plugins register agents through `AssistantCapabilities.Agent`, and the agent service picks the turn engine per chat from it. `MakeTurnProducerOptions` now includes the `chat`.

  `plugin-code` adds the desktop app's agent helper and an ACP turn engine. It streams the agent's transcript into the chat, keeps the agent's session warm between turns and resumes it after a restart. `plugin-claude` uses it to offer Claude Code on the user's machine.

  An agent's permission requests arrive as a `request` content block (`ContentBlock.Request`). The chat renders it as a card, and the answer goes back through `AssistantOperation.RespondToRequest`.

  `ProjectOperation.DelegateTaskToChat` takes an optional `harness`. Without one, it uses the new `defaultAgent` assistant setting while that agent is available, and Composer otherwise. A task's menu lists an "Assign to" entry per registered agent and disables those that cannot run on this device. To support this, `ObjectAction` gains `group` and `unavailable`.

  A project overview has a settings slot, `ProjectView.Settings`, where other plugins add settings. `plugin-code` uses it for the project's repository folder on this device, and a delegated chat works in its own git worktree of that folder.

  A coding agent gets Composer's operations as the `composer` MCP server, scoped to its chat's space. The page serves the same surface as `dx mcp serve`, and the agent helper relays the agent's requests to it.

  `CodeAgent.make` takes `sessionMeta`, agent-specific ACP session options built from the Composer tools on offer. Claude Code uses it to call Composer's read-only tools without asking each time. The Claude plugin now depends on the Code plugin, which runs the agent helper.

- 9ab98cd: The roots of `@dxos/app-framework`, `@dxos/app-graph`, `@dxos/app-toolkit`, `@dxos/assistant-toolkit`, `@dxos/compute`, `@dxos/effect`, `@dxos/graph`, `@dxos/observability` and every plugin now export namespaces only, and every namespace has its own subpath: import it with `import * as Hooks from '@dxos/app-framework/Hooks'` and call `Hooks.useOperationInvoker()`. A compound component exports its parts (`<ObjectCard.Root>`, `<ObjectCard.Header>`), a single component keeps its own name (`<TracePanel.TracePanel>`), and errors live in the namespace that owns them (`Operation.NoHandlerError`, `Capability.NotFoundError`, `ConnectorSync.DatabaseMissingError`) or in a `<Domain>Error` module (`FunctionsAiError`, `ConnectorError`).

  Breaking: names that were exported flat from a root moved into namespaces, e.g. `ProcessManagerPlugin.make()`, `PluginManager.Context`, `PluginManifest.DEV_SERVER_PORT`, `Progress.makeTraceSink`, `SpaceSurface.RENAME_POPOVER`, `Calendar.getRangeSelectionId`, `AgentSkill.Handlers`, `SlashCommand.resolveSlashCommand`, `SelectionModel.SelectionModel`, `HaloServices.layer`, `PluginStorage.loadPlugins`, `CorePlugins.make()`, `KvsStore.make` (formerly `createKvsStore`), `CardSlot.IconSlot` and `CardSlot.MenuSlot` (formerly `CardIconSlot` and `CardMenuSlot`), `Hooks.useUpdateRow` in `@dxos/app-toolkit` and `OtelTracer.make`/`OtelTracer.layer` in `@dxos/effect`; a plugin's `meta` is `<Name>Plugin.meta`. Flat names nothing imported outside their package are no longer exported. `@dxos/compute/Errors` is removed, `@dxos/app-solid` no longer re-exports `@dxos/app-framework`, and `@dxos/util/Position` is a subpath.

  `HomeSection` and `NamePopover` move from `@dxos/app-framework` to `@dxos/app-toolkit` (`@dxos/app-toolkit/HomeSection`, `@dxos/app-toolkit/NamePopover`), so app-framework no longer depends on `@dxos/react-ui`. A `check-module-structure` guard fails if any app-framework export reaches react-ui again.

- 8fc641a: `NativePasskey.getPasskeySupport()` replaces `supportsNativePasskeys()` and returns `'native'`, `'web'` or `'none'`. The macOS desktop app reports `'none'` unless its shell confirms that its signed identity can complete a passkey request, so builds that can't finish one no longer offer passkeys or hang on an empty system sheet. Breaking: `supportsNativePasskeys()` is removed.

### Patch Changes

- 38e2ddb: `ObjectCard.Header` accepts an object snapshot as its `subject`, so a card subscribed through `useObject` shows its type's icon and hue instead of the dashed-circle fallback.
- 6ea9d4d: Opening a space's settings closes the companion, as opening the app settings already does. Both use a new `LayoutOperation.closeCompanion()`, which treats a layout without companions as nothing to close.
- Updated dependencies [ecd099a]
- Updated dependencies [bbe9f18]
- Updated dependencies [d2a6aad]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [c6922ce]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [1b2e9f3]
- Updated dependencies [5a27d5c]
- Updated dependencies [32f32a0]
- Updated dependencies [dc16fdd]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [68dc875]
- Updated dependencies [2e96a73]
- Updated dependencies [fe08304]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [c7cc480]
- Updated dependencies [7d222fc]
- Updated dependencies [8980a93]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [3e73e53]
- Updated dependencies [9ab98cd]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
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
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [fcbb5c4]
- Updated dependencies [a449958]
- Updated dependencies [49731e1]
  - @dxos/react-ui-menu@0.13.0
  - @dxos/compute@0.13.0
  - @dxos/react-ui@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/ai@0.13.0
  - @dxos/util@0.13.0
  - @dxos/types@0.13.0
  - @dxos/edge-client@0.13.0
  - @dxos/client@0.13.0
  - @dxos/app-framework@0.13.0
  - @dxos/react-ui-attention@0.13.0
  - @dxos/app-graph@0.13.0
  - @dxos/react-client@0.13.0
  - @dxos/react-ui-list@0.13.0
  - @dxos/react-ui-syntax-highlighter@0.13.0
  - @dxos/link@0.13.0
  - @dxos/client-protocol@0.13.0
  - @dxos/migrations@0.13.0
  - @dxos/schema@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/graph@0.13.0
  - @dxos/log@0.13.0
  - @dxos/credentials@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/config@0.13.0
  - @dxos/react-focus@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/i18n@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/progress@0.13.0
  - @dxos/ui-theme@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Minor Changes

- 0280a6a: Omitting `activatesOn` on a plugin module now puts it in the **idle** wave rather than the startup wave. A module that must run at boot has to declare `activatesOn: ActivationEvents.Startup` explicitly.

  This is a behaviour change for out-of-repo plugin authors: an un-annotated module that previously ran during startup now runs at host idle. Un-annotated modules remain pullable as providers, so one that a startup module `requires` is still activated ahead of its own wave — the change is only visible for modules nothing on the boot path depends on.

  The `@dxos/app-toolkit` maker families that back the app shell — `settings`, `operationHandler`, `reactContext`, `reactRoot`, `navigationResolver` and `navigationHandler` — now state `Startup` explicitly, so modules built with them are unaffected. `appGraphBuilder` (idle) and `skillDefinition` (assistant start) were already explicit.

- 4ececc6: Projects and chat sessions can be archived. An archived object leaves the navigation tree but stays
  listed in the space's Database section, where its card shows an "Archived" badge and an Unarchive
  action. Types opt in with `ArchivableAnnotation`; the archive state is `ArchivedAnnotation` in the
  object's meta. `Filter.annotation(annotation)` matches entities carrying any meta annotation, and
  `Filter.annotation(annotation, value)` those whose scalar value is equal, in memory and in SQL.
- 28b7621: Offer themed space templates in the create-space dialog, contributed by any plugin through `AppCapabilities.SpaceTemplate` and built with `@dxos/app-toolkit/SampleSpace`; the onboarding space is one of them, built on demand rather than imported from a bundled archive. Breaking: `ClientEvents.SpacesReady` is now `SpacesAvailable`, and `AppSpace.SAMPLE_SPACE_TAG`/`isSampleSpace` are gone — a space records the template it came from in `AppAnnotation.SpaceTemplateAnnotation` instead.
- 2d4107f: Add `dx account signup <code>`, which validates an access code and then signs up with either email or an Atmosphere (atproto) OAuth account, mirroring Composer's sign-up flow. This replaces `dx account login --code`, which is removed — `login` recovers an existing account again, and account creation lives in `signup`. The `--method` name for the atproto OAuth path is now `atmosphere` in both commands, matching Composer's wording; `--method atproto` is still accepted as an alias.

  The sign-up flows themselves move to `@dxos/app-toolkit/Account`, shared by Composer's welcome screen, the OAuth redirect finalizer, and the CLI: the pre-signup email probe, access-code validation and redemption, and OAuth registration completion are one implementation with typed errors (`EmailAlreadyRegisteredError`, `EmailProbeUnavailableError`, `AccountRedemptionError`). Supporting moves: the `Connection` type joins `AccessToken` and `Cursor` in `@dxos/link` (no longer exported from `@dxos/plugin-connector`), `ATMOSPHERE_SOURCE` joins `OAuthProvider` in `@dxos/protocols`, and the Atmosphere connector is identified by `OAuthProvider.ATPROTO` as its `Connector.id` (`ATMOSPHERE_PROVIDER_ID` is gone; the label is unchanged). Connections created before this carry `connectorId: 'atmosphere'` and no longer resolve to a registered connector — token refresh and source lookups are unaffected, but re-auth and per-connector actions need `connectorId` set to `'atproto'`. `LoginResponse.token` is also removed: no login path ever returned a recovery token inline (the magic link always goes out by email), so the field and its unreachable consumer branches are dropped.

  Two fixes on the OAuth path: the CLI's OAuth round-trip now normalizes the configured edge URL to `http(s)` before calling `/oauth/initiate` (`fetch` rejects the `wss://` form that client configs carry, which broke `--method atmosphere` for both `signup` and `login`), and `getEdgeUrlWithProtocol` is exported from `@dxos/edge-client` so that normalization is shared rather than re-derived. `dx account signup` no longer prints `accountId` alongside `identityDid` — the hub keys accounts by identity DID, so the two were always the same value under two names.

- 9a36b1e: Fix the task row's "Copy prompt" action in Safari and the desktop app: the clipboard write now starts inside the click, and an `ObjectAction` invocation can name the output text to copy via `clipboard`.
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

- b02fe16: Rebuilt `@dxos/graph` on Effect's `Graph` module and split the generic expansion engine out of the app graph builder.

  `GraphModel` is now a long-lived Effect `MutableGraph` with granular per-node and per-edge atom views, `batch()` for single-notification mutation groups, incremental adjacency, `release(ids)` for unloading a subgraph outright (distinct from tombstoning `removeNode`), and opt-in `retainAtoms` that keeps each node's atom mounted for the life of the node. `ReadonlyGraphModel` and `ReactiveGraphModel` merge into `AbstractGraphModel`; constructors take an options bag.

  `@dxos/graph/GraphBuilder` owns the extension registry, connector subscriptions, id qualification, ordering and dirty-flush over a `Store` port, with `ModelGraphBuilder` as the default specialization; `@dxos/app-graph`'s `AppGraphBuilder` specializes the same engine with app nodes, actions and URL bindings (`BuilderExtension.url` is now the generic `meta`). Node-id path helpers move to `@dxos/graph/GraphNode`. The app-graph namespaces are renamed to `AppGraph`/`AppGraphBuilder`/`AppGraphNode` and published as subpaths under those names; the old `NodeMatcher` splits, with the generic combinators in `@dxos/graph/GraphNodeMatcher` and the ECHO-aware ones in `@dxos/app-toolkit/AppNodeMatcher`. Writes read the model directly instead of atoms (a mid-flush atom read returns pre-flush state), flushes coalesce through `GraphModel.batch` rather than `Atom.batch` (whose deferred rebuild strands invalidations raised after its rebuild pass), and expansion, updates and removal are measured faster than before the rebuild across the board.

- 548e82c: `environments` now lists every runtime condition a capability module loads under, `browser` included. `dx-plugin gen` slices every condition by one rule and writes `#capabilities` without a `default`, so a runtime a plugin names no condition for fails to resolve. UI maker families default to `['browser', 'tauri']`, headless families to all four conditions.
- 3ea0b0f: Invitation codes can have a capacity and a vanity prefix, so one code such as `SF-MEETUP-7K2Q` can sign up up to 100 people at an event.

  `InvitationCodeSchema` accepts vanity codes (letters, digits and hyphens, any case, 8–50 characters). `AdminCreateInvitationCodesRequestSchema` gains `planName`, `maxRedemptions` (1–100) and `prefix`, and refuses a batch of vanity codes or a plan on a multi-use code. `AdminListInvitationCodesResponse` rows carry optional `maxRedemptions` and `redemptionCount`.

  `Account.isValidAccessCodeFormat` accepts vanity codes, so the welcome screen and `dx` signup no longer reject them before they reach the hub. Codes are still sent without hyphens and in upper case.

- 3294b3d: A list row now opens as its plank's detail: `LayoutOperation.Open` takes `disposition: 'detail'` with a `pivotId`, and the deck shows the detail in a companion tab beside the list when the deck is flattened, as a plank that replaces the pivot's previous detail when it is not, or pushed onto the stack on mobile. A detail is a named plank under a name the deck derives from the pivot, and `Open`'s `name` still reuses the plank holding a name when adding one, unless Shift asks for a new plank. The companion tab is labelled from the detail node's `typeLabel` property or its object's type (`AppNode.getTypeLabel`), and the detail shares its host plank's attention like any companion.

  Breaking: `DeckSpec`, `AppAnnotation.DeckAnnotation`, the `deck` option on `TypeSection`, `DeckSeed` and collection seeding are removed, along with the `root` and `level` fields on `Open`. `useDetailNavigation` takes only `contextId` and `getPath`, and lists in plugin-inbox, plugin-tasks and plugin-projects no longer contribute their own detail companions. On a flattened deck the open detail lives in deck state rather than the URL, so a shared link opens the list without it.

- ab79741: Fix planks restoring to Not Found — and being erased from the URL — on a cold reload.

  `NavigationTargetLoader.load` now returns `'exists' | 'absent' | 'unknown'` instead of a boolean. The URL restore skips its retry only for a pair a store positively disconfirmed; an unreachable edge, a space list that has not arrived, or an id that does not parse now read as `unknown` and keep the retry. Previously every uncertainty collapsed to `false`, which revoked the retry — and on a cold reload the graph is always still building, so the plank fell to Not Found, was dropped from the URL on the next sync (a Not Found sentinel has no URL representation), and was gone for good on the following reload.

  Loader authors must widen their return type; `'exists'`/`'absent'` correspond to the old `true`/`false`, and anything the loader could not determine should be `'unknown'`.

  A URL pair's id `+`-joins every node-id segment after its binding's path, and which segment holds the object id is extension-specific — `<objectId>+<view>` for a mailbox's filter views, `<typeSlug>+<objectId>` for a database object. Resolution now asks about every ULID-shaped segment rather than assuming the last one, so mailbox views (`sent`, `drafts`, `all-mail`, `subscriptions`) resolve on reload instead of 404ing.

  New `GraphPath.tryGetEidCandidates` backs the existence check for paths whose object id is interior; `GraphPath.tryGetEid` is unchanged and still strictly terminal, so plank dedup keeps treating two views of one object as two planks. New `NotFound.createEdgeExistenceProbe` is the fallible form of `createEdgeExistenceChecker`, for callers that must tell an empty query from a failed one.

  A URL restore no longer collapses an unresolved plank to the not-found sentinel. It keeps the node id the pair resolved _toward_ (`PathResolution` now reports the candidate it attempted), records the plank in the new ephemeral `unresolved` state, and renders the not-found article in place — so the plank heals into the real object the moment its node lands, instead of being replaced by a different object that discards which one was asked for.

  The deck also refuses to write a URL that has lost a plank. `representNode` reads live graph provenance, which a plank loses whenever its node is out of the graph, so the outbound sync now falls back to each plank's last known representation and skips the write entirely if any plank is still unrepresentable. Previously the pair was silently dropped and `replaceState`d over the URL it was restoring from, which is what turned a transient miss into permanent loss: the next reload restored the shortened URL and the plank was gone.

- 8efc4f1: A navtree drop between containers that share a move scope moves the item, a drop onto a target that takes links links it, and the indicator is dashed when the item will end up listed with its parent elsewhere; rearranged rows land under the drop line, which now sits in the gap between rows. App-graph applies updates to nodes already in the graph on a microtask while the frame's budget lasts and defers the rest to its scheduler, so a small edit renders in the frame it was made. `ContainerModel` replaces `CollectionModel`, `Obj.parentAtom` follows an object's parent reactively, and `Tree` takes `getDropKind`. Breaking: `CollectionModel` is renamed `ContainerModel`, `Tree`'s `blockInstruction` becomes `getDropKind`, and navtree nodes use `onMoveOut`, `onMoveIn` and `onLink` in place of `onTransferEnd`, `onTransferStart` and `onCopy`.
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

- 306f50d: Mail and calendar providers now own their own operations. `GoogleMailSync`, `GmailSend`,
  `MaterializeGmailTarget`, `GetGoogleCalendars`, `GoogleCalendarSync`, `MaterializeGoogleCalendarTarget`
  (was `MaterializeCalendarTarget`), `CreateGoogleCalendarEvent`, `GetGoogleContactGroups` and
  `GoogleContactsSync` move from `@dxos/plugin-inbox/InboxOperation` to
  `@dxos/plugin-google/GoogleOperation`; `JmapSync`, `MaterializeJmapTarget` and `JmapSend` move to
  `@dxos/plugin-jmap/JmapOperation`. Their operation DXNs change accordingly.

  The Inbox, Inbox (Send) and Calendar skills no longer name a provider: their tools are resolved from
  the connectors and send providers a deployment actually installs. A JMAP-only deployment previously
  advertised Gmail tools it could not run and had no sync tool of its own.

  A draft calendar event is now one carrying no foreign key from any provider, rather than none from
  Google — events synced by any other calendar connector were reported as perpetual drafts.

  `ScanMailbox` is now `AnalyzeMailbox`, and its progress meters name their phase as well as their
  mailbox ("Syncing Inbox", "Analyzing Inbox") — two meters run over one mailbox, so the bare name left
  the user unable to tell which was moving.

  A card header's leading depiction is now contributable per type via the `AppSurface.CardIcon` role.
  Hosts wrap their existing default in `CardIconSlot`, which renders a contributed surface when one
  matches and the default otherwise — `Surface`'s own `fallback` is the error boundary, and unlike
  `CardContent` a miss here cannot render nothing. Scoped to cards deliberately: a 6-unit card block
  affords initials or a photograph where a 16px navtree row does not, so non-card surfaces keep
  resolving `IconAnnotation` through `Obj.getIcon`. `ObjectAvatar` now derives its initials' hue from the
  object's label rather than its type, since a type declaring a single hue put every instance on the same
  disc; it is no longer a card's default depiction, only what a type opts into.

  **`@dxos/react-ui` breaking:** `Message` is renamed to `Banner` — `Message.Root`/`Content`/`Title` are
  now `Banner.*`, the `message.*` theme keys are `banner.*`, and the `Callout` alias is removed. A new
  `Deferred` holds a fallback back until a pending state has lasted `delay`, then keeps it for at least
  `minDuration`, so a momentary empty state is never rendered as the answer.

- 8f372ce: Add an `AppSurface.CardMenu` role and `CardMenuSlot`, so plugins can contribute items to a card header's menu. A pull request card's menu now offers "Open walkthrough", or "Generate walkthrough" when there is none yet. The walkthrough article shows the pull request's number, state and CI status, and can approve the pull request, post a comment, comment on a single diff line (`diffBlocks({ onLineComment })`) or copy its link. `AnchorWidget` accepts a leading icon, which pull request link chips use.
- dea5df9: Sample spaces are now built from a shared mechanism, and a new space can be created from one.

  `@dxos/app-toolkit/SampleSpace` is an Effect builder whose unit is a _phase_: a named piece of
  content that declares the schemas it needs, so a space's type registration is derived from its phase
  list instead of a hand-maintained array that drifts. It supplies the services sample content kept
  re-implementing — a fixed reference clock (so a rebuild produces the same timestamps), deferred feed
  appends (feed entities only get DXNs after a flush, which is now structural rather than a comment),
  root-collection bootstrap, and tag URIs resolved once and stored space-relative so membership
  survives the space-id remap on import — plus `collection`, `children`, `seed` and `tagBatch`.

  One definition runs either way: `applyTo` writes it into a live space, and `buildArchive`
  (in `@dxos/app-toolkit/testing`) builds it headlessly into a `.dx.json` archive, which is how a
  build is asserted in a test.

  Three sample spaces run on it — Bramble Coffee Roasters (the onboarding world, unchanged in
  content: 77 objects, 3 feeds, 127 typed entities), a software-project space, and a CRM pipeline —
  and the Gmail mbox importer was ported to it as well, retiring the last copy of the
  boot/create/populate/export harness those scripts used to duplicate.

  Plugins offer content through `AppCapabilities.SpaceTemplate`, which the Create Space dialog
  lists, so a new space can be seeded from a template at creation time. Contributions are gated on
  `ActivationEvents.SpaceTemplatesRequested` and load only once something asks for the list, so the
  dialog depends on no content package.

- 678ba58: App configuration moves out of the personal space and into a dedicated **settings space**, and the personal space becomes an ordinary space.

  The settings space is tagged `org.dxos.space.settings`, locked at genesis so it can never be shared, EDGE-replicated so it follows the user across devices, and hidden from the navtree. It holds the cross-space navtree ordering, the Welcome-dismissed flag, and a new **personal space** setting that stores the id of the space to use as the default target for unscoped content (quick entry, chat, preview and entity lookup). That setting can be repointed at any space from Settings → Your spaces.

  A one-time migration runs on `SpacesReady`: it creates the settings space if absent, copies the space ordering across, designates the existing personal space, and stamps `Personal` into that space's `properties.name` (the display name used to come from a translation).

  `AppSpace.PERSONAL_SPACE_TAG` is deprecated — new profiles no longer set it, and it resolves legacy profiles only. `isPersonalSpace`, `setPersonalSpace` and `resolvePersonalSpace` are renamed to `isLegacyPersonalSpace`, `setLegacyPersonalSpace` and `resolveLegacyPersonalSpace`; `getPersonalSpace` keeps its name but now resolves the setting first. New: `SETTINGS_SPACE_TAG`, `isSettingsSpace`, `getSettingsSpace`, `readPersonalSpaceId`, `setPersonalSpaceId`.

  The space creation dialog gains a **Private space** toggle (default off, ahead of the EDGE replication toggle) which locks membership at genesis. Space sharing UI now keys off `space.membershipPolicy` rather than the personal-space tag, so the Members panel is hidden for any private space, not just the personal one. Renaming, re-iconing and deleting the personal space are no longer blocked, except that the space currently designated as personal still cannot be deleted.

  `HelpOperation.HideWelcome` no longer takes a `space` — the flag is app-wide. It is not migrated, so a dismissed welcome carousel reappears once.

- 7263241: `SpaceOperation.Create` takes an optional `origin` that overrides the invoker's `Database.Origin` for the `space.create` event, so seeded spaces can report `system` rather than `user`. The new `AppAnnotation.addRootCollection(db)` adds a space's root collection as a `system` write, and every place that creates a root collection uses it. Root collections previously reported `unknown`, which counted each new space as a person adding an object.
- 6a1ec57: Add `Task.attachments`, files a task owns, with `Task.addAttachment`/`Task.removeAttachment` recording each change in the task's history, and the `tasks.addAttachment`/`tasks.removeAttachment` operations. Where plugin-file is installed, files dropped or pasted onto a task's article are stored and attached, with a placeholder card while each uploads and "Remove attachment" in the card's menu.

  `CardMasonry` (plugin-space) is now exported from `@dxos/plugin-space/components`, and `AppSurface.CardMasonryData` gains `size: 'compact'` (cards at three quarters, so a companion fits two columns), `inline` (in the host's flow rather than its own scroller), `pending` placeholder cards, and `CardMenu`, through which a host adds items to each card's menu. The `cardMasonry` surface now activates when requested on its own. A task's attachments and artifacts render through it.

  Image file cards fill the card; agent assignees use a robot glyph; tags centre their content.

  A task delegated to a chat is marked failed when the chat's model request fails, rather than staying started: `DelegationStrategy` gains an optional `onTurnFailed` hook, called when a turn fails (not when it is interrupted), and the supervisor fails the tasks the conversation holds, recording the error in the task's history. Delegating to a chat now names the chat as the assignee's `subject`, so the supervisor no longer mistakes the task for an orphaned sub-agent's; an agent standing for a non-session object reads as "Agent" rather than an id.

  A role-gated surface module (`AppCapability.surface` with `roles`) now logs an error when it loads if one of its surfaces binds a role it did not declare — the omission that left the `cardMasonry` surface unrendered wherever it was requested on its own.

- e3d7a8c: Reading a task now works the way reading a message does: a row in a project's ledger opens the task beside the list rather than navigating over it.

  `useDetailNavigation` in `@dxos/app-toolkit/ui` is that gesture, stated once — it publishes the row as the list's selection, then shows the detail in a companion where the host contributes one and the viewport has room, as a plank at the host's deck level otherwise, and always in a plank of its own for a meta-click. The project ledger, the mailbox and the calendar share it; the project and the mailbox each gain a companion for it to fill, and `Calendar` declares the `calendar → event` chain its plank form needs. A `Task` article renders the detail, built from the list's own editor so a task reads and edits the same way wherever it is opened, and it shows the task's activity log under its description.

  Task lists also filter from a query editor in their toolbar — free text over title and description, `#tag` over the task's tags, and typed terms like `status:started` — in the standalone article and in the section a project embeds, which had no filter at all. A query that does not parse matches nothing rather than everything.

  Smaller fixes that travelled with it: a tree row keyboard focus lands on is painted with the current-item background rather than ringed; focus-following no longer selects on a meta-click, which opened a second plank; and restoring an editor's recorded scroll position is skipped for an editor that does not scroll itself, which was pulling its host form down by the editor's offset on every mount.

- 5dedae9: A task list's toolbar gains a status selector: a menu of checkboxes, one per status, choosing which statuses the list shows. Hiding a status hides the tasks filed under it too — a sub-task is part of the work its parent stands for — while the query beside it still keeps the ancestors of a match, so searching a narrowed list cannot bring a hidden branch back. Clearing the filter restores every status.

  Arrow keys move through a task list without selecting, and `Enter` opens the focused row. Selecting a task opens its detail, so following focus opened the detail of every row a reader passed on the way to the one they wanted.

  A `cardMasonry` surface renders a list of objects as cards — `plugin-space` implements it, and a host supplies what belongs in the grid rather than the surface deriving it from a subject. A task's companion uses it to show the task's artifacts beneath its editor. Cards also sit a step above the surface behind them (`--color-card-surface` moves to the raised level), so an unbordered card is legible against the plank it is on.

  A windowed tree fills its container again: the row window was positioned with `inline-start-0`/`inline-end-0`, utilities the Tailwind v4 migration dropped, so it had no insets and shrink-wrapped its rows to the width it first measured — a task list or navtree in a wide plank kept a narrow column of rows.

- bb94124: Run OAuth in the system browser on desktop, via a loopback callback server, so sign-in and integration flows work in the native app. Adds `NativeOAuth` to app-toolkit and a public `getAuthHeader()` to the EDGE HTTP clients.
- a20d4d9: Add guided tours. A plugin registers a tour against a predicate over a graph node's data, so a tour can belong to an object type or to the app itself, and other plugins contribute step fragments to any tour running on a subject their feature applies to. A help companion offers the tours that match the object beside it, and a tour marked automatic runs once, unprompted, the first time a matching object is opened in a profile with an account. Every space's Home now has a help companion that introduces the app and starts the welcome tour, and the companion pane starts open on help, closing only when the reader closes it. A "Hide help panels" setting removes the help companions.
- 11de244: `@dxos/app-toolkit/AppUpdate` defines an update status and manager that the web and native apps
  share, contributed through `AppCapabilities.UpdateManager`, and `useUpdateRow` renders it.
  plugin-pwa now contributes a manager and a settings panel with a "Check for updates" row, so the web
  app can check for, download and apply an update the way the desktop app can.

  **Breaking:** plugin-native's update manager renames `relaunch` to `apply`, and its `downloading`
  status carries `progress: { completed, total, unit }` in place of `downloaded` / `contentLength`.

### Patch Changes

- 86d1482: Let a dev server start the agent debug port on a known session, and let plugins contribute
  slash-menu commands to the markdown editor.

  `DebugPortStartOptions` gains `session`, so a caller that already knows the id skips the
  copy-the-id handshake. `MarkdownCapabilities.MenuExtension` is a new multi capability: an entry
  names an Operation (not a callback), and contributions are grouped by the contributing plugin.

  Also renames the settings-panel operation's key to `org.dxos.operation.appToolkit.openSettings`.
  It collided with `LayoutOperation.Open`, so neither could be resolved by key alone.

- dd17e57: Deck companions in the complementary sidebar can set `mount` on their node: `always`, `selected` (the default, today's behaviour), or `open`. The trace panel stays mounted, and the Database panel unmounts while the sidebar is collapsed, which stops its query over the whole space.
- dbff1e4: Register the app's schema migrations from `@dxos/app-toolkit/AppMigrations` so every host stamps a newly created default space as already migrated. `dx account signup` now drains all of an identity's spaces to EDGE concurrently before exiting, and `dx space sync` does the same when given no space id. Removed `dx halo create`, which minted a local identity with no Account behind it — use `dx account signup` or `dx account login`.
- cafa240: Fix fresh onboarding creating a duplicate settings space: the settings-space bootstrap now waits for the genesis-created space instead of racing its creation, and profiles already carrying a duplicate resolve the space holding the default-space designation as canonical.
- cc45381: Pin the WebAuthn relying party to `composer.space` for deployed builds so recovery passkeys created at labs/staging are accepted by the hub. Existing passkeys created at `labs.composer.space` are orphaned and must be re-created.
- 32468c3: Progress readouts no longer lie about a run they have lost touch with, and two controls stop escaping
  their containers.

  - A monitor that goes 90s without an update is failed as `Stopped reporting`, rather than sweeping
    indefinitely. Every terminal a producer can emit travels the same lossy path its progress does — a
    killed process runs no finalizer, an Effect defect escapes the error channel that would report one,
    and a swarm broadcast is fire-and-forget — so a lost terminal used to pin a meter open forever, and
    (for mailbox sync) leave the Sync button disabled with it.
  - Entering a phase clears the item count the previous phase reported. A producer signals an
    uncountable phase by sending no total, but `total` is an optional schema field — an explicit
    `undefined` and an absent one are the same bytes on the wire — so the sink kept the old numbers and
    drew a determinate bar over work it could not measure.
  - A control's preferred width is expressed as a width rather than a minimum, so a long value (a DID,
    an address) shrinks with its panel instead of overflowing its own field border.
  - The emoji picker's panel is portalled, like every other picker, so a scrolling ancestor no longer
    clips it.
  - `@dxos/react-ui-components` now depends on `@dxos/progress` directly: the meter reads the runtime's
    own `TaskProgress` rather than a mirrored shape, so a producer and the readout cannot drift.
  - `@dxos/progress` gains `phases`/`phase` on `TaskProgress` and `phase`/`total`/`plan` on
    `TaskHandle`, so a run can describe a plan and drop a count it can no longer make.

- 256f286: Projects gain a lifecycle `status` field (`active | paused | blocked | ended`), surfaced through the MCP-projected verbs, and plugin-projects ships a project-management skill for external agents — including the `/codeProject setup` flow that binds a repo to an existing space. The skill's key segment is `codeProject` because the segment doubles as the projected MCP prompt name and plain `project` belongs to assistant-toolkit's own skill.

  `toEffectSchema` recognizes ECHO's reference sentinel before the generic `type: 'object'` branch, so a reference node widened with structural keywords (as a wire boundary may do for schema-unaware consumers) decodes as a reference instead of a plain struct. Serialization is unchanged — persisted schemas stay byte-identical to previous releases.

  Worker (`workerd`) bundles no longer pull in React. Wrangler resolves `workerd, worker, browser` and never `node`, so a `#capabilities` map offering only `node` and `default` handed workers the browser barrel and its React surfaces. Every plugin with a headless entry now resolves a server-safe barrel under a `workerd` condition, and the `check-module-structure` guards trace with `workerd,worker` — the conditions a worker actually resolves — so a reintroduced leak fails the check instead of passing against a build that is never shipped.

- efa7836: Fix settings-space duplication on replicating devices, and heal profiles that already carry duplicates.

  Spaces replicate to a freshly joined or recovered device in creation order, so the legacy personal space always landed before the settings space — and because the legacy tag is immutable and outlives migration, the bootstrap concluded "unmigrated legacy profile" and created another settings space on every such boot, which then replicated to every device.

  Absence is unprovable in an eventually-consistent system, so instead of guarding the create the profile now converges. The survivor is the lowest-id tagged space — a pure function of replicated state, so every device picks the same winner and no device can ever tombstone it. Once the survivor is ready, each duplicate's configuration (properties annotations, including the default-space designation, plus the cross-space ordering) is folded into it and the duplicate is tombstoned, which replicates to the user's other devices; a duplicate holding content the salvage does not recognize is kept rather than destroyed.

- 0a27bde: Add `space.resolveUrl` to the database skill, so an MCP agent can turn a pasted Composer URL into
  `echo://` refs for the objects it names and read them with `getObjects`, no `spaceId` needed.
  `UrlPath.readReferences` parses a pathname without the app graph, and `UrlPath.TAIL_SEPARATOR` is
  now the separator the graph builder is configured with.
- 63629c5: Fixed the sync progress indicator getting stuck showing "sync in progress" after replication had caught up, and collapsed a space's CRDT and feed backlogs into a single progress item.

  - `subscribeToSyncState` now re-establishes the feed sync-state stream after a reconnect (leader change) and clears the feed backlog while it is down — previously the stream died silently and every later document update re-published the last (non-zero) feed counts forever.
  - The space replication progress capability no longer stacks a subscription fiber per space on every spaces-subscription delivery (duplicate writers raced over one monitor key), drops the monitor for a space that leaves the list, and reconciles against a fresh `getSyncState` read every 10s so a missed update cannot outlive the backlog.
  - Documents and feed blocks now share one monitor per space; the breakdown (`4 CRDTs · ↓6 ↑2`) is rendered as the meter's note, which `ProgressMeter` previously ignored.

- 1a3de22: Fix the command palette and search dialog keyboard contract. Both now focus their input on open
  (so Enter runs the highlighted entry instead of the dialog's Close button), keep the first result
  highlighted as the query changes, and close on Escape rather than only clearing the query.
  `Picker.Input`/`SearchList.Input` gain `escapeBehavior`, `SearchList.Root` gains
  `resetSelectionOnChange`, and `resolveKeyBinding` in `@dxos/util` applies the platform fallbacks
  everywhere a shortcut hint is rendered — shortcuts were blank on Linux despite firing.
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
- Updated dependencies [8363f12]
- Updated dependencies [a7f4329]
- Updated dependencies [155ca6f]
- Updated dependencies [24cbdff]
- Updated dependencies [c50f666]
- Updated dependencies [a7f4329]
- Updated dependencies [9477170]
- Updated dependencies [0524d38]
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
- Updated dependencies [6388838]
- Updated dependencies [592b00e]
- Updated dependencies [f82c78f]
- Updated dependencies [1a8043c]
- Updated dependencies [6d52561]
- Updated dependencies [520c34f]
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
- Updated dependencies [212361b]
- Updated dependencies [34a8433]
- Updated dependencies [bd6ba8e]
- Updated dependencies [0fe00c5]
- Updated dependencies [b8762ef]
- Updated dependencies [f3f55a8]
- Updated dependencies [b2d5bb2]
- Updated dependencies [069e8ed]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [b4c7782]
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
- Updated dependencies [49aee6c]
- Updated dependencies [ea11703]
- Updated dependencies [5305365]
- Updated dependencies [c01fef6]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [34f7d92]
- Updated dependencies [a3d45c4]
- Updated dependencies [dcf911b]
- Updated dependencies [881f900]
- Updated dependencies [b63506b]
- Updated dependencies [b83b831]
- Updated dependencies [6af89f4]
- Updated dependencies [329faa0]
- Updated dependencies [d770fe7]
- Updated dependencies [88e3ebd]
- Updated dependencies [a7f4329]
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
- Updated dependencies [23d2d8c]
- Updated dependencies [b0953f0]
- Updated dependencies [375b863]
- Updated dependencies [915db6a]
- Updated dependencies [020af54]
- Updated dependencies [4864912]
- Updated dependencies [6c6987e]
- Updated dependencies [3e02201]
- Updated dependencies [ed43a8d]
- Updated dependencies [6c25ed3]
- Updated dependencies [dde6714]
- Updated dependencies [9d4dec3]
- Updated dependencies [2e4c299]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [782a442]
- Updated dependencies [b02fe16]
- Updated dependencies [7b49616]
- Updated dependencies [f0d3620]
- Updated dependencies [4c52ca6]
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
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [e56276b]
- Updated dependencies [66e9264]
- Updated dependencies [813069c]
- Updated dependencies [84362af]
- Updated dependencies [8cb5553]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [251f586]
- Updated dependencies [3c85350]
- Updated dependencies [967b130]
- Updated dependencies [75d9c7c]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [5ceaf9c]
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
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bf4f1e6]
- Updated dependencies [bcfe4c5]
- Updated dependencies [6328de3]
- Updated dependencies [12b6618]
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
- Updated dependencies [08cddf6]
- Updated dependencies [c0e5651]
- Updated dependencies [efdcf61]
- Updated dependencies [07531e0]
- Updated dependencies [3214dcf]
- Updated dependencies [a04ab6e]
- Updated dependencies [df22dec]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [61fe676]
- Updated dependencies [d4b4919]
- Updated dependencies [63e500b]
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
- Updated dependencies [cff311f]
- Updated dependencies [a5dfa5e]
- Updated dependencies [f3c02b3]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [256f286]
- Updated dependencies [4689d66]
- Updated dependencies [306f50d]
- Updated dependencies [61becad]
- Updated dependencies [690dcaa]
- Updated dependencies [e207c68]
- Updated dependencies [b7822a7]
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
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [17ed864]
- Updated dependencies [1d6f730]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [10defed]
- Updated dependencies [9996125]
- Updated dependencies [9e91762]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9ffccd5]
- Updated dependencies [fc83abd]
- Updated dependencies [9a3f01e]
- Updated dependencies [178bc6d]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [dd039d2]
- Updated dependencies [6fed038]
- Updated dependencies [adcad97]
- Updated dependencies [f8bfba0]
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
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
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
- Updated dependencies [578b543]
- Updated dependencies [78523d2]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [4ae2005]
- Updated dependencies [605455c]
- Updated dependencies [ff93962]
- Updated dependencies [9d8fcbd]
- Updated dependencies [85bdad2]
- Updated dependencies [e426625]
- Updated dependencies [3d23fd7]
- Updated dependencies [4a10672]
- Updated dependencies [ee180f6]
- Updated dependencies [c209b42]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/app-framework@0.12.0
  - @dxos/client@0.12.0
  - @dxos/ai@0.12.0
  - @dxos/ui-theme@0.12.0
  - @dxos/schema@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/app-graph@0.12.0
  - @dxos/graph@0.12.0
  - @dxos/react-ui-attention@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/link@0.12.0
  - @dxos/config@0.12.0
  - @dxos/client-protocol@0.12.0
  - @dxos/types@0.12.0
  - @dxos/react-ui-list@0.12.0
  - @dxos/react-ui-syntax-highlighter@0.12.0
  - @dxos/edge-client@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/react-focus@0.12.0
  - @dxos/util@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-ui-menu@0.12.0
  - @dxos/ui-types@0.12.0
  - @dxos/credentials@0.12.0
  - @dxos/context@0.12.0
  - @dxos/migrations@0.12.0
  - @dxos/react-client@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/i18n@0.12.0
  - @dxos/invariant@0.12.0
  - @dxos/progress@0.12.0

## 0.11.1

### Patch Changes

- @dxos/ai@0.11.1
- @dxos/app-framework@0.11.1
- @dxos/app-graph@0.11.1
- @dxos/client@0.11.1
- @dxos/client-protocol@0.11.1
- @dxos/compute@0.11.1
- @dxos/echo@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/i18n@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keyboard@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/progress@0.11.1
- @dxos/react-client@0.11.1
- @dxos/react-ui@0.11.1
- @dxos/react-ui-attention@0.11.1
- @dxos/react-ui-list@0.11.1
- @dxos/react-ui-menu@0.11.1
- @dxos/schema@0.11.1
- @dxos/types@0.11.1
- @dxos/ui-theme@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Minor Changes

- 30ae5eb: Add stable `data-testid`s across the inbox and connector UI (mailbox sync/reply/message actions, message and conversation tiles, connect dropdown) and an optional `testId` param on `AppNode.makeToolbarActionGroup` / `react-ui-menu`'s menu builder, enabling reliable browser-e2e targeting.
- 9f7d5ad: Replace `CommentConfig.getAnchorLabel` with a typename-keyed `AppCapabilities.AnchorResolver` capability; the assistant companion chat now includes the markdown editor's current selection as request context. Fix view-state persistence so a written value (e.g. a text selection) survives without a live subscriber instead of being garbage-collected back to its default.
- 5585ec8: Redesign Composer URLs as pair chains (`/w/<workspace>/<key>/<id>/…`) resolved by the graph builder via per-extension `url: { key, kind, path }` declarations (replacing the `NavigationPathResolver` capability), and collapse the deck's layout modes into a single mode: presentation derives from plank count (fullbleed / tiling / sliding) and fullscreen is transient. Navigation is now gesture-based (no `navigationDefault` setting): nav-tree plain click navigates solo (shift adds a plank), and in-plank/card navigation follows the deck — adding beside the origin when sliding and replacing when solo. `LayoutOperation.Open`'s `disposition` values are `solo | add | auto`. Breaking: `LayoutOperation.SetLayoutMode` is removed, `?plank=` URLs are replaced by the pair-chain grammar, `AppCapabilities.NavigationTargetResolver` now declares its real requirement (`Effect<NavigationTarget[], never, Database.Service>`) so implementations no longer need a cast, and the unused `companionFrameSizing` field is dropped from the deck's persisted state (stripped by the existing migration).
- 499dde4: Move the `WithProperties` test helper from `@dxos/plugin-markdown/testing` to a new `@dxos/app-toolkit/testing` subpath export.

### Patch Changes

- 5b05d75: Resolve an object's canonical navigation path through `NavigationOperation.ResolveNavigationTargets`, so opening an object from a generic surface (a card, a search result, an agent following a reference) lands where the nav tree shows it — its collection, or its type's sidebar section — instead of the hidden database path every object falls back to. This also fixes the nav tree showing no selection for objects opened from cards.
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
- 717edc0: `ProgressMeter` now shows a live elapsed-time readout for indeterminate tasks (no known total) instead of a perpetually-pulsing bar; the fractional bar and remaining-time ETA render only when a total is known.
- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [5585ec8]
- Updated dependencies [9da013f]
- Updated dependencies [e0e1a9f]
- Updated dependencies [46ec569]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [eec72c5]
- Updated dependencies [ed992c2]
- Updated dependencies [68e61ca]
- Updated dependencies [ed992c2]
- Updated dependencies [a19443b]
- Updated dependencies [3f1fc67]
- Updated dependencies [6df314a]
- Updated dependencies [962c8cd]
- Updated dependencies [2048cb3]
- Updated dependencies [856c4f0]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [6a03a30]
- Updated dependencies [2fe5a7a]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [d547045]
- Updated dependencies [277e365]
- Updated dependencies [410a019]
- Updated dependencies [d958118]
- Updated dependencies [2a68c3b]
- Updated dependencies [6d2afe0]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [6067460]
- Updated dependencies [717edc0]
- Updated dependencies [12fd785]
- Updated dependencies [51aaffe]
- Updated dependencies [1a989ed]
- Updated dependencies [d547045]
- Updated dependencies [f7d7735]
- Updated dependencies [5f08a6a]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [f15c632]
- Updated dependencies [3761762]
- Updated dependencies [c9da903]
- Updated dependencies [55bb048]
- Updated dependencies [bdf9f68]
- Updated dependencies [4bb7e3b]
- Updated dependencies [4df6cf3]
- Updated dependencies [7b270f2]
- Updated dependencies [686fac1]
- Updated dependencies [ed992c2]
- Updated dependencies [96109be]
- Updated dependencies [37c17cc]
- Updated dependencies [f0ec728]
- Updated dependencies [08a3eea]
- Updated dependencies [bb63d91]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
- Updated dependencies [a49131a]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/app-graph@0.11.0
  - @dxos/schema@0.11.0
  - @dxos/react-ui-list@0.11.0
  - @dxos/react-ui@0.11.0
  - @dxos/client@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/client-protocol@0.11.0
  - @dxos/app-framework@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/react-ui-attention@0.11.0
  - @dxos/types@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/react-client@0.11.0
  - @dxos/ai@0.11.0
  - @dxos/react-ui-menu@0.11.0
  - @dxos/keyboard@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/i18n@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/progress@0.11.0
