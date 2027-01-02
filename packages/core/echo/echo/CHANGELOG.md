# @dxos/echo

## 0.18.0

### Minor Changes

- 05d19a3: The navtree shows a still amber star on a chat, or on a companion chat's subject, when its agent replied while nobody had it open, and opening the chat clears the star for everyone in the space. `FeedReadAnnotation` stores the newest `Feed.Cursor` a view has shown, `feedUnreadAtom` and `Agent.unreadAtom` compare it with the feed's newest item on any branch, and `Feed.compareCursors` orders two cursors by append order.
- 12ba949: Filter a channel's messages from its toolbar and move between messages with the arrow keys or a click. `@dxos/react-ui-query` now exports the inbox's `QueryFilter` and `useQueryFilter`, and `Popover.Content` takes a `level`; object cards in popovers use the card surface and show message summaries without link markup. A chat keeps following its newest message after a reply is sent.
- 9419325: Reordering an ECHO array that holds refs no longer deletes the moved element, and a drop that the target does not accept leaves the item where it was. Tables escape stored text, ignore edits aimed at a header, and validate the row they write when sorted. Lists clear a controlled selection, keep the search query when items refresh, and announce the highlighted option to screen readers. Saving the sync-targets dialog changes only the targets that the user changed: `ConnectorCoordinator.setCursors` now takes the `selected` targets to add and the `stopped` ones to remove, and leaves the rest alone. That dialog also shows synced targets that the service no longer lists, so they can be stopped. A `Picker` built from its parts holds its items in the new `Picker.List`. `DndContainerHandler.onDrop` must now return a `boolean`: `true` once the item was added, because the source container removes it only then. An `onChange` given to `useEventHandlerAdapter` must run its mutator before it returns. Events in a `Calendar.Week` keep the same gap on every side, so back-to-back events no longer touch.
- 96ee92a: DevTools: the Services panel gains a dependency graph drawn on the canvas, with each provider shown as its service card and each requirement as an arrow, framed by host. It opens as a full article with a choice of semantic, depth, layered, ranked and force layouts. `ServiceCard` takes `requirements={false}` to omit its requirement rows.
- b8f0a40: Chat voice input, dictation and transcript recording stream straight to a speech model and show words as they are spoken, without joining a call. `@dxos/ai` adds `TranscriptionService` and `TranscriptionModel`, and the new `transcribeFile` operation turns an audio file into a transcript. Requires an EDGE that serves `/ai/v1/transcribe`.
  
  A transcript is a data type of its own: its feed holds `Transcript.TranscriptEntry` objects (utterances, gaps and annotations) instead of `Message`s, and `Transcript.toLines` folds them into what to show. Transcripts recorded before this are not shown and are not migrated. `ContentBlock.Annotation` and `ContentBlock.Candidate` are removed. Meeting transcripts need an EDGE built from this version.
  
  `@dxos/edge-client` no longer forwards a caller's `content-length` on AI requests, which made them fail outside browsers.
- ee87f38: Add `EFK` in `@dxos/keys`, the `echo-fk:` address of an object that a mount maps from a row, and `Hypergraph.registerFallbackLoadBackend` in `@dxos/echo-client`, whose backend answers loads of such addresses. An entity's own address and a relation's endpoints may now be one, so `Relation.getSourceURI`, `Relation.getTargetURI`, `useActorContact` and `EntityMeta.source`/`target` in `@dxos/index-core` are typed as a URI where they were `EID`. A tool's ref parameter in `@dxos/assistant` accepts an `echo-fk:` address too. Also add `random.helpers.unique` and `random.person.lastName`, and fix `Format.URL` taking exponential time to reject some long URLs.
- 127bbe7: `Annotation.make` takes `keyed: true` for an annotation whose schema is `Schema.Record(Schema.String, …)`. A keyed annotation stores each entry under its own meta key, so peers that write different entries before syncing keep all of them, the first entries included. `get`, `set`, `update`, `atom` and `atomProperty` work unchanged; `update` runs on an empty record when there are no entries, and `Filter.annotation` rejects a keyed annotation. A record stored under the annotation's id before it became keyed is still read, but the reverse does not hold: a client older than this release, or one downgraded from it, cannot see entries a keyed annotation wrote. `Subscription` from `@dxos/types` is now keyed, so two people who subscribe to an object at the same time are both kept. While old and new clients share a space, an old client misses subscribers that new clients added.
- 48eee56: A reactive query can be marked low priority with `.options({ priority: 'low' })`. The host re-runs it outside the batch of invalidated queries, only once no batch is pending, and at most once per window proportional to what its last run cost, so a heavy view such as a trace no longer slows every other query down. Results are the same; they may lag behind writes by up to ten seconds.
  
  An autosized slide is fitted before it is painted, so redrawing it no longer flashes a frame at full size.
- a393f81: A `Ref` can be yielded in `Effect.gen`: `const task = yield* ref` loads the target with `Database.Service` in the requirements and fails with `EntityNotFoundError` when the target is absent, as `Database.load(ref)` does. A ref that is not bound to a database, such as one from `Ref.fromURI`, resolves through the database in context.
- 6f5a3c5: Upgrade `effect` and `@effect/*` to 4.1.5; consumers that share Effect services with DXOS packages must move to Effect 4.1 too.
- 7bdebd9: Add `FeedStore.queryItems`, which reads the blocks of named items by index, and those whose item the index does not know: encrypted ones, and JSON nested more than 1,000 levels deep. A query by id that covers feeds with indexing disabled, such as chats, now decodes only those blocks, so a damaged plaintext block elsewhere in such a feed no longer fails it: the query leaves the block out and logs a warning. Each encrypted block is still opened, and one that cannot be opened, or that does not open to JSON, still fails the query. Before, it read and decoded every block of every such feed in the space, and resolving a reference sends such a query.
- 48c6e00: Turning on a meeting's transcription starts one listener for the whole call and sets up a routine in which Claude Haiku marks the names in each new line and links them to the space's people, organizations, agents and titled objects; a line addressed to an agent goes to the space's first enabled one, in a session that runs on EDGE. In calls, a camera or microphone turned off no longer freezes on the last frame for others, and a cancelled screen share leaves no blank tile. Chats have a Verbose view that separates turns and shows where each ran, its tokens and its model and execution times, and the trace panel marks every process that runs on EDGE. Code mode's `search` and `read` run inside the sandbox, an object's type is fetched from a registry source however the object is loaded, feeds of a newly joined space update at once, and a virtual list scrolls all the way to its first row.
- 94efc6d: `Ref.Ref` accepts a union of object types' schemas (`Ref.Ref(Schema.Union([Type.getSchema(A), Type.getSchema(B)]))`): the ref decodes to an instance of either, survives a JSON-schema round trip, and form ref pickers offer only the member types. `Operation.Operation` is the union of a registry record and a `Script`, and replaces `Runnable.Runnable` (removed) as the type of `Trigger.runnable` and a routine's operation action, so a trigger can fire a `Script` object directly. `Operation.invoke` also takes a stored operation, resolved with the new `Operation.toDefinition`. The Script skill's new `AutomateScript` makes a Script run on every new item in a feed (a mailbox's new emails) by adding a routine whose trigger, a subscription to the feed, fires the Script itself.
- 6dc833e: Remove deprecated and unused exports that had no remaining callers, including the legacy `@dxos/rpc` client/server helpers, `defineObjectMigration` (use `Migration.define`), `@dxos/async` `trigger()`, `ObservableValue` and `streamToArray`, `@dxos/react-client` `useKeyStore`, and `@dxos/shell` `ShellProvider`; see the PR for the full list. Breaking for any consumer still importing one of these names.
- 545ec28: Dropping an item on the first half of a tile now puts it before that tile, where the gap is shown, in stacks, notebooks, pipelines, kanban boards and `DefaultBoardColumn`. Pipeline columns can now be dragged, and reordering kanban columns keeps the select options of hidden ones. `@dxos/react-ui-dnd` exports `useMove`, which builds the drop handler for a reorderable container, with `moveItems`, `resolveMove` and `nudgeMove` for the parts. Containers that show the same list can share a `listId`, so a drag between them only reorders it. Breaking: `useEventHandlerAdapter` is removed from `@dxos/react-ui-mosaic`; use `useMove` and `moveItems`.

### Patch Changes

- abddd5b: Queries that follow references or relations no longer fail when a hit lives in another space, and `referencedBy` ignores a referrer in another space unless its reference names the queried space. A space deleted on EDGE is no longer polled for credentials, and old drawings with box-shaped sizes migrate without one bad drawing stopping the rest of the space.
- 52a5292: A function resuming after a nested operation call now reads the objects that call created or edited, instead of sometimes seeing them stale or missing. Packages no longer install dependencies they do not use, and dependencies needed only by tests and stories are now `devDependencies`.
- 6fe828e: The query index now picks up feed positions that a new position authority assigns after a sync reset, even when they are lower than positions it had already read. Before, `Filter.feedCursor`, `Feed.getCursor` and feed triggers kept the old positions for those items. The index's positions cursor now records which authority assigned the position, and reads all positions again when that changes.
- 69f2b65: A limited walk over every branch of a feed reads the content of only the blocks on its page. Before, it read and sorted the whole feed, so finding the last item of a long chat cost as much as reading the chat.
- 0e21165: The Services page shows about a dozen recommended services while its search box is empty and every registry's matches once you type, on the plugin registry's cards, with the registries and their sizes and tokens in a Registries companion; the recommended keys are exported as `@dxos/plugin-registry/RecommendedServices`.
  
  When one model response makes several tool calls, the chat's tool panel now matches each result to the call that carries its id, instead of giving every result to the latest unanswered call.
- 5d9faab: A code-mode `eval` row is now named after the services its code called through the service broker, then the operations it names, once it has run: a program whose work is a paid service call no longer reads as its bookkeeping operation (`Enable skills`) or as a bare `eval`. The label travels on the result as the new optional `ToolResult.displayName`, which `ToolWidget` prefers over the call's own label.
  
  `createFromSource` now files the new File in the space's collections through `SpaceOperation.AddObject`, as an upload does, so a file an agent saves shows up under Collections instead of only in the database.
- 65b8f0d: Edits are no longer stranded in memory when WebKit's network process dies under the native app: the client detects that the ports to its worker and to the tab coordinator are dead, reopens the link, replaces the worker and writes the pending changes to disk, including feed items and their deletions, and the UI keeps redrawing. On macOS, Cmd+Q, Dock Quit and logout wait for unsaved changes. The sync status popover lists changes not yet on disk, the progress indicator shows an offline icon and hides replication progress while disconnected, and the help menu no longer changes height during an update check.
- Updated dependencies [65b8f0d]
  - @dxos/async@0.18.0
  - @dxos/echo-protocol@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/blob@0.18.0
  - @dxos/debug@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- 9314c91: Script operations: a third kind of operation, beside durable and non-durable, whose body is a script instead of a compiled handler.

  - **Defining and invoking.** `Operation.makeScript` creates one, and it is an `Operation.Definition`, so a client invokes it like any other operation: `Operation.invoke(script, input, { on: 'local' | 'edge' })`. Its source is either an inline snippet, `Operation.inlineScript(code, { dialect })` with a dialect of `plain`, `effect`, `javascript` or `typescript`, or a `Ref` to an ECHO `Script` object. Its default output is `Operation.ScriptResult`, which holds what the script printed and its error if it failed.
  - **Running.** The runtime runs a script operation itself. `Process.Manager.spawn` accepts a script operation as well as a durable one, and the process manager runs the script's code through its script backend. The run is a process in the same tree, under the operation's key, with a pid, a parent, its own permissions and storage, and children of its own. On EDGE, the script operation is invoked by its key like any remote operation.
  - **Backend.** `@dxos/compute-runtime/script-runner` is the runtime's side. It provides the backend `Service` (a layer the process manager depends on, not something a caller uses directly), `byDialect` to combine several backends, the source and request schemas, source resolution, and a script operation's registry-record form (`serialize` / `deserialize`). The runtime gives a backend the script's own process (`Operation.ScriptRuntime`), so the operations a script invokes and the processes it spawns become children of the script.
  - **Consumers.** Code mode (`@dxos/agent-code-mode`) provides its dialects and sandboxes as a backend (`Runner.make`). The code-mode turn loop, the MCP server's `runScript` and `dx eval` all run through this API.

  Breaking for implementers of `Process.Manager`: `spawn` now accepts `Operation.Durable | Operation.ScriptDefinition`. A custom manager that only forwards `spawn` needs no change. A manager that runs a definition itself must handle the script kind or reject it.

- 9fe0e5c: Space directories no longer hold objects: every new object, space properties and imported objects included, gets a document of its own linked from the directory, and the host moves objects that older clients inlined into the directory into linked documents when a space opens. Breaking: `Database.add` no longer accepts `placeIn`, and the `ObjectPlacement` and `AddCoreOptions` types are removed.
- aec19dd: The index's FTS change feed reads snapshots through `ObjectSnapshotIndex` (`countStampedSince`, `readStampedSince`) like every other snapshot reader, and compiled queries return the stored snapshot text without re-serializing it through SQLite `json()`. Breaking: `IndexedObjectSource` now takes an `ObjectSnapshotIndex` instead of a `SqlClient`.
- a70fb5a: Live queries now answer from loaded objects before a write returns and check every index answer against local state: traversal hits are revalidated by the edges that reached them, aggregate counts follow local writes, property orders apply across local and index results, and feed writes appear at once. Query entries gain `resolution.version` and `resolution.verified`, the host answers from its index copies instead of loading documents where it can, and `markMilestone` in `@dxos/util` draws startup milestones on the DevTools timeline.
- b3a41d3: `@dxos/echo` gains `Format.Markdown`, the string format a form already rendered in a Markdown editor and that until now only had an enum value, and a markdown field renders its headings at the body size, so every line of a form row is the same height whatever the markup says.

  A grid cell marks the keyboard cursor whether or not it unfurls, so a read-only table shows where the cursor is, and a table's cursor takes the app's selection colour rather than the grid's blue ring (the sheet keeps the blue, where a selected range and a focused cell have to read apart). A table's cells sit on the host's surface, so only the grid lines separate it from the panel around it, and a list of values prints as one line that wraps downward over the rows beneath when the cell takes the cursor — `focusUnfurl: 'block'`, new in `@dxos/lit-grid`, which also exports `isSameCell` from its root.

  A tile in a collection reads as a list's rows do: the selection is the focus colour, the cursor is neutral, and an item that is both shows both — the selected edge inside the box, the cursor outlined outside it. Before, clicking a tile replaced the edge that said what was selected.

  A graph node the host marks `data-selected` keeps its hue and takes the focus ring as its edge, so an app can show which node its detail pane is about without the `dx-selected` class repainting the node red, and the standalone stylesheet carries the `data-color` hues so a consumer without the theme can colour nodes at all.

  `DynamicTable` rebuilds its table from the properties' contents rather than their identity — a caller that built the array inline rebuilt the table, and with it every cell, on each of its own renders — and keeps absent properties distinct from an empty list, which select different schemas.

- 908c301: A plugin bundle on EDGE resolves types other plugins publish. A registry query for types by key (`Filter.and(Filter.type(Type.Type), Filter.key(typename))` over `Scope.registry()`) asks the type sources registered with `HypergraphImpl.registerTypeSource` (`@dxos/echo-client`) for the types the in-process registry lacks, and caches what they return there; with no source installed it behaves as before. `PluginProtocol.Env` gains `TYPE_REGISTRY`, EDGE's registry of published types, which the plugin host installs as a type source, so `space.queryObjects`, `space.addObject` and `space.addRelation` find types other plugins publish with the same query on a client and on EDGE.
- 7751052: Feeds can branch. `Feed.fork(feed, items, { at })` starts a branch at an earlier item and returns its `Feed.BranchId` (the block id of the branch's first block); `Feed.append(feed, items, { branch })` continues one. Items read from a feed carry `Feed.getBranch`, `Feed.isFork`, `Feed.getBlockId` and `Feed.getPredecessor`, and `Feed.readBranch` reads a branch with its ancestors up to each fork point.

  A walk reads a feed in local order along the path from the root branch to a branch, forward or backward, with fork points on request: `Scope.feed(uri, { walk: { branch, forks } })` with `Filter.feedCursor({ begin, positions: 'local' })` and `Order.natural('asc' | 'desc')`, or the `Feed.walk` wrapper. Each item comes once, at the place of its first block, with its latest content. `Feed.getLocalCursor` of the last item resumes the next page.

  `Feed.query` and `Scope.feed` take `branches` (branch ids, `null` for the root, or `'all'`); a feed read with no branch filter covers only the root branch, and `IndexingOptions.mode` (`'main'` by default, or `'all'`) sets which branches the index holds. Feeds written before this change have no branches, so their reads are unchanged.

- 545ee73: A feed's indexing and retention are now options on the `Feed` object: `Feed.setIndexing(feed, { enabled })` turns indexing of its items off or on, and `Feed.setRetention(feed, { maxLength, maxAge })` trims it by count and age on the device. `Feed.setRetention` no longer takes `{ cursor }` and no longer needs `Database.Service`.
- b46d89b: `Type.makeObject(dxn)` and `Type.makeRelation(dxn)(endpoints)` now also accept struct fields directly, with an optional second argument that transforms the struct, usually to add annotations: `Type.makeObject<Foo>(dxn)({ name: Schema.String }, flow(LabelAnnotation.set(['name']), DescriptionAnnotation.set('…')))`.
- 1f73ed2: `Obj.getMeta(obj).tags` is now an editable array of `Tag` objects rather than `Ref<Tag>`s. Tags load with the entity that carries them, like a parent or a relation's endpoints: an object is not returned by a query until its tags are available. Breaking: `Obj.addTag`, `Relation.addTag`, `Entity.addTag` and their `removeTag` counterparts, and `tagsAtom`, take and return `Tag` objects; push a `Tag` (not `Ref.make(tag)`) into `meta.tags`. Deleting a tag does not delete the objects that carry it. Stored data is unchanged, so no migration is needed.
- 691fe84: Replace `MigrationBuilder` with `Migration.Transaction`: `db.beginMigration()` (or `Database.beginMigration` as an Effect) stages ECHO objects (`add`, `replace`, `migrate`, `delete`, `compact`) and its Effect `commit()` writes them either as a new space epoch (`root: 'replace'`, the default) or as one atomic write to the current root (`root: 'update'`). `Migration.defineTransaction` runs a transaction through `db.runMigrations`. Breaking: `@dxos/migrations` no longer exports `MigrationBuilder` or `MigrationContext`, a version step now lists ECHO migrations (`{ version, migrations }`) instead of a `next` callback, and `Database` implementations must provide `beginMigration`.
- 392bed0: `EdgeHttpClient.uploadPluginBundle` returns what the EDGE index made of the upload, including how long EDGE took to load and describe the bundle and the JavaScript and WebAssembly bytes it loads; `formatPluginBundleLoad` prints that, and `dx registry publish` and `publish-edge-release` show it after each upload.
- 901c1e4: Agent chats are now stored as an append-only log of `Trajectory.Event`s. Older feeds still load because their messages, bindings, alarms and fork links are converted to events in memory. Folded state is cached in SQLite, so reopening a chat reads only the events written since; the chat and an agent on the same device share that cache. Each thread and each agent turn is a branch of the chat's feed, so an agent never writes on the branch a person owns. `Feed.walk` takes `branch: 'all'` to walk every branch in local order and resume after a local cursor, and `Feed.setBranch` puts an item on a branch before it is appended. The trajectory modules are `@dxos/compute/Trajectory`, `@dxos/compute/Reducer` and `@dxos/compute/Transcript`. A durable operation can declare `optionalServices`, which a process receives when the runtime can resolve them and runs without otherwise. New chat feeds are created with indexing off (`TrajectoryStore.makeFeed`), so their events are not indexed or text-searchable. Breaking: chat feeds no longer receive new `Message`, `AiContext.Binding`, `Alarm` or `SessionLink` records, and `SessionStore.markInFlight` is removed.

  Light threads: with the assistant's new **Parallel threads** setting on, a prompt sent while the agent works starts a thread that runs in parallel instead of waiting. The new thread starts with a transcript of every running thread and can wait for one with the `thread_wait` tool; finished threads join the conversation. The chat colours each thread's gutter; a thread a newer prompt sends to the background becomes a card in its original place, and its answer appears where it completes. Another installed agent can share the chat (**Parallel thread agents**): a prompt starting with `@<agent>` runs on that agent, in a lane of its own. The trace panel draws each thread as a lane of its own.

  Forks: an answer's toolbar offers **Fork the conversation here**, which opens a thread that sees the chat up to that answer and then only what is sent in it. A fork stays apart from the main conversation, which shows it as a marker at the answer it forks at, until a person merges it (by default as a summary of its final answer). `TrajectoryStore.forkThread`, `forkOf` and `mergeFork` do the same from code, `AgentService.SubmitPromptOptions.thread` sends a prompt into a fork, and `ThreadingOptions.policy` sets which kinds of thread join main when they complete.

- df65316: After an upgrade that migrates or rebuilds the ECHO index, Composer keeps its boot screen up with progress until the data is usable, and spaces load without a reload. Supporting this: `Client.indexStatus` and `Client.indexActivity` report index work, boot-path timeouts fail only once that work stops making progress, a `Resource` whose open failed can be opened again, a plugin can hold the boot loader with `Capabilities.BootGate`, and feed index rebuilds no longer skip blocks.

### Patch Changes

- 90a7f6e: Less background work while an agent streams into a chat: loading a reference to a database object no longer reads every feed in the space whole (or leaves them subscribed), an index pass started by feed appends alone no longer rescans every document, live queries check deletion only on the objects their filters keep, and entity-id validation no longer goes through a schema decode.
- c1f845f: A one-shot aggregate query (`Query.select(...).aggregate(...)` then `run()`) no longer comes back empty, or short, when it runs while the objects it counts are loaded but their strong dependencies are still resolving. The client dropped the index's count for those objects, expecting to recount them locally, but local evaluation skips them until their dependencies are satisfied, so they were counted nowhere.
- 2fb32b9: Fixes found while recording a two-person spec demo:

  - On a graph canvas, a card laid out into a cell that a placed card holds moves along its row to the next free cell, so the two no longer stack. `pinGraph` pins a whole graph where the layout first draws it.
  - `Annotation.atom` and `Annotation.atomProperty` snapshot the value at every depth and compare it by content, so a record nested in an annotation and changed in place reaches readers as a new value, and an unchanged one does not fire.
  - A resolved comment thread leaves Active comments as soon as it is resolved, on every peer.
  - Opening a comment notification opens the commented object with Comments beside it. `LayoutOperation.Open` takes a linked companion (`~comments`) as its `variant` and opens it beside the plank the open lands on, in the same navigation.
  - The toolbar's Add comment finds the text it comments on when it runs, so it works in a field added after the object opened.
  - A field an embed claims focus for takes the cursor, its text selected, when it mounts after the embed has attention.
  - A spec's slash commands leave a bullet's, quote's or heading's marker out of a block's title, and the block replaces the marker.

- d8b13ad: Live queries only receive the database writes that can change their results. A write to a type a query does not select, or outside the parents a `childOf` or `.children()` query is scoped to, no longer reaches it, so a tab with many open queries stays fast as more objects load.
- 1924a44: `Filter.childOf` queries find matches by walking down from the named parents through the parent index, instead of walking up from every candidate object, so their cost follows the size of the subtree rather than the number of candidates.
- 0590c11: New Demo space template: sixteen chess games at every stage, a world map of every Cloudflare data centre with a globe tour from Los Angeles to Sydney, a voxel creeper, a voxel town, and a spacetime scene of three race cars and a fire truck. `@dxos/plugin-spacetime` is now public, with a `SpacetimePresets` entry that builds a preset model (fire truck, race car, taxi) as a stored mesh. A game now has an optional `description`, which chess keeps set to the current FEN so tables and cards show each position; chess cards draw their board full width again, and the move list drops its focus ring. A map's `coordinates` are its globe tour route; the globe gets a light street-map palette, small dark-blue markers, a red tour route and a margin at rest, and flat-map pins shrink to 60%. The DXOS Architecture template's metrics sheet gains a pie of the busiest plugins' PR share. Refs to the same object from different clients in one page no longer share a cached atom, so each client resolves a ref through its own database (previously every client's editor bound to whichever client loaded the object first). Replicated comments now show up on every peer: the editor retries an anchor whose cursor cites edits not yet received, and comment sync re-reads anchors when a thread arrives after its anchor. Many clients editing one document replicate much faster: sync no longer rebuilds Automerge changes on every message to check a peer's initial heads (patched `@automerge/automerge-repo`), and a query from objects to typed relations on them (`select(...).targetOf(Type)`, as comment threads use) re-runs only when those objects, relations of that type, or the relations' endpoints change, rather than on every write in the space. A masonry grid now has the same gap on all four sides: inside a padded `Masonry.Content` it adds the gap above and below as well as at the sides, and a non-scrolling grid (`scroll={false}`) adds none, leaving the perimeter to its host. Padding of `p-3` is now the equivalent `p-trim-md` token. A toolbar now insets both ends by the same gap, whether the edge item is a labelled control or an icon-only button, plugin-theme registers the menu translations so the overflow button reads "More", and a project's pipeline toggle reads "Hide pipeline" while the chart is shown.
- f7e965a: In-memory typed objects use about 4× less heap when they hold deeply nested values, such as an operation record's JSON Schema. Each nested record used to get its own instance-state prototype, and its metadata was deleted off the target. Both changes put the record into V8's dictionary mode, at about 0.5 KiB per record. Nested records now share one behaviour prototype and keep their metadata as own properties. The inspector is now one shared function, on that prototype and on each array, where it used to be a function bound per record. Nested records no longer carry a deletion marker. Measured on 147 real plugin operations, `Operation.serialize` now retains 15 KiB per record, down from 68 KiB.
- 2f78880: Database writes to objects of a type rebuilt from JSON Schema (stored or published) now validate as they would against the original type: clearing an optional field is allowed, a discriminated-union member is found from its tag (or, with no tag, from the one member whose tag may be omitted), and clearing a union tag is rejected. A rejected write names the field.
- 9bcc167: Queries over large spaces run faster: the deleted-ancestor and missing-dependency checks walk each distinct parent, relation endpoint, schema and tag once rather than once per result row, and `reference()`, `sourceOf()` and `targetOf()` traversals no longer slow quadratically with their result size.
- 074e3e6: Deleting an identity in place no longer leaves feed index cursors without their stored token, which made every index pass fail with `Cursor token mismatch` after the next restart and kept every space on the device from opening. The wipe now waits for the index pass under way and drops the feed store's cached tokens (`EchoHost.wipeStorage`, `FeedStore.resetCaches`). A profile already in that state recovers: the indexer reads a feed again from the start when its cursor was issued by another store (`FeedStore.isCursorCurrent`). A failed index pass no longer closes the ECHO host for the rest of the session: it is retried with backoff, and a caller waiting on the index (such as `db.flush()`) fails with `IndexPassFailedError` instead of resolving as if its writes were indexed.
- 853663c: A malformed `echo:` reference no longer throws `Unsupported URI kind` when read: the resolver returns `undefined` and logs `malformed echo reference` once per URI. Decoding a reference envelope now rejects an `echo:` URI that does not parse, such as a full URI wrapped in `echo:///`, with `Invalid echo URI: <uri>`.
- b8cc7e7: `Filter.childOf` and `.children()` find children whose parent reference names its space, on the in-memory query executor as well as the SQL one.
- e99e717: The echo host now runs live queries one at a time, yielding between them, so a cheap query's answer no longer waits for every other query re-run alongside it. Each answer reports its evaluation time (`QueryResponse.executionTime`), and `queryMetrics` and the devtools Queries panel now show that time instead of the time spent waiting for an answer. Importing a binary (`.tar`) space archive now also restores the archive's feed messages, and an import that fails partway deletes the space it created instead of leaving it half-imported.
- bc5cea7: Live queries do less work on every database update: deletion checks across a result set share one walk of common ancestors, `childOf` filters share parent verdicts, index hits hydrate under one timer per batch instead of one per object, and space sync-state updates are throttled to two a second.
- aa1cde1: Add `Annotation.RawStringAnnotation`: strings under an annotated schema field are stored as immutable Automerge strings, one op per write instead of one per character. Connector cursors use it for `spec.snapshots`, so a snapshot that changes costs a few ops rather than its full text.
- 2cebedc: A database client that is never closed no longer stays in memory for the life of a Cloudflare Workers isolate: the client registers its `pagehide` listener only where a page exists.
- f299590: A query of one type over a single feed, such as a chat's messages, now reads only that feed instead of that type across every feed in the space. Retirement and document-list checks no longer decode every directory link on each change, and working-set queries share deletion checks across one scan.
- bf1dc0c: An email address may contain an apostrophe, and mail sync logs a sender that cannot become a contact and keeps syncing instead of failing the run.
- b159f41: A space whose root directory holds only links now opens without loading that root into Automerge, on the host or the client. The host's index keeps each root's directory JSON in SQLite, and a client is sent the root's stored changes with that JSON, or reads both from the boot cache. The root loads only when something writes to it or it changes. A root that still holds inline objects, or whose directory JSON is over 8 MiB, loads as before. The boot cache format moves to version 2.
- Updated dependencies [3aef671]
- Updated dependencies [c9c3867]
- Updated dependencies [768db81]
- Updated dependencies [e50d1e5]
  - @dxos/keys@0.17.0
  - @dxos/util@0.17.0
  - @dxos/async@0.17.0
  - @dxos/echo-protocol@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/blob@0.17.0
  - @dxos/log@0.17.0
  - @dxos/debug@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [4007fa2]
  - @dxos/echo-protocol@0.16.0
  - @dxos/async@0.16.0
  - @dxos/debug@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/util@0.16.0
  - @dxos/blob@0.16.0

## 0.15.0

### Minor Changes

- 419bf9a: The 50 object documents this client edited most recently stay loaded. Any other loaded object document that nothing changes for 30 seconds goes back to its stored changes, subscribed passive, and leaves memory. The object stays live, kept current by the host's JSON, and the next write or document read loads the document again. Only a document holding just that object, on the main branch, with no editor attached, is released. `constructDatabase` takes `documentRetention: { ttl, budget }` to set both.
- ed8df23: Query rows on the `QueryService` wire (`query.proto`) carry the `heads`, `bytes`, `created_at` and `updated_at` a client needs to show an object without loading its document, and `document_json` is specified as the `objectStructureToJson` format. `@dxos/index-core` can store a document's bytes with its snapshot (`IndexerObject.bytes`, returned by `queryBackings`), `isBackable` and `backingJson` move to `@dxos/echo-protocol`, and the Cloudflare functions runtime no longer fetches documents for passive subscriptions.
- 0f6457d: Query results are backed by the index's JSON copy of each object, with the object's Automerge document held as stored changes the tab has not loaded. Each held object's document is subscribed passive: the worker sends every change with the object's JSON, so the object stays current without loading. The first write or document read (cursors, history, version checkout) loads the stored changes synchronously and makes the first write at the heads the object was shown at. This is how every query loads its results; there is no switch back.

  - The index keeps each object's meta and the heads its JSON was read at; existing databases re-index once to fill them. A row's document changes are read from storage when the row is sent, not copied into the index.
  - A query names the objects the tab already holds, and the host sends their rows without JSON or document changes.
  - `Uint8Array` values in an object's indexed JSON use the `{ '/': { bytes } }` form the feed serializer writes.

- 94d4f85: Add `Order.annotation(annotation, direction, path?)`, which orders query results by an entity annotation's value (or a scalar inside a struct-valued annotation) with unannotated entities last, so queries can be paged by annotation with `.limit()`/`.skip()` and `usePagination`.
- b6ae19d: Live queries reflect a local write before the writing call returns: subscribers are notified synchronously, once per `Obj.update` or `db.add`, and an index result never re-adds an object a local edit has disqualified. Adds `Query.characteristics()` and `completeness`/`sources` on `QueryResult`. Behaviour change: a subscriber that writes from its callback now does so after the triggering write has committed but before it returns, rather than on a later microtask. The inbox message header now reads its tag chips reactively from the tag index, which it had only seen through a late query notification.
- 16bde33: Blobs written through the `edge` storage are now stored on the device first, in the client services database, and a write is confirmed as soon as it is stored there. When an EDGE URL is configured, the client services host replicates stored blobs to EDGE asynchronously and fills local misses from it; without one, clients store and read blobs locally, and the `edge` backend is the default storage either way. `createEdgeBlobBackend` now takes a `store` (`createMemoryBlobStore` from `@dxos/blob` for tests) and an optional `finalizeUpload` instead of a transport; replication lives in `createBlobReplicator` and `withReadThrough` in `@dxos/blob/hosted`.
- 7b47951: On a cached, signed-out load, Composer reaches `startup:ready` about 2.1s sooner (3,022ms → 901ms median in a headless benchmark), mostly by no longer draining plugin activation messages one per 4ms timer. Its client is ready about 0.3s sooner on a reload because the dedicated worker now spawns at main start.

  - `@dxos/app-framework`: the `useApp` listener and the plugin manager's failure supervisor drain activation messages without a yield per message; fibers are tracked with exit observers instead of a forked waiter each; the slow-module warning is one shared watcher instead of a sleeping fiber per module.
  - `@dxos/echo`: `Obj.make` takes `{ skipValidation }` for props built from already-typed values.
  - `@dxos/client`: `Client` opens its services alongside its proxy imports; `@dxos/client/lock-key` exports the leader lock key for code that runs before the client loads.
  - `@dxos/app-framework`, `@dxos/app-toolkit`: plugin assets activate on a new `PluginAssetsRequested` event, and `AppCapability.pluginAsset` takes `content` as a loader (`() => import('…?raw')`) instead of a string. A plugin passing a string must switch to a loader.
  - `@dxos/compute`: `Operation.serialize` forwards `Obj.make` options.
  - `@dxos/observability`: the PostHog extension takes `sessionRecordingStart`, a promise that holds session recording back until it settles.
  - `@dxos/plugin-routine`: operations are serialized into the registry after boot, without validation.
  - `@dxos/plugin-markdown`, `@dxos/plugin-inbox`, `@dxos/plugin-google`, `@dxos/plugin-jmap`, `@dxos/plugin-transcription`: modules read only on demand (anchor, comment and tour contributions, mailbox processors, mail send, tour fragments) activate on their feature's start event instead of at idle.

- 2b6a93a: Edits the client worker has not saved are no longer lost without warning. The new `EchoDatabase.hasUnsavedChanges()` reports changes still in flight, documents not yet created and unsent feed appends, and the save-state event counts them too. Composer shows "Error saving changes." while sends fail. The browser, the desktop app's tray Quit and window close, and the updater's relaunch save those changes first, or ask before leaving; on macOS, Cmd+Q and the Dock's Quit are not held yet. After a leader handover, a tab's ECHO client reconnects to the new worker and hands it every change the old worker had not taken. A worker whose SQLite connection stops answering for two minutes is replaced, and a worker shutdown no longer waits indefinitely on a teardown that hangs.

  Breaking: `EchoDatabase` gains the required `hasUnsavedChanges()` method, and `SaveStateChangedEvent` gains the required `pendingCreations` and `failing` fields, so code that implements the interface or constructs the event must add them.

### Patch Changes

- 9b2a2c0: `Cursor.writeSnapshot` no longer rewrites a connector cursor's whole snapshot map on every call, and skips writes whose snapshot is unchanged. GitHub, Linear and Trello syncs had grown cursors to tens of millions of Automerge operations, enough to run Composer out of WASM memory.
- 3aed53a: A document whose heads overlap a peer's counts as synced again, so collection sync stops reporting it as not converging. If the peer also advertises a change this replica lacks, one sync round is still run to fetch it.
- Updated dependencies [d0728d8]
- Updated dependencies [1e9c017]
- Updated dependencies [ce8f092]
  - @dxos/echo-protocol@0.15.0
  - @dxos/async@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/util@0.15.0
  - @dxos/blob@0.15.0
  - @dxos/debug@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0

## 0.14.0

### Minor Changes

- 1eed6b1: Diagram connectors accept `tail=arrow`, so one connector can carry an arrowhead at both ends instead of drawing a two-way relationship as two arrows (`edge A -> B tail=arrow` in the diagram DSL). The layout engine now pulls apart connectors that would otherwise share a line, even when separating them adds a crossing.
- eb5d14d: The MCP `runScript` tool now answers with the text the program printed instead of a JSON object. A failed program now returns an error result, and every answer ends with a trailer after `---` giving the number of calls the program made, the time spent in them, and the total time. `ScriptResult` gains `stats` (`calls`, `callMs`), counted by both the in-process and the isolate sandbox, and `McpServer.formatScriptAnswer` renders the answer.

### Patch Changes

- 6847fe2: Fragments in the pre-Automerge-3.5 shape that a client receives after its one-time migration are repaired on every open, so it no longer uploads fragments that hide a document's head from EDGE. The EDGE connect flow now sends the SDK version on `/auth` (`X-DXOS-Version`) as well as on the WebSocket, and EDGE's refusal of an outdated SDK surfaces as `EdgeClientTooOldError`, which is not retried.
- Updated dependencies [1819960]
  - @dxos/effect@0.14.0
  - @dxos/echo-protocol@0.14.0
  - @dxos/async@0.14.0
  - @dxos/debug@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/util@0.14.0
  - @dxos/blob@0.14.0

## 0.13.0

### Minor Changes

- 32f32a0: `@dxos/ai` exposes the chat-completions language-model adapter at its own entry point,
  `@dxos/ai/chat-completions`. The adapter depends on nothing but `effect` and is what speaks
  Ollama's and LM Studio's dialects, but until now it was reachable only through the `resolvers`
  barrel, which pulls in the DXN-keyed resolver machinery a consumer of the adapter alone has no use
  for. No behaviour change for existing consumers of `@dxos/ai/resolvers`.

  The subpath is kebab-case on purpose: `dxos-subpath-exports` engages as soon as a package declares
  one PascalCase subpath, and it would then report every namespace in this package's unmigrated root
  barrel — flagging the migration rather than a defect.

- 3672aff: The project timeline (Gantt) draws its chart again beside the lane names, and its panel scrolls vertically with a thin scrollbar when the lanes outgrow it. An object card's title is one truncated line by default (pass `lines` to `ObjectCard.Header` to clamp to more), and the card popover is only as tall as its content rather than at least `--spacing-card-min-height`.
- 2f95d25: The project timeline is two columns: lane names and the chart. A lane's token and tool counts move into a hover card over its name, and a new `Gantt.LegendToggle` beside the axis switch shows the counts in that column instead (`legend` / `onLegendChange` on `Gantt.Root`, persisted with the project view). The chart scrolls both ways in one area with the horizontal scrollbar at the panel's foot, and is keyboard-navigable: clicking a node focuses the chart, the arrow keys move between lanes and along the timeline, and Space toggles the node's card (Enter selects it). A parent task's bar no longer starts after its sub-tasks'. In a flat deck, a plank's breadcrumbs show its place in the tree (e.g. a session's project and Sessions branch) rather than the navigation history.

  **Breaking:** `Gantt.Meta` is removed (its content is the legend's hover card and stats mode), and `Gantt.Chart`'s ref is now the `svg` element.

- 7715216: UI layout primitives get simpler, typed APIs; heavy components move into their own packages; and the chat bounds what an agent can queue or spend on its own.

  **Breaking:**

  - `Grid`'s `cols` and `rows` take typed track tokens instead of raw CSS: `'fill'` (a flexible track that may shrink below its content), a number (a share of the free space, also shrinkable), `'min'`/`'max'`/`'auto'` (sized to the content), or a length such as `'18rem'` or `var(--…)`. A count is that many equal `fill` tracks, and `grow` now defaults to `false`.
  - `Spinner` is now an interface (`SpinnerProps`, with an `ActivityState` of `'ready' | 'thinking' | 'alert' | 'error'`) with two implementations: `ShapeSpinner`, the morphing square (its states were `pulse`/`spin`/`flash`), and `PulseSpinner`, a dot matrix. Import spinners from the root of `@dxos/react-ui-components`, whose `./Spinner` subpath is removed.
  - `QueryEditor`, `QueryForm` and `useQueryBuilder` move to the new `@dxos/react-ui-query` (translations at `@dxos/react-ui-query/translations`), and `Html` with its colour-scheme and email transforms moves to the new `@dxos/react-ui-html`, so `@dxos/react-ui-components` no longer carries CodeMirror, `@dxos/echo-query` or DOMPurify. `Matrix` moves to `@dxos/react-ui-experimental`.
  - The `dx-fullscreen` utility is renamed `dx-cover` (`absolute inset-0`): it covers the nearest positioned ancestor, not the screen.
  - `ScrollArea.Root` hides its overlay thumbs until the pointer is over the frame (`autoHide` defaults to `true`).

  **Fixes and behaviour:**

  - A popover whose content mounts after it opens (the chat thread outline's card) is positioned beside its anchor instead of the viewport's top-left corner.
  - The chat prompt takes at most three prompts queued behind a running turn (`maxQueue`), on every submit path; queued prompts are small, right-aligned rows flush with the status chip.
  - An agent may wake itself with alarms at most `Alarm.MAX_SELF_WAKES` (10) times in a row without a user prompt; each wake-up prompt states how many remain, a later alarm is dropped without a turn, and the chat status shows the count beside the next wake time.

- 1737cad: `@dxos/react-ui` is rebuilt on Ark UI primitives styled by plain `dx-*` component CSS, and every UI package and plugin
  renders on it; the former component APIs are removed.

  - Components are exported flat by name (`Button`, `Toolbar`, `Card`, `Panel`, `Container`, `Field`, `Input`, `Combobox`,
    `Menu`, `Tabs`, `Main`, `Splitter`, `Toast`, `Tour`, `Banner`, `Empty`, …) and sized by `data-size` scopes (`xs`–`xl`;
    `Size` is that scale). `Container` lays out rails and subgrids, `ControlFrame` frames a control with adornments
    (`Input copyable`, `variant='mono'`), and `useMainLandmark` declares the app's focus areas (Tab and Arrow Left/Right
    move between them). `Combobox` adds a trigger mode, option descriptions, a create row and async results. `Label` is
    no longer public (use `Field.Label`), and the flow helper is `Match` (`Match.Root`/`Match.Case`).
  - `@dxos/react-ui-list` provides `Listbox`, `OrderedList` and `Tree` (virtual rows, drag and drop, disclosure
    animation); `@dxos/react-ui-form` provides `Form` (`Root`, `Viewport`, `Content`, `Fields`, `Actions`, …),
    `ObjectProperties`, `ObjectPicker`, `ViewEditor` and `RefEditor`; `@dxos/react-ui-menu` renders `ActionToolbar` and
    `ActionMenu` on the new Toolbar and Menu; `@dxos/app-toolkit` adds the `ObjectCard` composite.
  - `@dxos/ui-theme` renames the text tokens to `--color-fg`/`fg-muted`/`fg-subtle` (`text-fg`, `text-fg-muted`,
    `text-fg-subtle`; Typography and Icon `tone='muted' | 'subtle'`) and `--color-subdued-separator` to
    `--color-separator-subtle`, adds `--color-focus` for the keyboard focus ring, and derives the control fill from one
    offset off its host surface in both themes.
  - `@dxos/echo` adds `Annotation.ArrayPresentationAnnotation` (`ordered`, `display: 'tag' | 'title'`) for reference
    arrays; `@dxos/effect` `SchemaEx.getProperties` keeps an annotated optional field's annotations; `@dxos/ui-editor`
    markdown tables keep empty cells; `@dxos/plugin-markdown` marks `Document.description` as markdown, and the rename
    popover shows an object's properties.

  Breaking: the former `@dxos/react-ui` component APIs and the transitional `Next` namespace are gone; import components
  from `@dxos/react-ui` by name and use the renamed theme tokens.

- 3022878: The selection companion stacks the selected objects as plain cards in one scroll area with a small gutter, and its "No objects selected" banner sits in the same column, where the first card would. A form's nested object shows its label and disclosure above the bordered group of its fields rather than inside it. `Banner.Root` takes `inset` to override its own gutter, for a host that already pads it.

  **Breaking:** `Instructions` no longer has a `description` field (nothing read it), and `Instructions.make` no longer accepts one.

- a449958: Task lists, trees and the chat prompt are reworked on the react-ui components.

  - Task list rows and the task editor place their cells by column name on one shared template, so the editor's fields, pickers and cancel sit in the rows' columns. The editor creates with an estimate and a priority, saves from an end adornment on its title field, and always takes the list's grid. `TaskList.Root` adds `flush`, `showAssignees` and `showMnemonics`; the leading column holds one reference button that shows the ordinal and copies the task's URI. `TaskProperties` and `TaskHistory` are top-level components, and the task's reference heads `TaskProperties`.
  - **Breaking:** `Grid` no longer grows by default (pass `grow` to fill and clip its parent), matching `Flex`. `TaskEditor` and `TaskOrdinal` are removed (the task article renders a form over the `Task` schema, whose description is Markdown), `TaskMnemonic` is no longer exported, and `TaskList.Editor` drops `grid` and `showControls`.
  - `Tree.Content` has no gutter by default and pads row ends (`rowInset`), so row highlights run edge to edge under an overlay thumb. A deferred `ActionMenu` keeps the focus an outside click moved; `ActionToolbar` takes a `start` slot.
  - `Form.Root` takes `markdownExtensions`. Popup options sit in an equal inset, an empty `Select` opens no popup, `Select.Trigger` takes `fixed`, a splitter drag no longer dims its panes, and clickable tags keep their hue's text colour.
  - Surface modules in plugin-client, plugin-preview and plugin-file declare every role they bind.

### Patch Changes

- 162fd6d: Reopening a profile no longer rewrites unchanged state to SQLite: hypercore feed files skip writes that leave their bytes as they are, the metadata record is saved only when something other than its timestamp changed, and a space restored with its saved root no longer re-saves its row.
- aad3e41: - **Breadcrumbs:** separators take the links' muted colour rather than a fainter, half-transparent one, so the trail's structure reads at a glance. A plank header's trail is built from `Breadcrumb.Link` and `Breadcrumb.Current`, so a crumb keeps its size and place as you move down the hierarchy.
  - **Unanchored comments:** every comments companion's toolbar has a **+** button that adds a comment on the whole object, not anchored to a span. For an object with no text to select (a drawing), the empty state points to it.
  - **Chat widgets:** a system-generated turn (the lightning row) collapses to its first line behind a disclosure caret at its end, built from the same panel as the tool, summary and fallback widgets. Suggestion and select buttons share one button.
  - **Background tool results:** a result recovered on a later turn renders in the tool panel as "Background result" (or a failed one), not as a raw `<result>` prompt.
- bb2b672: `Card.Text` takes `lines`, and clamped text wraps inside a card row, which otherwise keeps its content to one line. A row of clamped text tops its icon against the first line. A GitHub card's description now shows up to three lines rather than one clipped line.
- 1ef899b: Cut the SQLite writes an agent turn causes by about a third: an indexing pass writes each batch to its snapshot and reverse-reference indexes in one transaction instead of two, and trace messages reach their feed in batches rather than one transaction per message.
- 469e7f7: The contact list lays each contact out from the list item's own parts. The avatar sits in the icon rail, the name beside it with the shared spaces under it, and the identity and its copy button at the row's end. Before, the avatar floated mid-row and the text was pushed to the right. A list item whose icon cell holds an avatar now keeps a gap between the avatar and its text, as an icon has.
- 665261a: The Create Space dialog puts the icon and colour pickers side by side, and its Cancel and Create buttons end at the fields' edge rather than in the gutter. Across forms, a control narrower than its field (a picker button) now starts under its label instead of centring.
- 2e96a73: The `syncPeer` span with EDGE now times a space's whole catch-up: it spans reconnects, ends `synced` or `closed` (never `disconnected`), and records how many connections diverged and dropped (`connections`, `disconnects`) during the catch-up.
- 945092e: Layout and contrast fixes for the new `@dxos/react-ui` components:

  - Forms in a dialog or popover now line up with the host's columns, and a form in a popover takes the popover's surface.
  - Combobox and select triggers placed directly in a form span the form's content column.
  - A panel no longer shifts its body under the header when focus scrolls it.
  - List rows with a description keep their icon and actions on the title's line.
  - A scrolling block in a settings row (such as the debug port log) spans the row instead of collapsing to zero width.
  - The log list scrolls inside its panel, an expanded entry opens beneath its row, a clicked row is ringed as current, rows' checkboxes are optional (`Logger.List checkable`), and the drawer's focus ring is no longer hidden by its panes.
  - Row hover and selection are lower-contrast, and a fieldset's collapse button is a ghost button.
  - The `description` of Project, Task, TaskSet, Milestone, Organization, Issue, PullRequest, Event, Pipeline, Skill, Routine and Script is `Format.Text`, so forms edit it as multi-line text; `Format.Text` is also on the `Format` namespace from `@dxos/echo/Format`.
  - The task set's add-task editor stays at the bottom, below the list.
  - Popovers are unpadded by default (the call site sets the inset; Body and Header keep theirs); a popup's arrow no longer covers its first highlighted row; menu checkbox and radio rows show the action's icon with a trailing check; an inheriting Container whose parent is no grid lays out its own column.
  - `Select.Trigger`'s `fit='options'` is now the boolean `fixed` (the trigger keeps its widest option's width); a selected tab takes the control fill.

- c531b05: - **Settings lists scroll:** the Devices, Invitations and Recovery lists in user settings no longer swallow the mouse wheel; the form scrolls over them.
  - **Prompt bubble width:** a chat prompt's bubble is sized by its own text, so it no longer resizes when the relative timestamp below it changes.
- c7cc480: Indexing passes no longer read feeds that have nothing new: a caught-up feed is answered from memory instead of SQLite, and the two index legs of a pass share one read. Background passes started by trace-feed appends are coalesced to at most one per second, so an agent turn's trace writes no longer keep the database worker busy. `flush` and feed-scoped queries still see trace messages immediately.
- 161f994: Layout fixes for board columns and dialog actions.

  - **Board columns:** every column has the same underlined header, the uncategorized one included. `Board.Column.Header` takes an optional drag handle and keeps its space when there is none. A column's cards scroll in a gutter, so they clear the column's edges.
  - **Dialog actions:** the object-create, import-pull-request and custom-token dialogs put their actions in `Dialog.Footer`, as every other dialog does, rather than in the scrolling body. An empty `Dialog.Footer` now collapses.

- 246ee3c: Add `@dxos/plugin-agent`, an agent that talks to people through any channel, remembers them as ECHO objects, reads every conversation turn into facts, relays messages, and keeps one-time and ongoing ("keep me posted") watches whose updates it writes from the conversation's context. Every subpath of the package is a namespace: `AgentState` and `AgentKnowledge` (each with a `Root` container), one per skill (`ConversationSkill`, `GoalsSkill`, `InterviewSkill`, `ModesSkill`, `NoteTakerSkill`, `RelaySkill`), and one per type and operation set.

  `@dxos/plugin-thread` channel backends can now open direct conversations (`openDirect`), post into threads (`threads.send`), run a connection (`connection.start`/`stop`/`status`), and return a send receipt. New operations `sendToChannel`, `openDirect`, `connectChannel`, `disconnectChannel` and `getChannelStatus` dispatch to them, and the handlers are published as the `ThreadOperationHandlerSet` subpath. The Discord and Slack plugins implement these backends.

  An agent prompt can name its sender: `AgentProcess` accepts `{ prompt, sender?, properties? }` as well as a bare prompt (`AgentInput`, `makeInputMessage`), `AgentService.Session.submitPrompt` and the assistant's request and session take a `sender`, and the model sees a named sender as `[From: <name>]`. `useChatProcessor` and `AiChatProcessor` take a `sender`, and `ChatThread` takes a `userHue`.

  `Agent.loadChat` no longer picks a chat bridged from an external conversation as the agent's primary chat, and finds chats with a child-of filter so it also works on EDGE. `Agent.makeInitialized` accepts a skill ref, and `Skill.makeRef` binds a database skill as-is and any other by registry URI.

  The `ProfileOf` relation moves from `@dxos/plugin-crm` to `@dxos/types` with its typename unchanged, so existing profiles still resolve. `EdgeHttpClient.request` makes an authenticated call to any EDGE route. `pipeline-rdf` exports `DEFAULT_MODEL`. `FormInlineAnnotation` now survives the JSON-schema round trip. A plugin that declares two modules with the same id now fails when it is constructed instead of silently dropping one.

- 8ebe8d6: A popup's arrow opens the focus ring under its base, so the ring outlines a focused menu and its arrow as one shape rather than closing the arrow off.
- 6a7bed4: A ScrollArea contains overscroll only along the axis it scrolls, so a vertical two-finger swipe over a horizontally scrolling area (such as the project timeline's chart) scrolls the panel around it instead of being swallowed.
- c2a300a: - **Shortcut caps:** the shortcuts panel draws modifier keys (⌘ ⌃ ⌥ ⇧ ⏎ ⌫ ⇥) as icons, so every cap's glyph is the same size, and shows letters in lower case. A `control` binding now renders as ⌃ rather than the word.
- 17008f0: Mark the SDK, UI and plugin packages `"sideEffects": false` (or a precise list where a module registers a stylesheet, custom element, devtools formatter or diagnostic), so bundlers drop modules that are re-exported through a barrel but never used.
- 4f8e566: Card layout cleanups. A grid `Card.Root` takes `gutter` (`rail`, `md` or `lg`) to widen its rails; stats cards use `lg`, so their rows sit further in at the same text size. `Card.Row` takes `end`, content centred in the end rail (unlike `trailing`, which reaches back into the content track); stats rows put their controls there, centred, and their units at its start, so values end on one edge. Every stats card header has one layout: the icon in the start rail, the title and optional info as a two-column grid, and the button or menu centred in an end rail that is kept even when empty, so the info ends at the same edge on every card. An icon-only button inside a `Block` no longer adds its own inset, which had pushed it off-centre in the cell. The Surfaces card shows a selected role's surfaces as JSON blocks again (a label row had clipped them to nothing), and the EDGE, Indexer and Sync cards show each space's name or id beside its copy button rather than a bare icon. `Card.Row` takes `span` — `full` across both rails, `end` on through the end rail — in place of hand-written grid-column overrides, and a markdown card's word count now spans the rails as its snippet does, so the two start at the same edge. A parent task's timeline lane carries every descendant's start and finish as nodes, read from the task tree, so its first node is where its sub-tasks' work began even when they are not on one checklist. The project timeline's horizontal scrollbar spans only the chart, not the sticky lane names, via a new `trackStart` on `ScrollArea.Root`. The debug port's session id is a disabled copyable input, as the Space ID is. A form's markdown field (e.g. a task's description) fills its frame and wraps long tokens such as an inline-code URL, so it no longer scrolls sideways with its scrollbar mid-field.
- Updated dependencies [cb1e218]
- Updated dependencies [e99ee70]
- Updated dependencies [1894fc1]
  - @dxos/util@0.13.0
  - @dxos/async@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/blob@0.13.0
  - @dxos/echo-protocol@0.13.0
  - @dxos/debug@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/node-std@0.13.0

## 0.12.0

### Minor Changes

- a92ea18: `ActionMenu` takes a `deferUntilOpen` prop, which renders the trigger alone until its first click
  and builds the menu then, and `actions` may now be a thunk so a menu that is never opened builds
  neither its items nor their labels. A task row uses it for all four of its menus, so a list no
  longer builds a state machine per row for menus nobody opens.
- 6186edc: Fix several surfaces that stayed blank or stale on a cold load because a `Ref`'s `.target` was read without subscribing to it first, a tldraw grid-mode toggle that silently failed to persist, and dozens of invented Tailwind class names that rendered as unstyled text.

  Breaking: `Calendar.Root`'s props (`@dxos/react-ui`) no longer accept `className` — pass `classNames` instead. `@dxos/progress`'s exported `ProgressSnapshot`/`ProgressApi` types are renamed to `Progress.Snapshot`/`Progress.Api`.

- e3ceced: Aggregate queries that declare no `items` no longer load objects into the tab: the host collapses each group to one record carrying its key and aggregate values. When such a query selects by type or timestamp and groups only by `Aggregate.type()`, `Aggregate.updated(unit)` / `Aggregate.created(unit)` and `Aggregate.count()`, the host counts index rows and loads no documents. Time grouping takes `'hour'` (UTC) or `'day'`, with an optional `timeZone` for local days. `Obj.getMeta(object).updatedAt` reads change metadata instead of decoding the head change.
- e2eecf2: Add a `legacyId` option to `Annotation.make` for adopting a pre-existing, non-FQN annotation id without renaming it and risking orphaned persisted state.
- 2800d03: New `Annotation.SetParent` marks a `Ref` field (or an array-of-`Ref` field) as owning its targets: writing a ref into the field, or creating the holder with one, now sets the target's ECHO parent automatically, so the child cascade-deletes and deep-clones with its holder. Nested struct fields and members of a discriminated union field are covered too.

  Types across the repo now declare ownership on the field instead of calling `Obj.setParent` next to every write — `Instructions.text`, `Outline.content`, `Project.{instructions,outline,taskSet,routines}`, `Chat.feed`, `Agent.instructions`, `File.data`, `Channel.backend.config`, `Document.content`, `Mailbox`/`Calendar`/`Search`/`Subscription` feeds and tag indexes, `Routine.{spec.instructions,triggers}`, `Scene.objects`, `Terra.objects`, and `Artifact.variants`. Removing a ref still does not clear the target's parent; call `Obj.setParent(child, undefined)` for that.

- 4ececc6: Projects and chat sessions can be archived. An archived object leaves the navigation tree but stays
  listed in the space's Database section, where its card shows an "Archived" badge and an Unarchive
  action. Types opt in with `ArchivableAnnotation`; the archive state is `ArchivedAnnotation` in the
  object's meta. `Filter.annotation(annotation)` matches entities carrying any meta annotation, and
  `Filter.annotation(annotation, value)` those whose scalar value is equal, in memory and in SQL.
- f82c78f: Files can now be created from bytes uploaded directly to blob storage, without the bytes passing through the caller. `Blob.fromUpload(uploadId)` adopts an upload that a third party has already written to the store over a signed URL, and reports the size and content type the store observed rather than trusting the caller — nothing in the client process ever sees the bytes. Blob backends opt in by implementing `BlobBackend.adoptUpload`; the hosted edge backend does, via the new `BlobTransport.finalizeUpload`. Inline storage rejects the call, since it keeps bytes on the ECHO object itself and has nowhere for an upload to have gone.

  The new `org.dxos.operation.file.createFromUpload` operation exposes this to agents: given an upload id, it validates the media type the service reports and creates the `File` object. It is the third arm alongside `createFromSource`'s `base64` and `http`, and the one that fits a large file on an agent's own disk — a screenshot or a screen recording costs the same few tokens as a short string, where inlining it as a tool argument would mean generating the bytes one token at a time.

- 0fe00c5: Move the `Chat` and `Agent` types to `@dxos/assistant` (`@dxos/assistant/Chat`, `@dxos/assistant/Agent`) and bind the agent process to its `Chat` rather than to a message feed: `AgentService.getSession` now takes the chat, reading the feed and steering instructions from it, and `Harness.getChat` resolves the conversation's chat for session-scoped tools.
- 75971ad: Add plugin management to the CLI. `dx plugin add <url>` fetches a manifest and snapshots it and the bundle under `plugins/<id>/`, so the install is self-describing on disk and needs no network afterwards; `add --dev <path>` reads a directory in place, falling back to its `dx.config.ts` when there is no built manifest, and may override a builtin of the same id. Installing asks for confirmation before any third-party code is evaluated — the plugin runs with the CLI's identity and `dx mcp serve` exposes its operations to agents — and non-interactive callers must pass `--yes`. Both enable by default (`--no-enable` stops at install) and print the resolved plugin id; `remove` deletes a snapshot or forgets a linked directory. Installed plugins register from metadata cached at install time, so a plugin's code is imported only once something enables it, and one that fails to import is reported by `dx plugin list` instead of failing every command. `dx plugin list` now reports `installed`, `enabled`, `core` and the plugin's source as separate fields rather than one collapsed status, with `--enabled` to filter; `enable`/`disable` are idempotent and fail with actionable messages. Hosts can supply their own core plugin set through `PluginManager`'s new `core` option instead of inheriting every `system`-tagged plugin, which is how telemetry, connectors and routines became disableable in the CLI; its demo plugins are no longer enabled by default. A profile whose enabled list is empty is no longer re-seeded with the defaults. A plugin installed from a URL has its `@dxos/*` imports served from the host's own modules, so it shares the CLI's instance of ECHO's schema registry and the capability system rather than loading its own copy; the shared-package list is exported as `@dxos/app-framework/SharedPackages`.
- 6ef35a6: `Annotation.SetParent` takes options: `set()` makes a field its targets' parent, and `set({ override: false })` claims only targets that have no parent yet, so an object can be listed in several places while one of them owns it. An outgoing reference traversal now returns each array's targets in array order. Collections and project artifacts use this: an object created in a project is filed only there, and a collection that merely lists an object offers Show original and Remove instead of Delete. Breaking: replace `Annotation.SetParent.set(true)` with `Annotation.SetParent.set()`.
- d17d75a: `Ref.loadAll(refs, options?)` loads the targets of a ref array in order. It drops missing targets and, unless `{ deleted: 'include' }` is passed, deleted ones. It replaces `Ref.Array.loadAll`, which rejected when any target was deleted. `Obj.atomReactive(refs, options?)` is its reactive counterpart: it reads loaded targets synchronously, adds the rest as they load, and drops a target once it is deleted. The navtree's collection rows now come from the collection's `objects` array through `Obj.atomReactive` instead of a live query, so a document dragged between collections leaves the old one in the same update that adds it to the new one.
- ea11703: Expose plugin and operation introspection on `globalThis.composer`: `plugins()` lists registered plugins with core/enabled/active state, `operations(pluginId?)` enumerates operations without loading their handlers, and `invoke(key, input)` runs one. Also types the `composer` namespace, replacing the untyped global.
- 9baf25f: Objects can declare a `meta.convergenceKey` — a caller-supplied domain identity, unique within a space — so that state initialized independently by several peers converges on one object instead of accumulating duplicates. Assign it inside an update callback (`Entity.update(x, (x) => { Entity.getMeta(x).convergenceKey = '…' })`); there is no other new API. Duplicates sharing a key are merged automatically in the worker as they replicate in: the smallest-id object survives with each field taken from the smallest-id duplicate that defines it, the others become redirects (`system.mergedInto`) that references still resolve through, later edits to a merged-away copy are folded into the survivor, and references to the losers are repointed at the survivor via the reverse-reference index. Convergence is eventual — a query racing a merge can briefly return both copies — and merging applies to objects only, not relations or types.
- 6f4a887: Resolving a reference whose target has been deleted now yields nothing by default, matching how queries already treat deleted objects; a ref array still stores its dangling entries. `ref.load`, `ref.tryLoad`, `Database.load`, `Obj.atom` and `useObject` each take `{ deleted: 'include' }` to resolve a tombstoned target instead, and a reference carrying an inlined target applies the same rule rather than returning a deleted object indefinitely. Adds `Filter.entity(entity)`, which selects by an entity's id while keeping its type for the rest of the query chain.
- 1aabb03: Add `EdgeHttpClient.getIndexerHeads`, which returns the heads of every document as last indexed by EDGE, and expose `getDocumentHeads` on `EchoDatabase`. The devtools overview gains an Indexer card that compares each space's local document heads against the EDGE indexer's.
- 731b264: A host that cannot produce a requested document now reports it, instead of leaving the load waiting: the document's handle settles `unavailable` and `whenReady()` rejects with `DocumentUnavailableError`. Opening a space whose root document is missing on the data plane therefore fails at once, naming the space and the root, rather than expiring against the caller's timeout; an object whose document is missing reads as unavailable rather than retrying forever, and recovers on its own — becoming readable, with its subscribers woken — if replication delivers the bytes later.
- a69d861: Removed `Ref.byAnnotation` and the `ReferenceConstraint` annotation. The API was never announced and had no call sites: annotations do not participate in the type system, so it produced the same TypeScript type as `Ref.Ref(Obj.Unknown)`, and its check is synchronous, so it could only inspect a target already resident — an unresolved reference passed regardless. Use `Ref.Ref(Obj.Unknown)` and check the target in the handler after loading it.
- 07565c8: Remove the duplicate clone and version APIs from `@dxos/echo-client`. The deprecated `clone` / `CloneOptions` are gone — use `Obj.clone(obj, { retainId, deep })`, whose `deep: 'all'` clones a referenced graph while preserving the references between the clones. `getVersion` and `ObjectVersion` are gone too — use `Obj.version(obj)`, which returns an `Obj.Version` carrying `automergeHeads`, and compare with `Obj.compareVersions` rather than by structural equality.

  Filter evaluation over a live entity, a raw Automerge document, and the `ObjectJSON` form now shares one AST walk (`makeFilterMatcher` in `@dxos/echo/internal`), so the three matchers can no longer drift. A filter property whose key starts with `@` addresses an annotation rather than data and is now ignored uniformly, and object meta is read only when a filter actually constrains it.

- 5fcd238: In-memory ECHO objects and relations now implement Effect's `Hash` and `Equal` traits, keyed by entity `id`. `Hash.hash(obj)` is the hash of the object's `id` — cheap, and stable across mutation — instead of a structural digest of the object's contents, so an entity used as a hash-map key (notably `Atom.family`, behind `Obj.atom`) is keyed by identity as documented.

  This changes `Equal.equals` for in-memory entities: two entities are equal if and only if they share an `id`. Two structurally identical objects with different ids no longer compare equal. Nested records are not entities and fall back to reference identity — including one whose schema gives it an application-level `id` field — so structurally identical sub-records of different objects no longer compare equal either. Database-backed objects are unaffected; they are already marked for reference equality.

  Since an entity has exactly one live proxy, id and reference identity coincide in normal use; the traits differ from reference identity only if that invariant is violated, in which case both proxies now resolve to a single hash-map entry.

- 5e8878c: Feed objects are now released when nothing holds them, and `Database.stats()` reports what is resident. `FeedHandle` kept every object it had ever hydrated in a strong identity map, so reading a large feed made it resident for the life of the handle even after the caller dropped every reference; the map is now keyed weakly, and the last subscription snapshot is released when the final subscriber unsubscribes. Objects with unflushed local changes are still held strongly — collecting one would lose the write — so residency tracks the working set and pending writes rather than read history. Entity identity is unchanged while a caller holds an object; an object dropped and re-read is a fresh instance, as it already was for one never read. Alongside this, `stats()` gains a `loaded` field splitting in-memory residency by realm: `loaded.client` (repo-proxy document handles, entity-manager object cores, cached feed handles and their resident feed objects, runtime registry entries) and `loaded.host` (cached automerge handles for the space and host-wide, plus active reactive queries), so a footprint can be attributed to a cache rather than guessed at. Breaking for anyone constructing a `DatabaseStats` value directly — `loaded` is required.
- 6409948: A space no longer loads every linked document into the client on open; documents load when a query or reference asks for them. `QueryResult.sources` lists each source serving the query with its state (`pending`, `ready` or `failed`). While the index is `pending`, `results`, `runSync()` and `runSyncEntries()` hold only what the client has loaded, including objects created or updated locally. `subscribe(cb, { fire: true })` defers an empty initial event until no source is `pending`. On the host, a document subscribed by a client is no longer kept loaded for the life of the subscription, so idle documents are evicted under the host's residency policy, and pending client writes are sent when the page hides.
- 792c756: Add `Obj.getChanges(obj, { property? })`, which reads an object's Automerge edit history as `Change.Change<T>` records carrying each change's time, actor and heads plus the object (or property) value before and after it.
- 497caab: Report every write to a space as a product event, however it happened, with whether it was a person's action. ECHO emits vendor-neutral events on a new `trace.events` channel in `@dxos/tracing` for adds and removes of objects and relations, persisted types, and feed appends, named by `Database.TraceEvents`. Each carries an origin: `user` for a person's own action, `system` for everything else (agents, syncs and imports, seeding, automation), or `unknown` when nothing attributed the write, so unattributed call sites stay visible. The origin is passed with the new `origin` write option or provided once as `Database.Origin`, and replaces the `track` add option. Operations the app framework's invoker runs are attributed to the `user`, trigger runs and operations in an agent's conversation to the `system`, and each process passes its origin to the operations it invokes. The new `ObservabilityProvider.ObjectEvents` data provider reports every write as `space.object.add`, `space.object.remove`, `space.relation.add`, `space.relation.remove`, `space.type.add` or `space.feed.append`, with the `origin` as a property.
- 1cf6347: Adds a second query executor that evaluates a query inside SQLite, off by default. The host compiles the query plan into one statement over the index tables (`objectMeta`, `objectSnapshot`, `reverseRef`, `ftsIndex`) and loads no Automerge document to answer it. Select it with `runtime.client.queryExecutor: SQL` in config, `EchoHost({ queryExecutor: 'sql' })`, or `DX_ECHO_QUERY_EXECUTOR=sql`. The in-memory executor remains the default.

  **Ordering by a string property changed on both executors.** It now compares by code unit — SQLite's `BINARY` collation — where it previously used `localeCompare`, so `['apple', 'Banana']` orders as `['Banana', 'apple']`. This affects the default in-memory path too, not only the new one: the two executors have to agree, because under `orderBy(...).limit(n)` the collation decides which rows are returned, not merely their order. `max`/`min` aggregates over strings follow the same rule.

  Three query shapes always take the in-memory path, whatever the setting, because compiling them would need to read the store before the statement exists: a filter reading `@meta` (foreign keys, a registry key or version, tags), a `metaVersion` semver range, and a `timestamp` day group in a named time zone.

  Storage, written on the existing indexing pass whichever executor is selected. `objectMeta` gains `parentId`/`sourceId`/`targetId`, backfilled for existing rows by a migration; `reverseRef` gains `propPathNormalized` and re-presents its rows once after upgrade to fill it. SQLite 3.45 or newer is now required, and asserted when the index opens.

  Other deliberate differences under `sql`: `gt`/`gte`/`lt`/`lte`/`Filter.between` do not coerce across types, so a number property never matches a string operand. The client working-set executor's natural order and `child-of` depth (now 10) were aligned with the host, which affects both paths.

- 0cde959: Reading a property on an ECHO object is roughly an order of magnitude cheaper. A record now carries its
  current values as own properties, so a read is served by the engine rather than by a proxy trap:
  automerge-backed reads fall from ~1.7 µs to ~25 ns, unpersisted and feed-backed reads from ~290 ns to the
  same, and the cost no longer depends on how many fields the object has. A change arriving from elsewhere
  is cheaper to apply too: only the values it actually moved are rebuilt, so a `Ref` on a field the change
  did not touch stays the same instance instead of being replaced on every edit to the object.

  **Breaking:** an `Obj.update` or `Type.update` callback must mutate through its parameter. Writability now
  travels with the reference rather than with the callback's duration, so the object named outside stays
  read-only for the whole of it and `Obj.update(obj, () => { obj.x = 1 })` throws where it previously
  succeeded — write `Obj.update(obj, (obj) => { obj.x = 1 })`. The same applies to a reference captured
  before the callback, and to the path-based helpers, which must be passed the parameter:
  `Obj.update(obj, (obj) => Text.update(obj, 'name', 'x'))`. `@dxos/graph`'s `GraphChangeFunction` follows:
  it now receives the writable mirror and must invoke its callback with it. Enforced at runtime, and by the
  `consistent-update-param` lint rule, which is now an error.

  Two long-standing defects go with it. An array reached through an assigned record or nested inside an
  assigned array was neither gated nor reactive — it could be mutated outside `Obj.update` and notified
  nobody; arrays are now reactive at every depth. And a live object's internal symbols no longer appear in
  `Reflect.ownKeys`, so structurally hashing or deep-comparing one no longer dies reading
  `Function.prototype.caller`. `Object.keys`, spread, `JSON.stringify` and object identity are unchanged.

- e094f74: In-memory entity matching now evaluates `Filter.text`: every whitespace-separated term must appear (case-insensitive) in the entity's serialized string values, including meta keys. This reaches registry queries, `Filter.toPredicate`, and registry entities inside scoped database queries; the index-backed document paths are unchanged, and vector search remains index-only.
- 915db6a: An edge-hosted agent session can complete a turn, call a tool, and wake itself.

  **Breaking:** `AgentService.layer` now _requires_ `RemoteProcessManager` rather than reading it
  optionally. A `LayerSpec` stack never has a tag its spec does not require in context, so the
  optional read always came back empty and every `location: 'edge'` session failed with "no
  RemoteProcessManager is available" while the app had materialised one all along. Hosts without EDGE
  satisfy it with `RemoteProcessManager.layerNoop`.

  Also:

  - `EdgeProcessManager.fromClient` supplies the full process-control surface; it was cancel-only,
    deferring to a `forSpace` that exists nowhere, so the manager an app builds lacked `spawn`/`list`.
  - A `Process` definition declares the schemas its data model needs (`Process.types`), which the host
    registers with the process's database. Without them a typed feed query inside a hosted process
    matches nothing, so an agent appended a prompt and read its own queue back empty.
  - A fresh agent no longer completes on its first empty-queue wake. `onSpawn` discards what it
    inherits, so a new process always starts empty; treating that as "work drained" ended the agent
    moments after spawn and dropped the prompt it was spawned for.
  - Reads that follow the process's own writes no longer depend on the eventually-consistent space
    index catching up first. A hosted feed read is served by that index, so an agent's own append
    could read back empty and nothing would look again. Queued prompts re-arm a short alarm while a
    write is unread (staying resident rather than completing if it never lands), a handled message is
    suppressed durably by id so a stale index cannot redeliver it, and a self-scheduled alarm is armed
    from the record just written instead of from a read of it — without which a wake was silently
    never scheduled.
  - A completion decision no longer counts tool results already reported, which hung a turn on work
    that was in fact done, and a prompt submitted to a finished session resubmits rather than landing
    on a dead handle.

- a3b6ef0: Migrate the entire monorepo from Effect 3 to Effect 4 (`effect@4.0.0-rc.108`). **This is a breaking change**, carried as a minor because the fixed publish group is pre-1.0.

  Every `@dxos` package now builds against the consolidated `effect` package — `@effect/platform`, `@effect/rpc`, `@effect/cli`, `@effect/sql-*`, `@effect/ai` and `@effect/printer` usages moved to their `effect/unstable/*` counterparts (or were vendored where v4 ships no counterpart). Consumers embedding `@dxos` packages must be on the Effect 4 line: v3 and v4 cannot coexist in one bundle.

  Consumer-visible API consequences include: schemas are values rather than extensible classes (statics such as `SpaceId.random` are merged onto the schema value), `Schema`-derived types follow v4 shapes (`Codec`, checks instead of refinement nodes, string annotation keys), and `Either`-based results became `Result`.

  The AI tool surface changed with it. An `Operation` now projects to a **dynamic** tool carrying the JSON Schema shown to the model, because v4 describes an Effect-schema tool through the provider's structured-output codec while validating the model's arguments against the untransformed schema — a record was advertised as an array of `[key, value]` pairs but validated as an object, and an optional key was advertised nullable-and-required but validated as absent-or-`T`, so a compliant model was always rejected. Tool arguments are decoded at the execution boundary instead, which is also where a ref supplied as a URI string becomes a `Ref`. Alongside it, an open record (`Schema.Record(String, Any)`) now serializes with an explicit `additionalProperties: true`: v4 omits the keyword when the value type is unconstrained, which made a persisted schema round-trip back as a closed struct that accepted no keys.

- 4c55b5d: Move Effect from 4.0.0-rc.117 to the 4.0.0 stable release. **Breaking:** the `effect` peer
  dependency is now 4.0.0, which drops the `effect/unstable/` prefix, so imports of those modules move
  too: `effect/unstable/http/HttpClient` becomes `effect/http/HttpClient`, and
  `effect/unstable/httpapi` becomes `effect/http-api`. Generated JSON Schema now states a string
  `minLength` in code points, so `isMinLength(n)` exports as `minLength: ceil(n / 2)`.
- b02fe16: Rebuilt `@dxos/graph` on Effect's `Graph` module and split the generic expansion engine out of the app graph builder.

  `GraphModel` is now a long-lived Effect `MutableGraph` with granular per-node and per-edge atom views, `batch()` for single-notification mutation groups, incremental adjacency, `release(ids)` for unloading a subgraph outright (distinct from tombstoning `removeNode`), and opt-in `retainAtoms` that keeps each node's atom mounted for the life of the node. `ReadonlyGraphModel` and `ReactiveGraphModel` merge into `AbstractGraphModel`; constructors take an options bag.

  `@dxos/graph/GraphBuilder` owns the extension registry, connector subscriptions, id qualification, ordering and dirty-flush over a `Store` port, with `ModelGraphBuilder` as the default specialization; `@dxos/app-graph`'s `AppGraphBuilder` specializes the same engine with app nodes, actions and URL bindings (`BuilderExtension.url` is now the generic `meta`). Node-id path helpers move to `@dxos/graph/GraphNode`. The app-graph namespaces are renamed to `AppGraph`/`AppGraphBuilder`/`AppGraphNode` and published as subpaths under those names; the old `NodeMatcher` splits, with the generic combinators in `@dxos/graph/GraphNodeMatcher` and the ECHO-aware ones in `@dxos/app-toolkit/AppNodeMatcher`. Writes read the model directly instead of atoms (a mid-flush atom read returns pre-flush state), flushes coalesce through `GraphModel.batch` rather than `Atom.batch` (whose deferred rebuild strands invalidations raised after its rebuild pass), and expansion, updates and removal are measured faster than before the rebuild across the board.

- 8fb29b3: Feed readers now recognise blocks by the id and position each store stamps into an object's `@meta`, instead of hashing object content. A re-read of an object that has not changed no longer decodes or hashes it. `subscribeFeed` now sends the whole feed once, then only new blocks and position changes. Breaking for `FeedService` implementers: `insertIntoFeed` now returns `InsertIntoFeedResponse`, with the id of each written block when the store stamps them.
- 6af130f: Feed queries can now resume from a cursor: `Filter.feedCursor({ begin, end })` selects the items
  inside a cursor range, and the bounds are pushed into the index scan, so a reader pays for what is
  new rather than for the whole feed. Combine it with `limit()` for a bounded page. The position a feed
  item carries is exposed as the typed `Feed.Cursor`, read with `Feed.getCursor`, starting at the
  `Feed.START` sentinel, and stored on a reader with `Feed.CursorAnnotation`. The trigger dispatcher
  uses all of it, and its feed and subscription triggers are now woken by their data instead of being
  re-scanned in full on every poll tick — only timer triggers still need the wall clock.
- 0264069: Feed sync learns a server-initiated `FeedAdvanced` position hint, so a remote write reaches the client without waiting for the poll interval. The hint carries no blocks — the client re-pulls through the existing cursor path — so a dropped hint costs latency rather than correctness. Clients announce namespace-wide subscriptions on connect and relax their full poll from 5s to a 30s reconcile only once the server answers the handshake, leaving behaviour against an older EDGE unchanged.
- 2922d36: Feed sync now detects that the server was replaced or its storage wiped, and re-syncs the affected
  namespace from scratch instead of stalling on positions that no longer exist.

  A position authority reports its store token on query and append responses, clients remember it in
  `sync_state` alongside their pull progress, and every query request echoes it back as
  `expectedServerToken` — a server that does not recognise the token ignores `position` and serves the
  namespace from the start, so recovery costs no extra round-trip. On a mismatch the client drops the
  global position from every block of that space/namespace, restarts progress under the new token, and
  re-pushes; blocks are de-duplicated by `(actorId, sequence)`, so nothing is lost or duplicated.

  Pull progress written before this release carries no token, and its server may already have been
  replaced, so the first token such a client observes triggers the same reset rather than being
  adopted — one extra pull per space/namespace, once, in exchange for not silently skipping every
  block below the stale position. Progress with nothing pulled yet just records the token.

  All protocol fields are optional: older clients keep working against a new server (their `position`
  is honoured verbatim), and a new client against an older server behaves exactly as before.

- 9ae0e5f: `Filter.changes(targets?)` selects Automerge changes instead of objects. Each result is a frozen `Change.Change` record (`key`, `source`, `time`, `actor`, `seq`, `ops`), not an entity. A space-wide query must aggregate with `Aggregate.time('time', …)`, `Aggregate.group('source')`, `Aggregate.count()` and `Aggregate.sum('ops')`. The host answers those from hourly buckets it keeps per document, which survive garbage collection. With targets, any shape works, including a plain ordered history: the host replays the documents holding those entities. Two new aggregates work on any type, and the SQL executor compiles both: `Aggregate.sum(property)` and `Aggregate.time(property, unit)`. Change queries always run on their own executor, since changes are not stored in SQLite. **Breaking:** the `timeZone` option is removed from `Aggregate.updated` and `Aggregate.created`; every hour and day group is UTC. To show local days, group by `'hour'` and roll the hours into days in the caller, as the space heatmap now does. `Query.AggregateResult` is renamed to `Query.RecordResult`. The space home heatmap now counts every change on the day it was made, so objects edited on several days, or since deleted, show on each of those days.
- 7d000b9: Added `Filter.hasParent(boolean)` for selecting objects by parent presence (indexed, reactive to `Obj.setParent`). Breaking: the `Chat.CompanionTo` relation is removed — companion and agent chats are now linked to their subject by the ECHO parent edge (`Obj.setParent`), and the standalone-chats query selects unparented chats directly.

  Companion chats are linked via `Chat.CompanionChatAnnotation` (refs stored on the subject object) plus the parent edge — `Chat.linkCompanion`; `Obj.setParent` now warns when the parent holds no ref to the child (to become an invariant). The `Err` module is renamed to `Error` (`@dxos/echo/Error`).

- 4c107a2: Support combining a full-text search filter with type filters via `Filter.and` — the query planner pushes the type scope down into the FTS index instead of rejecting the query as too complex. The search plugin now scopes full-text results to user-visible types (the same set the nav tree's Database section lists, plus collections), so search no longer surfaces internal objects such as views, stored schemas, or relation rows, and each result takes its icon from the type's annotation like the nav tree and cards do. Mailbox search stays scoped to the active tag view when combining free text with tag terms. Search is now a system plugin, always enabled rather than opt-in under Labs.
- b9d72bb: Reclaim garbage-collected ECHO documents on every peer, and collect objects that were only transitively deleted. `db.runGarbageCollection()` now also sweeps children of deleted parents and relations with a deleted endpoint — objects that query as deleted without carrying a `deleted` flag of their own — and wipes each document's subduction records, which hold most of its bytes. Documents that leave a space directory are wiped locally as the unlink replicates, so one explicit collection frees disk everywhere. Adds `db.retainObjects(keep)`, which replaces the set of objects the space directory tracks by diffing the retained ids against the directory's own maps — clearing a space is now one root change plus a collection, rather than a query over its contents and a soft delete per object. `SpaceOperation.RemoveAllObjects` is built on it and no longer offers undo. Adds `SpaceOperation.CollectGarbage`.
- eeff74c: The pull request review composer now floats at the diff line it addresses instead of rendering as a
  band under the header, so a line comment is written against the code it is about.

  `diffBlocks`' `onLineComment` callback receives the line's comment button as a second argument,
  giving a consumer an element to position UI at; existing callbacks that ignore it are unaffected.

- 3e9a10f: Fix defects found by driving the mailbox against real data.

  - `plugin-inbox`: a conversation tile's overflow menu now offers Archive. It never had one — a threaded
    mailbox renders only conversation tiles, so the entry built by the single-message tile was
    unreachable. Both tiles now share one `buildTileMenuItems`, covered by unit tests.
  - `plugin-inbox`: a message whose sender carries neither name nor address no longer collapses the date
    to the start of its row, and a sender with no display name falls back to its address.
  - `react-ui-card`: `ContactAvatar` centres on the line of text it belongs to. `dx-avatar` is
    `display: contents` and its frame is `inline-flex`, so in a block wrapper the frame sat on the text
    baseline and the line box added descender space beneath it.
  - `react-ui-form`: nested groups in a `settings`-variant form regain the gap between their sub-fields;
    `FormFieldSetContainer` resolved its styles once at module scope and so always used the `default`
    variant.
  - `echo`: `Query.all` gains a typed overload, so a union of same-typed queries stays assignable where
    its arms were rather than widening to `Query.Any`.
  - `plugin-inbox`: a message with no `threadId` (a draft, transcription or assistant-authored message)
    now reaches the mailbox list. The whole-thread semi-join is unioned with the direct matches, since
    `threadId IN (…)` can never admit a threadless row.
  - `react-ui-components`: `QueryEditor` gains `onFilterChange`, handing back the parsed query it was
    already building for its own decorations — `plugin-inbox` and `plugin-explorer` each ran a second
    `QueryBuilder` over the same text, so the DSL was parsed twice per keystroke. Supplying the callback
    is what opts into parsing, so a caller that only wants the text pays nothing. A tag decorates from
    the `#` keystroke and only becomes atomic once a space terminates it (it was unconditionally atomic,
    which swallowed keystrokes mid-label), bracket matching is off so an object literal's braces no
    longer take a background wash while focused, and typenames complete as you type rather than only on
    Ctrl-Space.
  - `plugin-deck`: the leading breadcrumb label no longer shifts as a trail appears or disappears.

- 8ea2bf9: Render a task set as the sub-task tree it stores, restructurable by dragging a row's handle or with `Alt`+arrow. `TaskList` gains `hierarchical`, `onTaskMove` and controlled `collapsed` state; `Listbox.Item` accepts `onKeyDown`; and the `MoveTask` operation takes an optional `parentTask` so a drop re-parents and repositions in one mutation.
- 0132aab: Arrow keys move between listbox rows again when a row carries its own controls (a task row's status toggle no longer swallows the keypress), a textarea's text is inset like an input's rather than sitting against its border, and a toolbar's density now reaches the controls inside it instead of leaving them at the default size. Markdown edited in place wraps, shows a caret against a dark surface, and takes Tab straight into the text. **Breaking:** `TaskList.Create` is now `TaskList.Edit` — it edits the selected task and creates one only when nothing is selected.
- b600f72: Remove LevelDB and the `@dxos/kv-store` package. Automerge document storage, heads, and the query index are now backed exclusively by SQLite. Profile export/import no longer reads or writes a LevelDB store — legacy `KEY_VALUE` archive entries are skipped on import.
- 9636ce1: The MCP server can serve a `runScript` tool: an agent writes one Effect program (the body of an
  `Effect.gen`) that calls `invoke`, `queryOperations` and `loadSkill` — through the same skill gate
  and space rules as the tools, failing with the same typed `ToolFailure` — instead of one
  `invokeOperation` round trip per object. The script presents the skill tokens it was given
  (`skillTokens`) and those its own `loadSkill` returns. A host opts in with the `script` option of
  `McpServer.layer`/`toolsLayer`, choosing an in-process sandbox or a Worker Loader isolate
  (`isolateScriptSandbox`); `dx mcp serve --code-mode` turns it on locally.
- 2e5e188: MCP servers added from the assistant's chat options are now connected on every agent turn, locally and on EDGE; they previously never reached the agent. Servers that need auth take an API key (stored as an `AccessToken`) or an OAuth sign-in (MCP authorization with dynamic client registration and PKCE, via the new `@dxos/mcp-client` `McpOAuth`), and credentials are only sent over HTTPS or to a loopback address. The options panel shows each server's connection status with a Sign in action, and MCP connections are closed after each turn instead of accumulating until a browser stalls. Breaking: the `McpServer` ECHO type moved from `@dxos/assistant-toolkit` to `@dxos/compute/McpServer` (the embedded spec struct is now `McpServer.Spec`), `McpToolkit.make` requires a `Scope` and closes its client with it, `AiSession` takes `mcpServers` as `McpToolkit.Options[]`, and `AgentService.layer`'s unused `getMcpServers` option is removed.
- ca34a80: Added `Migration.defineRename({ from, to })` for migrating references to a renamed named entity (e.g. an operation key). Applying it rewrites the `dxn:` references held in the space's object data, preserving each reference's version suffix; a reference that already reads correctly is not written, so a re-run — or a peer that already replicated the result — is a no-op. Queue and feed contents are not indexed for reverse lookup and are not migrated.

  Migration definitions now carry `Migration.TypeId` and a `kind` discriminant: `Migration.ObjectMigration` (from `Migration.define`) and `Migration.RenameMigration` (from `Migration.defineRename`) both extend the `Migration.Migration` base, narrowed with `Migration.isObjectMigration` / `Migration.isRenameMigration`; `Migration.isMigration` guards an unknown value. `EchoDatabase.runMigrations` accepts both kinds and rejects an unrecognized one before applying any of the batch.

  `Query.select(Filter.key(dxn)).referencedBy()` now finds the objects referencing a named entity. The reverse-reference index covers `dxn:` targets — previously it indexed only `echo:` entity ids — keyed by the unversioned NSID, so one lookup finds every version of a name; existing databases re-index the reverse-reference table once on open to pick up the newly covered references. The planner collapses that construct to a single index lookup, because a named entity is never in the graph and so can never be selected as a traversal anchor. A version-constrained `Filter.key(dxn, { version })` anchor keeps its existing composed meaning, since the index cannot honour a semver range.

- b00ee72: Objects now have a **mnemonic**: the last 6 characters of their id, uppercased — short enough for a person to read out or type, and stable for the life of the object.

  - `Obj.getMnemonic(obj)` returns it; `EntityId.getMnemonic` / `normalizeMnemonic` / `isValidMnemonic` back it in `@dxos/keys`.
  - `Filter.mnemonic(str)` queries by it (case-insensitive input). It is a new `mnemonic` filter AST node, evaluated as a local predicate over a wildcard select, and composes with `Filter.and` / `Filter.not` like any other filter.
  - The task list renders each task's mnemonic in monospace ahead of its title.

- 4804da0: `Aggregate.group` now accepts a `coalesce` chain (`Aggregate.group({ coalesce: ['threadId', 'id'] })`), keying each group on the first property holding a scalar value, with `id` resolving to the object's entity id. Breaking: the `group` aggregate's query-AST field is now `properties` (a fallback chain) instead of `property`.
- 2a41efd: Let a planning agent ask the user a question and resume on the answer.

  An agent working a checklist had two options when it hit something it could not decide: guess, or
  stop. `ask-question` is the third. It takes the exact title of a checklist task, files a durable
  `Question` on that task as an artifact, and moves the task to `blocked` — so the checklist says what
  is waiting and on whom, rather than showing work that nothing is advancing. The question may carry
  suggested answers; the surface that renders it always offers a free-form field besides them, since
  the point of asking is that the asker did not know.

  Answering records the answer on the object and sends the conversation a synthetic prompt naming the
  question, which the agent reads back with `get-objects` before continuing. The answer is not quoted
  into that prompt: it lives on the object, so the agent sees whatever the reader actually chose,
  including a later edit. The task is left `blocked` for the agent to clear — only it knows whether
  the answer unblocked anything.

  `question.asked` and `question.answered` join the trace alongside the status change, so the stretch
  a task spent waiting on a person is visible on the session timeline.

- 142ba02: Sync plugin settings and the plugin set through the settings space, so they follow the identity across devices. Settings are shared by default; a plugin's settings panel can be switched to this device only from its header, and the plugin registry offers a matching switch for using a different plugin set on one device.
- 1482a3f: Agents and other processes can now run on EDGE: `AgentService.getSession` takes `location: 'edge'` to spawn a conversation that outlives the client, and `RemoteProcessManager` carries the control surface that drives one (spawn by process key, list, status, input, terminate, cursor-based output/trace reads, RPC). `Process.Monitor.list(filter)` reports processes across local and remote runtimes, so a caller can find its own process without holding a handle.
- 2513a52: Remove the classical Automerge edge replicator. Subduction is now the only edge transport: `EchoEdgeReplicator`, the `runtime.client.edgeFeatures.echoReplicator` config flag, the `EdgeService.AUTOMERGE_REPLICATOR` service id, and the bundle `import`/`export` HTTP surface (`EdgeHttpClient.importBundle`/`exportBundle`) are gone, along with the `EdgeHttpClient.createSpace` endpoint the replicator backed. A client that set `echoReplicator: true` must set `subductionReplicator: true` instead.
- 17ed864: Remove the `query-lite` DSL mirror and the QuickJS query sandbox.

  `@dxos/echo-query` no longer exports `./sandbox` (`QuerySandbox`) or the `./api.d.ts` subpath, and
  `@dxos/echo` no longer re-exports the `Query.ProjectionTypeId` brand type. Nothing in the workspace
  consumed these outside of a storybook: the DSL editors used across Composer parse queries with
  `QueryBuilder` from the package's main entry point, which is unchanged. Removing the mirror also
  drops the requirement that every new query feature be reimplemented in a parallel DSL.

- f4c2702: Routines are standalone unless an object owns them. Being triggered by an object is not ownership, so the per-object routines companion is gone: it listed whatever the four-hop `connectedRoutinesQuery` join reached, which is not the same set as "routines that change this object", and it missed changes made any other way. Auditability moves to history and change attribution.

  `Project` (`0.5.0`) regains `routines` — an ordered `Ref(Routine)[]` set alongside the routine's parent edge by the new `Project.addRoutine`, so a project's starter routines cascade-delete with it. Templates in plugin-projects, plugin-crm and plugin-brain now file their starter routine into the array instead of persisting it on its own. Magazine gets the same treatment in follow-up work.

  An object with a parent no longer appears in a top-level type section: `TypeSection.sectionQuery` (the new default) filters `Filter.hasParent(false)`, so an owned object is reached through its owner rather than listed beside it. This generalizes the per-section filter the Chats section already carried, and it applies to a project's routines and chats alike.

  Routine templates (`RoutineCapabilities.Template`) are all global. `appliesTo` is removed; a template that needs an object declares an `inputSchema` which the create panel collects as a form before scaffolding (Analyze Mailbox and CRM ask for a mailbox, Curate Magazine for a magazine), and a template that cannot stand on its own — the connector's Sync, which only its own flow can supply a subject for — sets `hidden` and is reachable by id alone. The `ProjectArticle` toolbar drops its Routines button along with the companion it opened.

  Two fixes fall out of the same area. A type section built without a `sectionUrlKey` used to put a placeholder string in its node's `data`, which made the navtree treat the section header as openable and put up an empty plank; it is now `null`, matching `AppNode.makeSection`. And `Form.Actions` accepts `submitLabel`/`submitIcon`, so a form that is a step rather than the commit can say what it does — the routine create panel's input step now reads "Continue".

  `Filter.type` matches the versioned type exactly and no migration is provided, so projects written at `0.4.0` are not carried forward.

- 9a3f01e: `Hypergraph.Service` is the cross-space counterpart to `Database.Service`: query every space, or
  reach one by id. `Hypergraph.withDatabase(spaceId)` narrows it back to a `Database.Service`,
  failing with `SpaceNotFoundError` when the graph holds no such space. Declaring the database is
  what marks an operation as acting on one space, so work that must _find_ its space — rather than be
  told it — declares the graph instead.

  `RemoteSession` gains `summary` (one sentence from the agent, distinct from `lastMessage`) and
  `isStale`/`STALE_AFTER_MS` for readers that need to know when `state` stopped describing a session.

  `RecordSession` places itself: it looks a session up across spaces by its harness id, updates it
  wherever it lives, and when it is unregistered and no space was named it writes nothing and returns
  the exact call to retry with. A successful report also answers with the open tasks the session is
  assigned, so a heartbeat doubles as a reminder of what the session is for.

  A task assigned to an agent now renders as the harness that owns it rather than a generic "agent",
  with a hover card showing the session's state, checkout and last message.

  A cross-space query (`from('all-accessible-spaces')`) now names every space the graph holds rather
  than carrying an empty scope: the index host answers a space-less query with nothing, so such a
  query used to return only what some earlier space-scoped read had already pulled into the working
  set — a space nobody had read from in the process contributed no results at all, silently.

- ea11703: Add an agent debug port to the devtools hook (`dxos.debugPort`) that evaluates snippets delivered by a loopback server, and surface start/stop plus the session id in the Debug plugin's settings. Off by default, activated only by an explicit gesture, and never persisted.
- fa82aef: Evaluate queries in SQLite by default. Filtering, ordering, limits, deletion-state resolution and reference traversal now run inside one compiled statement instead of loading every candidate document into JavaScript, which removes the per-candidate document loads from the read path. Set `runtime.client.queryExecutor: MEMORY` (or `DX_ECHO_QUERY_EXECUTOR=memory`) to restore the previous in-memory evaluation.

  Ordering is unchanged from the previous release: both paths compare strings by code unit. Query shapes the compiler declines still fall back to in-memory evaluation per query, so results do not depend on which path answered.

- 18597fc: Add per-space storage metrics and garbage collection to the ECHO `Database`. `db.stats()` reports live/deleted object counts, automerge document count, and feed/feed-block counts; `db.runGarbageCollection()` unlinks soft-deleted objects from the space directory, wipes the automerge documents they leave orphaned, and clears the corresponding index entries. Both are routed through the data service; the local host implements them (the EDGE host is not yet implemented). See the garbage-collection design notes in `@dxos/echo-host`.
- 881f900: Tags now carry a first-class **origin** saying who owns them, and therefore who may change them. It is derived from the foreign key a tag already carries, so no schema change and no migration: `Tag.getOrigin(tag)` returns the origin domain (or `undefined` for a user-created tag), with `Tag.isUserTag` and `Tag.isProviderTag` as predicates, and `Tag.CANONICAL_ORIGIN` naming DXOS's own namespace for provider-agnostic tags such as `starred` and `sent`.

  Three cases: a **user** tag (no key) is fully the user's; a **canonical DXOS** tag (`org.dxos.tag`) is applied and removed locally but its label and hue are fixed, since a provider may be mapping its own vocabulary onto it; a **foreign provider** tag (e.g. `com.google.gmail`) is read-only, because sync owns both the tag and which objects carry it.

  Consequently, tag pickers — including the tags field on property and create forms — now offer **user tags only**. Previously they listed every tag in the space, so a Gmail label could be hand-applied to any object: on a synced object the next delta silently strips it, and on an unsynced one nothing ever corrects it. Pass an explicit `useResults` to a `RefField` to offer a specific origin domain.

  An object's provider tags are also no longer editable in property and create forms: they are held out of the tags field and merged back untouched on save, so a Gmail label can be neither added nor removed by hand. They remain visible wherever the owning plugin renders them.

  `Tag.findOrCreate` also accepts `legacyKeys`, tried when the primary key misses and rewritten to the current key in place, so a provider can rename its key source without orphaning existing tags. Used by the two renames this ships: `com.google.gmail.label` → `com.google.gmail` and `org.ietf.jmap.mailbox` → `org.ietf.jmap` (the key sits on a `Tag`, so the object's type already said "label"). The foreign key on synced _messages_, `com.google.mail`, is deliberately unchanged.

- 72b2984: `Task.edit`, `Task.setStatus`, `Task.assign` and `Task.appendHistory` write a field and the activity-log entry describing it in one transaction; an edit that changes nothing records nothing. `UpdateTask` goes through them, so a patched task now carries its own history.

  `Task` gains `reviewers` (an optional `Actor` array), `artifacts` (refs to what the task produced), and a `review` status — a task with reviewers lands there rather than `done`. Bumped to `0.5.0`.

  **Breaking:** `TaskEdit` and `TaskDraft` are gone from `@dxos/react-ui-task` — the editable surface of a task now has one definition, `Task.Edit` and `Task.Draft` in `@dxos/types`, shared by the list UI, the mutation helpers and the `UpdateTask` operation. `UpdateTask` accepts `null` to clear `description`, `priority`, `estimate` and `assignee`; it could previously set an assignee but never remove one.

  **Breaking:** `Task.Event` is now `created | updated` — the `status-changed`, `assigned`, `moved`, `commented` and `delegated` literals are gone, and a history entry's `description` is optional. Nothing wrote the log before this release, so no stored task carries a removed value.

  A plugin can now put a menu item on another plugin's object: `ObjectAction<T>` in `@dxos/app-toolkit` is the shared shape, and a host declares a capability over it. plugin-tasks declares `TaskAction`, so a task row shows contributed actions — plugin-projects contributes `Discuss in chat`, which opens a chat carrying the task in its checklist.

  **Breaking:** `TaskList.Root`'s `onTaskDelete` is replaced by `getTaskActions`, which returns the row's menu items; delete is now an ordinary action the container supplies. One item renders as a button, several as an overflow menu.

  **Breaking:** a chat's checklist no longer owns the tasks on it. `Chat.tasks` was an owning field, so adding a task re-parented it — a task delegated from a project disappeared from that project's task list. `Chat.addTask` parents what it creates, a delegated task keeps the parent it arrived with, and `Chat.deleteTask` deletes only members the chat owns. `AssistantOperation.RunPromptInChat` opens a chat and queues its first turn, which is how delegation now starts one: a session spawned outside the chat's UI carries a different model, and the mismatch terminated the running process mid-turn.

- 32353e6: Tasks, task sets and milestones are now modelled with uni-directional refs. A `TaskSet` carries an ordered `tasks` array holding **every** task in the set — sub-tasks included, so listing a set is one read rather than a tree walk — plus an ordered `milestones` array. A task states its own place with two many-to-one refs: `parentTask` for the sub-task hierarchy and `milestone` for what it counts toward (unset means backlog; a sub-task inherits its nearest ancestor's milestone unless it sets its own). The ECHO parent edge is still set alongside, but only so deletion cascades — it is no longer the membership or hierarchy mechanism.

  The new `Milestone` type (`org.dxos.type.milestone`) replaces the embedded `Goal` struct that `Project` used to carry: its `description` says what done means, and it deliberately stores **no** status, because progress is derived from the tasks filed under it. Linear and GitHub milestones now mirror onto it.

  `Project` (`0.4.0`) drops two fields as a result: `goals` (milestones replace it) and `routines` — a routine reaches its project the same way it reaches any other object, through `instructions.objects`, which is what the routine companion already queries. `artifacts` becomes an inline ref array rather than a ref to a `Collection`. Note that deleting a project no longer cascade-deletes routines that reference it.

  `SkillsAnnotation` moves from `@dxos/app-toolkit/AppAnnotation` to `@dxos/compute/Skill` (the annotation is id-keyed, so stored data is unaffected — only the import path changes). `Project` now carries the annotation (just its project skill — artifact-type skills are enabled on demand), which is what scopes a project's companion chats and template-created routines; the redundant `ProjectOperation.CreateRoutine` verb is removed — create routines through the automation companion's template menu (or `RoutineOperation.CreateRoutine`) instead.

  Breaking for anyone reading these types directly: set membership must be read from `TaskSet.tasks` instead of `Query.children()`, task writes should go through the `taskCreate`/`taskUpdate`/`taskDelete`/`taskMove` verbs (which keep the array, the refs and the parent edges consistent), and `taskCreate`'s `parent` input is now `parentTask`. Type versions bump to `taskSet@0.3.0`, `task@0.3.0` and `project@0.4.0`; no migrations are provided.

- 559acfa: Fix the TaskSet article and section surfaces never rendering (the Tasks section of a Project article was empty), and the Excalidraw plugin settings surface never rendering — both surface ids ended in a hyphenated segment, which the surface manager drops. Surface and graph-extension ids are now checked at compile time: `id` on `Surface.create`, `Surface.createWeb`, `GraphBuilder.createExtension` and `createExtensionRaw` takes `DXN.Path`, so a malformed literal is a type error instead of a contribution that silently disappears at dispatch. A computed id still falls through to the existing runtime check.
- 40b50c2: Surface a process's environment (space, conversation) on `Process.Info`, and add a trace panel filter that shows only the processes running in the selected environments.
- 85bdad2: Add `Registry.typeAtom(registry, typename)`, a reactive lookup of a registered type entity, and use it when building app-graph nodes. Objects whose schema registered after their graph node was built no longer keep the placeholder icon until an unrelated change rebuilds the node.
- c209b42: Breaking: static types are hidden unless they opt in with `Annotation.UserType.set()` (types persisted in a space are always shown), and `HiddenAnnotation` and `CollectionItemAnnotation` are removed; mark collection items with `Annotation.UserType.set({ tags: [Collection.ItemTag] })` instead. Collections now accept any user-facing object, objects gain an Add to collection action, `AppCapabilities.DefaultParent` rules decide where an object created without a target is filed (`SpaceOperation.AddObject` consults them and now declares `Capability.Service`), and clicking an object's copy in another collection opens it there.
- eda8b55: `installWasmMemoryProbe()` (`@dxos/util`) counts a realm's wasm linear memory — the bytes automerge,
  subduction and SQLite hold outside every JS-heap reading — by wrapping instantiation and keeping a
  weak set of the memories a module exports or imports. It publishes a reader on `__dxosWasmMemory`,
  so a harness attached over CDP can split wasm memory by realm instead of inferring it from process
  RSS.

  `RpcTiming` (`@dxos/worker-framework`) now records what the CALLER waited, not only what the server
  did: the client middleware times each call to settle and `getReadout()` returns the running totals
  and samples for queue wait, service time and round trip. It is published on `__dxosRpcTiming` for
  the same out-of-realm reader, which makes a worker's event-loop lag measurable from the app's own
  traffic.

### Patch Changes

- 0c6c186: Fix a self-scheduled alarm being dropped before the space index caught up.

  An alarm this incarnation wrote is held until a read confirms the index has it, so the wake is
  armed from the record rather than from a read of it. That holding set was pruned by comparing the
  alarm's due time to now, which is not a signal about the index: an alarm set for an instant already
  past reads as due on the very first look, before any read has had a chance to show it, so the entry
  was dropped immediately and nothing was ever armed. Pruning is now bounded by the number of reads
  that failed to show the alarm, which does distinguish an index still catching up from an alarm that
  is gone.

- af1c007: `AgentService` reads `RemoteProcessManager` from context instead of requiring it, so a stack that
  hosts only local agents keeps its `AgentService`. A `LayerSpec` stack prunes a provider whose
  requirements are unmet, which dropped `AgentService` entirely wherever no edge runtime was
  provided. `AgentServiceOptions.getRemoteManager` supplies the manager where it cannot be read
  from context.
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
- 106d38a: Fix type-safety and synchronization issues found by an automated code review, including a shape-compatibility encoding bug that could silently drop a selected oneof field.
- 9049c30: Fix ECHO array-field appends inside `Obj.update` to mutate in place instead of copying the whole array on every push, and retype `ScrollToAnchor`, `DeleteMessage`, and `MergeDuplicates` operation fields to hold typed refs instead of bare ids so handlers no longer have to re-resolve what they point at.
- c95def4: Refuse an ask-question whose task title two tasks share.

  `ask-question` names its task by title, because the title is the only part of a task the person
  answering ever sees. Two tasks can carry the same one, and the lookup took whichever came first: the
  question would block a task the asker never meant, and the one they did mean would go on reading as
  live work while nothing advanced it. The ambiguous case is now refused with the checklist echoed
  back, so the agent can retitle and ask again.

- 3c7b013: ECHO atom families no longer use `Atom.keepAlive`, so an entity's atoms, snapshots and subscriptions are released once nothing observes them instead of being retained for the lifetime of the page. Multi-key families (`Obj.atomProperty`, `Annotation.atom`, ref properties) are keyed by a tuple rather than nested families.

  `@dxos/effect` adds the `AtomEx` namespace with `AtomEx.makeRegistry`, an atom registry with a 5 second idle grace period (`AtomEx.DEFAULT_IDLE_TTL`). Use it for any registry that hosts ECHO atoms, which no longer carry `keepAlive`. The plugin manager's registry uses it (`atomIdleTTL`).

  Breaking: app-graph's `Graph.nodeOrThrow` and `@dxos/graph`'s `Store.nodeOrThrow` atoms are removed. Use `getNodeOrThrow`, which now throws `GraphNode.NotFoundError`, or read `node` and handle `Option.none`.

- b1dc20c: Update `automerge` to 3.5.0.
- ac71815: Update `automerge-subduction` to 0.17.2, which propagates writes only to peers subscribed to a sedimentree and no longer settles delivery before the write resolves.

  Re-arm a subduction sync round for newly persisted commits whenever a connection is live. Because 0.17 counts only peers subscribed to a sedimentree, a peer census taken before the remote subscribed latched `"no-peers"` with no connection change left to clear it, and the stored commits were never broadcast — the document stayed permanently `different` in collection sync, which surfaced as replication that never converged.

- 7c87626: Update Automerge to `automerge-repo` 2.6.0-subduction.48, `automerge` 3.3.2 and `automerge-subduction` 0.16.1.
- 63fc847: Complete the protobuf.js → buf migration and remove `@dxos/codec-protobuf` and
  `@dxos/protobuf-compiler`.

  Every `@dxos/*` package now reads and writes protobuf through `@bufbuild/protobuf` and the
  generated `@dxos/protocols/buf/*` modules. `@dxos/protocols` no longer ships the protobuf.js
  schema (`./proto`, `./proto/*`) or the shape-compat layer (`./buf-shape-compat`), and the
  `protobufjs` dependency is gone from the workspace.

  **Breaking:** the message shapes change with the codec. proto3 makes every message field
  optional, so a `PublicKey`-valued field reads as possibly-undefined and carries raw bytes rather
  than a `PublicKey` instance — `toPublicKey`/`requirePublicKey`/`fromPublicKey` from
  `@dxos/protocols/buf` convert at the boundary. Nested types and enums flatten (`Device.PresenceState`
  → `Device_PresenceState`), oneofs are tagged unions (`{ case, value }`) rather than flat optional
  fields, `google.protobuf.Timestamp` is a `Timestamp` rather than a `Date` (`toDate`/`fromDate`), a
  `google.protobuf.Any` is packed rather than inlined under `@type` (`anyPack`/`anyUnpack`), and
  message literals are built with `create(Schema, …)`.

  Fix `space.postMessage` dropping its payload: the request carried a bare `google.protobuf.Any`,
  which neither codec substituted at the schema root, so a serialized transport wrote an empty `Any`
  and the payload never reached the wire. A gossip channel's payload now travels as JSON packed into
  that `Any` by `packJson`.

  Resolve a packed `Any`'s type name by its bare name at every comparison and lookup. `anyPack`
  writes a `type.googleapis.com/` prefix while the buf registry and the legacy codec both key on the
  bare type name, so a check against the raw `type_url` never matched. This fixes
  `halo.queryCredentials({ type })` returning no credentials — which broke default-space resolution
  and the agent-hosting authorization lookups — and the credential signing shape, which had been
  signing an opaque packed blob instead of the substituted shape.

  The credential signature format is unchanged. A signature covers the canonical form of the
  credential's substituted shape rather than its wire bytes, so the shape is reproduced from the buf
  descriptor in `@dxos/credentials`. A checked-in golden vector — a credential signed by an earlier
  build, with its exact signing payload — pins the format for previously-issued credentials, and a
  companion test pins the flattened shape for credentials minted by this build, which the golden
  vector alone cannot catch.

- 3958355: Import `dx.config.ts` directly instead of transpiling it, so `dx registry publish` can read a plugin config from the compiled CLI.
- b2caee6: Objects filed at the root of a space that had no root collection yet now show up in queries. `ContainerModel.add` created that root collection without persisting it. Filed objects then pointed at a parent that did not exist in the space, and queries dropped them.
- 34f7d92: `ref.load()` and `ref.tryLoad()` on a reference into another space no longer throw `Cross-space
references are not yet supported`: the target resolves when its space is open on the same client,
  and `tryLoad` returns `undefined` otherwise. The task-hierarchy migration keeps a task whose legacy
  `parentTask` points into another space as a root instead of failing the space's migrations.
- dcf911b: ECHO internals cleanup, plus two serialization fixes.

  `Database.TypeId` now uses the registry key `@dxos/echo/Database/TypeId`. It previously shared `@dxos/echo/Database` with the `[ObjectDatabaseId]` accessor that every ECHO object carries, which made the two the same symbol and `Database.TypeId in obj` true for every object in the graph. `Database.isDatabase` was unaffected (it compares the value, not just the key), but a brand check written as a bare `in` test would have misfired. Consumers that import `Database.TypeId` need no change; only code that hard-coded `Symbol.for('@dxos/echo/Database')` to brand a database is affected.

  `Obj.toJSON` now emits `@deleted` for a tombstone. `Obj.fromJSON` already read the field, so a deleted object re-serialized through JSON (feed compaction, a snapshot hand-off) came back as a live object.

  `Obj.toJSON`'s documentation no longer claims to match `JSON.stringify(obj)` unconditionally: that holds for an in-memory object, but a database-backed object carries its own serializer, which omits `@uri` and leaves `Uint8Array` values unencoded. Unifying the two is left as a follow-up, since it changes what `JSON.stringify` emits for every database object.

  A write to a bound document now refreshes its proxy targets once rather than twice — the second pass re-read the object's full width with the narrowing scope already closed.

  Removed unused internals: the `objectData` debug symbol (use `Obj.toJSON`), and the dead `getObjectDocument`, `coreInspectLabel`, `isBehaviourAccessor` and throttling-bypass constants.

- da37a13: `AppSpace.setupIdentitySpaces` now creates the content space before the settings space, so a new profile's default space is the first entry returned by `client.spaces.get()` rather than the internal settings space.
- 0a01ff7: Deferred ~1.7 MB of the minified JavaScript a tab loads at startup (measured on a fully activated tab, from 13.7 MB to 12.0 MB). The onboarding hero image is now an asset rather than an inlined base64 module, and emoji-mart, the mermaid grammar, bip39, the AI session runtime, the ML runtime, the EVM client, the welcome screen and the devtools chart panel all load on first use.
- 1c995c4: Hold off outbound edge networking until the worker has finished booting.

  The worker runs wa-sqlite in-process, so the edge dial, its auth-header request, and the replication that follows all compete with the boot RPCs the tab is waiting on. On a document-heavy profile the session handshake loses that race and the client reports a connect timeout — the original capture showed the edge socket landing at +24.2 s, immediately after the worker thread freed at +23.7 s, i.e. the handshake was starved by work queued ahead of it.

  `EdgeClient` gains `deferConnect` plus an idempotent `startNetworking()`: with `deferConnect` set, `open()` no longer dials and the owner decides when connecting is safe. `ClientServicesHost` takes an `autoConnect` option (default `true`) so it still dials on stack open for embedders that want that; the worker passes `autoConnect: false` and calls `startNetworking()` itself once its start sequence drains, owning the grace period. Keeping the timing with the embedder rather than the host means the host only exposes the capability.

  Only the edge dial needs an explicit gate. Subduction already returns early while the socket is not `CONNECTED` and resumes from its reconnect handler, and feed sync re-schedules its poll and push from `onReconnected`; the one gap was `FeedSyncer`'s unconditional initial poll, which would otherwise park on the send-ready trigger, so it now runs only when the socket is already up.

  Reconnect behaviour is unchanged — this gates the first attempt only.

  Also stops automatic reclamation from loading every document in a space on startup. `EchoHost`'s reclaim pass built the live directory's full transitive closure — one storage load and automerge parse per document — purely to answer `reachable.has(...)` for a handful of candidates, and did so even when there were no candidates at all. On a space with ~1k documents that held the worker thread for seconds while a tab was waiting on boot RPCs. The pass now returns before touching the live directory when nothing is up for reclamation, searches only until every candidate is resolved instead of enumerating the space, and yields to the event loop as it walks. Proving a candidate _unreachable_ still requires a full traversal — that is inherent — but it no longer blocks the thread while doing it.

- d0beedc: Diff chunks in a walkthrough (`diffBlocks` in `@dxos/ui-editor`) are highlighted in context: each
  chunk is parsed after its hunk header's enclosing line, so a chunk that opens inside a declaration
  colours its members as properties and types rather than leaving them plain, and chunks use the
  editor's own highlight style for the current theme. `TaskList` rows in `@dxos/react-ui-task` show a
  task's tags beside its artifact and assignee chips.

  `safeFetchBytes` in `@dxos/util` requests `redirect: 'manual'` instead of `'error'`, which Cloudflare
  Workers reject outright; redirects are still refused. This fixes `file.createFromSource` with an
  HTTPS source on the edge.

- ba08e65: Evaluate `dx.config.ts` in a node subprocess, so the compiled CLI reads a plugin's config the same way every other runtime does.
- 35d6e86: The public `@dxos/echo` functions and the `Database`, `Ref`, `QueryResult` and `Registry` methods now document their intended cost in a JSDoc `@performance` tag, so callers can tell O(1) reads from calls that scan, serialize or load.
- 9ab38fa: Queries no longer pay an exception per candidate object. `EID.tryParse` and `DXN.tryMake` validate
  their input instead of catching a throw, and a type filter short-circuits when the two typenames are
  already identical, so matching a filter against the working set stops allocating an `Error` (and its
  stack) for every object it rejects.
- b3673ee: Pack a credential assertion's `type_url` as the bare type name.

  EDGE keys its credential-assertion registry by bare `typeName` and emits that form itself, but
  `anyPack` writes the spec form `type.googleapis.com/<name>`. Since the buf migration the client sent
  the prefixed form, so every verifiable presentation failed EDGE's lookup and the websocket upgrade
  returned 500 — clients reconnected forever without ever connecting once. Pre-migration the assertion
  was inlined under a bare `@type`, which hit EDGE's fallback path, so the change of form crossed the
  repo boundary unnoticed.

  Signatures and credential ids are unaffected: both are digests of the signing payload, which
  normalizes the url through `typeNameOf` and then drops `@type` in `canonicalStringify`. buf's own
  `anyUnpack`/`anyIs` normalize either form, so the bare url still round-trips.

- 6c25ed3: Peers syncing through EDGE no longer end up permanently behind on a document. Feed admission no longer stalls when EDGE pushes a block ahead of its metadata reply. A commit that arrives while the document is evicted, or that EDGE advertises beside a stale head, is now applied instead of sitting unapplied in local Subduction storage.
- 252ca39: A feed append that keeps failing is retried on its backoff only: `db.flush()` and new writes wait for the scheduled retry instead of resending at once, so a persistent storage failure no longer turns every flush into a burst of sends. Errors that cross a service RPC keep their cause chain in the stack, and the space save indicator reports a failed flush as unsaved instead of raising an unhandled rejection.
- c439ba0: Replace client-side polling of feed content with a real streaming RPC (`FeedService.subscribeFeed`): the host now pushes a fresh object-set snapshot when the feed actually changes, instead of the client asking on a timer.
- 2c442f9: Reduce memory retained per feed-backed object: reconciliation now compares a digest of an object's canonical JSON rather than retaining the JSON itself, and reactive index queries release each result's serialized document once it has been hydrated. A tab with a large feed open no longer holds several copies of every item's payload.
- d62a947: Replace client-side polling of feed sync state with a real streaming RPC (`FeedService.subscribeSyncState`): the host now pushes a fresh backlog snapshot when it actually changes, instead of the client asking on a timer.
- 872f391: `useFeedSyncState` no longer polls feed sync state while the document is hidden, and its default poll interval is now 15s — removing a per-space `peekPull` round-trip to edge every 5s for anyone with the devtools stats panel open.
- 51820a1: A `File`'s card shows the image or video it holds (a chat embed, a link preview), instead of a form of its properties. The assistant is told how to link (`[name](echo://…)`) and embed (`![name](echo://…)`) an object, with its URI in full; a block reference chip reads the object's name.
- 66e9264: Fix object-property atoms dropping a ref's contents. `snapshotForComparison` shallow-copied every object value, but a `Ref` carries `uri` and `target` as prototype getters over private fields, so the copy came back empty — `useObject(obj, refField)` handed consumers a ref with no URI. Change detection for a ref held directly now compares the URI and the inlined target instead of reporting every mutation of the owning object as a change.
- 84362af: `db.flush()` now has the host save only the documents this client wrote since its last flush, instead of every loaded document. The patched `@automerge/automerge-repo` looks documents up by id without re-validating the id, and compares saved heads without encoding them. Together these cut the client worker's allocation by about a quarter while bulk-creating objects.
- 76d6fca: ECHO's object snapshots move out of the full-text index into their own `ObjectSnapshotIndex`, an
  index in its own right with its own `objectSnapshot` table and its own indexing cursor. Indexing
  becomes two steps: the first writes metadata, snapshots and reverse-refs from automerge and feeds;
  the second re-tokenizes the full-text index from what the first wrote. That second step reads the
  index back through an ordinary index source, ordered by the monotonic `objectMeta.version` counter
  the first step stamps, so a secondary index tracks its cursor in `indexCursor` and is retired and
  rebuilt exactly like a primary one.

  Queries, snapshot hydration and the sub-trigram `LIKE` fallback all read the snapshot store, which
  is written on the indexing pass and so stays current on every write. Only `MATCH` reads the trigram
  index — which FTS5 cannot update in place, and which rewrote every trigram of an object on each
  save. Its pass runs on an idle moment after a burst of writes, so a burst is caught up once rather
  than per save, and never at query time. `Database.flush` gains a `secondaryIndexes` option, which is
  how a caller that has just written and needs its own write matched drains first. Editing a 113KB
  document with a burst of 300 keystrokes writes 17% fewer bytes and reads 49% fewer; the index path's
  own share of that burst falls from 4.10MB and 310ms to 0.66MB and 65ms.

  Existing databases refill the new table by re-indexing, which the retired cursor name triggers on
  the next pass.

- 8ca2ac7: Reduce idle-tab churn: `TriggerDispatcher` watches its trigger list reactively instead of re-querying the database on every 1 Hz tick, and feed/sync-state polling now backs off (up to 30 s / 15 s) while nothing changes, resetting to the fast interval as soon as it does.
- 72f7584: The index opens on Cloudflare Durable Object SQLite again. The SQLite version check added with the SQL query executor called `sqlite_version()`, which Durable Objects refuse. That failed every index migration and every query against the index. The check is now skipped where that function is denied.
- e94ed89: `IndexEngine` and the index stores behind it now take their SQL client as a constructor argument
  instead of requiring it in the environment of every method. Their effects no longer carry a
  `SqlClient` requirement, so a caller provides the client once at construction rather than at each
  call. Constructing one directly is a breaking change: `new IndexEngine()` becomes
  `new IndexEngine(sql)`.
- 47c8d7e: `SpaceList` now assigns its invitation proxy before awaiting, so `join()` cannot observe a window where the proxy is missing while the space list opens.
- 10b1239: Fixed an app boot failure for identities holding a delegated space invitation. The invitation's `lifetime` was computed as a fractional number of seconds, which the protobuf `int32` field cannot encode, so the `queryInvitations` response failed to serialize and its stream died before delivering the snapshot that client initialization waited on. `lifetime` is now a whole number, connection-throughput stats are rounded for the same reason, `InvitationsProxy.open()` no longer blocks initialization on a stalled or failed stream, and client service stream failures are logged instead of silently dropped.
- 851791f: `JsonSchema.toJsonSchema` emits a named schema reached through several properties as one `$defs` entry instead of one copy per occurrence (`node`, `node_1`, ...), which shrinks generated operation and tool schemas.
- 99e323d: Make `SqliteStorageAdapter`'s prefix queries plain index range seeks.

  `loadRange` and `removeRange` matched with `key = ? OR key GLOB ?`. The `OR` plans as `MULTI-INDEX OR`, which discards index ordering, so `ORDER BY key ASC` materialized a temp B-tree on every call. Both now select the exact key and its descendant range as two range seeks, with `loadRange` sorting in JS — free at the sizes it returns, which are usually one or two rows. Measured against a 19.5k-row table with production key shapes: 0.0148 ms → 0.0075 ms for a single-row result, 0.0372 ms → 0.0295 ms for 18 rows.

  The range bounds are anchored on the segment separator (`[prefix + '-', prefix + '.')`), not on the prefix itself. That distinction is load-bearing: bounds anchored on the prefix degrade to a raw string-prefix match, which never inspects the character after the prefix and so also returns siblings whose segment merely begins with the same text — a different document's chunks. Anchoring on the separator makes the match exact for any segment content rather than relying on ids being fixed-length, which matters because the composite key layout is protocol.

- ea11703: Replace the dead `bs-*`/`is-*`/`pli-*`/`plb-*`/`mli-*`/`mlb-*`/`pis-*`/`pie-*` Tailwind classes with their physical equivalents; they came from `tailwindcss-logical`, removed in the Tailwind v4 migration, and had been generating no CSS.
- bcfe4c5: Drop unused dependencies from several common packages, and align the `storybook` dependency of `@dxos/storybook-utils` with the version the rest of the repo resolves.
- 4aa6a33: MCP servers speak protocol revision 2026-07-28, which carries the client's identity and requested
  revision in each request rather than in a session opened by `initialize`. Effect moves to
  4.0.0-rc.117 for it. 2025-06-18 is still served, and everything it needs sits in `legacy-*` modules
  or under a marker naming the surface that must drop it, so removing that support later is deletion.

  `McpServer.normalizeResponse` takes the request, so a reply Effect framed as an event stream
  collapses back to its single JSON message, and a notification-only reply answers 202.
  `$mcp_initialize` is recorded once per successful handshake on either revision, and every MCP event
  carries a client name. `@dxos/log` gains a `noop` processor, which a server whose stdout carries a
  protocol selects so it logs only through the processors observability installs.

- 0ac2e5f: Three fixes to the operation surface the MCP server projects.

  `space.queryObjects` with a `typename` filter under-returned, nondeterministically: the typename was resolved to one registered `Type` entity and the filter built from that entity's identity — a versioned `dxn:` for a static declaration, an `echo:` id for a copy persisted in the space. Objects of the same typename written under any other registration did not match, and which registration was picked depended on the order the registry query happened to return, so the same call could answer with every object, some of them, or none. The typename now filters as the bare-typename DXN `Filter.type` documents for this case; the registry is consulted only to reject a typename nothing declares.

  `projects.get` and `tasks.list` timed out on a task set with members. Loading a set's tasks resolved the refs one at a time, each a separate indexed query, and an unresolvable ref does not fail — it waits out the resolver's own 30s timeout. Materialized refs are now read from the working set, the cold remainder resolves concurrently, and a ref that does not resolve within 5s is treated as gone.

  `tasks.getOutline` given a ref to something that is not an outline now fails with a typed `InvalidOperationInput` naming the actual typename, rather than throwing `TypeError: Cannot read properties of undefined (reading 'tryLoad')`.

  Adds `Database.makeRef`, the Effect wrapper around `db.makeRef`.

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

- ebb8f4a: Task-set operations now work over MCP (DX-1217). `tasks.list`, `tasks.listMilestone`, and `projects.get` load the set's member refs instead of resolving them synchronously, so a set written in one session no longer reads as empty from another; new `TaskSet.loadTasks`/`loadMilestones` carry that behaviour. `tasks.create` and `tasks.createMilestone` flush the new object before the set references it, so a crash mid-create can no longer leave the set pointing at an object that was never stored — and readers skip any dangling ref left behind. `space.updateObject` converts `{"/": "echo:..."}` ref envelopes at any depth, so ref-array properties can be patched. The project skill's setup instructions call `whoami` instead of the removed `listSpaces`.
- a283607: `AutomergeHost` no longer keeps the 256 most recently released documents loaded regardless of age: a released document is evicted after the 30-second idle delay, and later documents reuse its Automerge memory. Hosts can still set a floor through the `residency` option.
- 24fcadc: Suppress the local OAuth callback server's per-request HTTP logs and listen banner during CLI OAuth flows (`dx account login`, `dx connector add`) unless `--verbose` is set.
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

- 19f19a2: Fix an event-loop spin in the feed pipeline when its consumer raced `start()`: with enough feeds in a space, the client-services worker could wedge during boot — pegged CPU, no RPC responses — leaving the app on the fatal startup dialog.
- e1ee9dd: Promoted task links in an outline behave: hovering one shows the task's preview card instead of following the link (the outline now follows a link on click, Enter or Space only), and the card resolves. The task card read its status options with a pre-v4 annotation call and threw; it now reads them through `getPropertyMetaAnnotation`, which in turn reads property meta through an optional property's union (`Schema.optional` wraps the annotated schema, so the meta sat on a member and was missed). A card surface that does throw now renders its message in the card's content column rather than the icon gutter.
- f3c02b3: A progress meter that showed a failed run now resets when the next run on the same key starts, rather than staying in its error state while the new run reports progress.
- 256f286: Projects gain a lifecycle `status` field (`active | paused | blocked | ended`), surfaced through the MCP-projected verbs, and plugin-projects ships a project-management skill for external agents — including the `/codeProject setup` flow that binds a repo to an existing space. The skill's key segment is `codeProject` because the segment doubles as the projected MCP prompt name and plain `project` belongs to assistant-toolkit's own skill.

  `toEffectSchema` recognizes ECHO's reference sentinel before the generic `type: 'object'` branch, so a reference node widened with structural keywords (as a wire boundary may do for schema-unaware consumers) decodes as a reference instead of a plain struct. Serialization is unchanged — persisted schemas stay byte-identical to previous releases.

  Worker (`workerd`) bundles no longer pull in React. Wrangler resolves `workerd, worker, browser` and never `node`, so a `#capabilities` map offering only `node` and `default` handed workers the browser barrel and its React surfaces. Every plugin with a headless entry now resolves a server-safe barrel under a `workerd` condition, and the `check-module-structure` guards trace with `workerd,worker` — the conditions a worker actually resolves — so a reintroduced leak fails the check instead of passing against a build that is never shipped.

- 61becad: Live queries now wait before re-running in proportion to how long their last run took (four times the last run's time, capped at 5 s; queries under 16 ms still re-run immediately), and cheap queries run before expensive ones in each batch. A heavy query, such as a space-wide trace feed, no longer re-runs on every write and holds up faster queries and writes. Flushing indexes still runs every pending query at once. `EchoHost` accepts a `queryDebounce` option to tune this.
- 690dcaa: Releasing a query subscription twice no longer stops the query for every other subscriber: the
  cached result is shared per query, so a second release used to leave it stopped with a negative
  count, and later readers failed with "Query must have at least 1 subscriber". The GitHub markdown
  extension, which released its `TaskSet` query once per editor it was mounted in, now holds the
  subscription per mounted editor.
- 5b504b4: Fix a stack overflow when decoding a recursive JSON schema. `toEffectSchema` inlined every `$ref` eagerly, so a self-referential or mutually-recursive schema — the only shapes for which `$defs` are emitted — recursed until the stack blew; a `$ref` now resolves through a memoized suspend. The same cycle is handled when projecting an operation's input schema into LLM-facing tool parameters, so a tool whose parameters reference themselves no longer breaks assistant requests.
- d7b0a3b: `dx registry publish` authenticates the edge upload with `DX_HUB_API_KEY` when set, so headless callers without a HALO identity can publish.
- b125655: Re-establish the ECHO document subscription when its stream drops, instead of failing every later write with "Subscription not found".
- 7407d65: A typed object's nested records and arrays carry the schema AST they follow instead of a schema of their own. The typed handler stamped a fresh `Schema.make` wrapper on every nested value it wrapped, each with its own closures, and kept it for the value's lifetime; it now stamps the AST, and a schema is built only when one is needed, such as to validate a write or for `getSchema` on a nested value. `SchemaValidator.assertExactProperties` takes an AST. In Composer's perf flow this cut the page's schema wrappers from about 38,800 to 9,200 and the page JS heap by 6 to 10 MB.
- 318bbad: Register contributed schema before first-run consumers create typed objects. `SchemaDefs` now
  contributes a `ClientCapabilities.SchemaRegistered` marker that modules writing typed objects on
  `IdentityCreated` can require, and `ManagerOptions`/`TestAppOptions` accept a `whenIdle` effect so a
  test can model a host that has not gone idle yet.
- 178a283: Live queries evaluated in SQLite now skip re-running on writes that cannot affect them. A compiled query previously re-ran on every write, so a large feed query (such as a space's trace messages) made unrelated edits take seconds.
- 9205bd3: Studio and adjacent plugins.

  - **Video generation references an image artifact.** A Higgsfield video request requires `imageArtifact` — a generated image `MediaArtifact` whose cover the DoP model animates — instead of an `imageUrl` / hidden still-generation step; an optional `duration` (seconds) is sent to the models that take one (Kling, Hailuo, Wan) and validated against each family's accepted lengths. The video model list gains those families. The form renders the reference as an artifact picker (`ArtifactRefField`), and request fields annotated `GenerationService.FileUrlAnnotation` render an upload button through the `FileUploader` capability.
  - **Provider options cache is keyed by kind**, so an image and a video service of one provider list their own models (the cause of a video form showing image models, and of a 422 `image_url` on image generation). A request composed for another generator no longer seeds the draft.
  - **Play is a graph action** on the storyboard node, flipping a `StoryboardView` view-state flag; `PlayControl` is gone.
  - **Media artifact card** is a poster body under the host's card header; the lightbox titles its cells and renders them through the `CardContent` surface. Lightbox cells persist `w`/`h` (legacy `width`/`height` normalized on read).
  - **Connector credential forms**: shared `ConnectorSpec.TokenForm` / `KeyPairForm`; `TypeFormat.Key` renders an opaque identifier in a monospace field without spellcheck.
  - **Projects**: the article's tab and pipeline toggle are attention view state; a session working a single task is one timeline lane; a run whose process ended without a request end closes at its last event, and the axis follows `now` only for a fresh open lane. `Repo` is registered with a create entry, so a project's repository ref offers create.
  - **Chat**: an object embedded in a message (`![label](echo://…)`) renders as its card; the scroll-to-bottom button hides while the list follows the tail itself.
  - **Tasks**: the edit pane's description scrolls past eight lines and spans the row; a text filter on the task set article's toolbar; a task row's pull-request chip carries the same icon as the editor's (link resolvers can name an icon).
  - **Picker** claims Escape only while it has a query to clear, so an enclosing dialog dismisses.

- fce2060: Recover from an edge subduction session loss by re-running the handshake on the existing connection instead of tearing it down, so the peer id and the collection sync state survive and a routine edge restart no longer costs a full re-announce of every document in the space.
- bda45ac: Syncing a large space no longer freezes the tab: the client integrates incoming documents, opens linked documents, and hydrates index results in short slices that yield to the event loop, the worker caps each batch it forwards, and db update events are coalesced to ten per second during a burst of synced documents while a local write still emits at once.
- 5885380: `SyntaxHighlighter` no longer re-tokenizes unchanged source on every parent render and builds its token elements without rescanning the whole stylesheet per token, and a feed re-read skips decoding and digesting objects whose block has already been applied.
- 693d1b4: `TaskList` renders a pull-request artifact as its `#number` pill, with an icon coloured by the PR's
  state, matching how a GitHub PR link looks in a task description.
- 5d816a6: Retry an EDGE trigger force-run with exponential backoff, so a manual sync started right after a connection is created no longer fails while EDGE catches up with the client.
- 4a10672: New `useOperationHandler(operation, map?)` hook: suspensefully resolves an operation's handler as an effect fn (`(input) => Effect<Output>`), or — with `map` — as a callback-args binding (`(...args) => Effect<Output>`). The component suspends while the handler's module lazy-loads; a miss throws `NoHandlerError`. Resolution goes through the new `Capabilities.OperationHandlers` singleton — the merged reactive handler set the process manager already builds for the operation invoker, now also contributed as a capability. `OperationHandlerSet.reactive` memoizes `getHandlerFor` promises per key (invalidated when contributions change) so React's `use` can resume suspended renders, and `OperationHandlerSet.findHandler(set, definition)` is the definition-typed promise counterpart of `getHandler`.

  `useSpaceCallback` now passes the returned callback's arguments through to `fn`, so gesture handlers can build effects from per-call inputs. BREAKING: the optimistic-overlay layer is removed entirely — `useOptimisticOperation`, `OptimisticBinding`, `useOptimisticQuery`, and the `@dxos/app-framework/Optimistic` module. Local-first sync writes need no overlay; a query view is a memoized `Atom.make` over `query.atom` read with `useAtomValue`.

  New `Ref.peek()` / `Database.peek(ref)` — the target when already materialized: the pinned target or a side-effect-free working-set lookup; never throws, never triggers loading. `Ref.target` is deprecated in its favor (it loads and registers a resolution callback as side effects, and can throw). Compose `Database.peek(ref) ?? (yield* Database.load(ref))` for a sync-when-materialized read with an async fallback — an effect built only from materialized refs runs under `Effect.runSync`. `Database.load` itself is unchanged — its async resolution also settles a just-added object into its own document, which flows like branching depend on. `TaskSet.resolveParentTask` uses that composition, and its cycle check walks the candidate's `parentTask` ancestor chain (equivalent to the old subtree collection, and it sees cross-set descendants) instead of querying.

  BREAKING: `TaskOperation.MoveTask`'s input requires a `taskSet` ref alongside the task and its handler needs no services. With loaded refs the whole operation completes without an async boundary — a drop runs it with `Effect.runSync` so the write lands in the gesture frame, with no optimistic overlay — while unloaded refs (e.g. an agent caller) load asynchronously through the same path.

- cc11297: Fix tabs reporting a healthy worker connection as failing: waiting for the worker leader lock is no longer bounded by a timeout, so a follower tab stays queued for takeover instead of backing off and escalating to a persistent-failure reload. A tab whose connect fails after the worker handed out its ports can also reconnect now, rather than having every retry discarded as a duplicate session.
- ff37699: Fixed stale tool-call widgets in the chat transcript: a streaming XML tag whose content grows after it closes now re-renders instead of keeping the props it was built from.
- Updated dependencies [4ececc6]
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [fd23a8b]
- Updated dependencies [782a442]
- Updated dependencies [472ca95]
- Updated dependencies [967b130]
- Updated dependencies [882ac2a]
- Updated dependencies [ce194c0]
- Updated dependencies [4aa6a33]
- Updated dependencies [9d2466a]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [f8bfba0]
- Updated dependencies [56276cd]
- Updated dependencies [e8088ea]
- Updated dependencies [1a3de22]
- Updated dependencies [4da1052]
- Updated dependencies [6dadb41]
  - @dxos/echo-protocol@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/debug@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/blob@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/debug@0.11.1
- @dxos/echo-protocol@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Minor Changes

- f9ba47a: Agents become identity/presets (breaking, no data migration — 0.1.0 agents must be recreated): `Agent` 0.2.0 keeps only name, DID, enabled, and a typed `Instructions` ref; a chat and the agent it runs as are linked by the `CompanionTo` relation (resolved with `AgentChat.loadAgent` / `AgentChat.loadChat`), neither type referencing the other by field; durable artifacts belong to a Project collection; subscriptions and cron schedules compile to Routines whose relay qualifies events with a cheap model and forwards them onto the durable agent session.
- 4e64123: Add an `order` option to `Aggregate.items({ limit, order })`: an explicit, per-group member ordering independent of any `orderBy` elsewhere in the query. Previously a preceding `orderBy` did double duty — establishing group order and silently determining which members (and in what order) landed in a following `Aggregate.items({ limit })` — so moving that `orderBy` relative to `aggregate` could silently change which items appeared. The mailbox list now uses `order` to keep each thread's preview newest-first, independent of the query's own group ordering.
- c035062: Ambient (Google-Docs-style) document review. The default document view now overlays every author's suggestions plus comments on main, with a per-user Editing/Viewing mode governed by a product-level `ReviewRenderPolicy`; the explicit branch switcher / diff selector remains as the advanced path. Also fixes a crash when adding a comment while viewing a branch (comment anchors now resolve against the editor-bound document) and prohibits inline comments on suggestion branches. `@dxos/ui-editor` gains `suggestionsOverlay` and a `readonly` option on `comments()`.
- b5ecf54: Chats carry a typed `instructions` ref rendered into the system prompt at request time (replacing typename-based inlining of bound Instructions objects, which now bind as ordinary context objects), and the new Project skill lets the assistant file created objects into a project's artifacts collection and list them.
- 3f6ac61: Make the published `@dxos/cli` runnable, and keep React out of node and bun builds.

  `@dxos/cli@0.10.0` could not execute at all once installed from npm. Nothing marked `external` in
  the compiled binary can resolve at runtime (Bun's embedded filesystem has no `node_modules`), so the
  externals are gone and `esbuild-wasm`'s WASM is inlined; the `@dxos/node-std` shims resolve to node
  builtins, since Bun miscompiles `export * from 'node:<mod>'`; `@automerge/automerge-subduction` uses
  its self-contained `web` entry rather than the `node` one that reads a sibling file; the platform
  binary keeps its executable bit through publishing; and the pinned bun no longer leaks `--smol` into
  `process.argv`. Persistent SQLite on bun also now creates its parent directory, which any `dx`
  command needed on a machine with a stored profile but no data root.

  The binary also contained React, react-dom and the whole `react-ui` graph. `Capability.lazy`,
  `OperationHandlerSet.lazy` and `React.lazy` defer evaluation but not bundling, so plugin barrels that
  merely listed a React surface pulled it into every non-browser consumer: the plugins with a node
  variant now have node-conditioned `#capabilities`, and `plugin-sheet` a node-conditioned
  `#operations`. Headless code no longer reaches for React packages — `@effect-atom/atom` instead of
  `@effect-atom/atom-react` wherever only `Atom`/`Registry`/`Result` are used, and `@dxos/client/*`
  instead of `@dxos/react-client/*`. `@dxos/ui-editor/headless` is a new UI-free entrypoint for the
  editor helpers operation handlers need.

  Breaking:
  - `formatForDisplay` and `formatForEditing` move from `@dxos/react-ui-form` to `@dxos/schema`.
  - `renderByline` and `BylineIdentity` move from `@dxos/react-ui-transcription` to
    `@dxos/plugin-transcription`.
  - The icon list moves from `@dxos/react-ui-pickers/icons` to `@dxos/ui-types`, and that subpath is
    removed; `hues` moves from `@dxos/ui-theme` to `@dxos/ui-types` beside `ChromaticPalette`.
  - `@dxos/plugin-graph` no longer exports its React hooks from the package root — import them from
    `@dxos/plugin-graph/hooks`.
  - `@dxos/plugin-deck` and `@dxos/plugin-navtree` are browser-only: `#plugin` no longer resolves a
    `node` or `workerd` condition.

- 091ebe4: The `dx` binary no longer depends on the machine that built it: `@dxos/kv-store`'s `createLevel` moves to `@dxos/kv-store/level` so importing the package for its types no longer binds LevelDB's native addon, and Automerge's WASM is inlined rather than read from disk. `LevelDB`, `SublevelDB` and `BatchLevel` are unchanged on the main entry. Each `@dxos/cli-<platform>-<arch>` package also exposes `dx` directly, so one platform can be installed without pulling the rest.
- 46ec569: Add ECHO-core per-object time travel and subtree branching: `setTimeTravel`/`clearTimeTravel` pin a live object to a historical version (writes throw, `latestOnly` subscribers stay live), `createBranch`/`switchBranch`/`mergeBranch`/`deleteBranch` fork an object subtree into writable CRDT branches with shared history and true merge-back, and `db.branch()` returns caller-owned writable per-surface branch bindings.
- f8637f1: New `Lens` namespace: an **object lens** that views one live ECHO object through a second declared type. Sibling of the existing `Panproto` wire lens, which crosses the serialization boundary to a foreign record — an object lens never creates a second object, so reads project the base object and writes invert onto it.

  A lens binds two written-out types (`Lens.make(id, Source, Target, mapping)`), so the target's TypeScript type is the view's type and an interface written once against the target works for every source that maps to it. A lensed object reports the _target's_ typename, so surfaces and forms already written for that type resolve unchanged, while `Obj.getURI` still resolves to the underlying object.

  The mapping is partial. A target property with a same-named, type-compatible source property maps itself; one with no counterpart stores itself in the object's annotation dictionary; a name match whose types are incompatible is reported by `Lens.coverage` as suspicious rather than auto-mapped or auto-overlaid, since either would record the same fact twice and let the copies drift. `Lens.coded` covers transforms a per-property mapping cannot express, such as parsing.

  `Lens.of` returns a live handle the ordinary `Obj.*` API accepts, including `Obj.update`, which batches every assignment in its callback into a single change touching only the properties actually assigned — so two peers editing one object through different lenses merge instead of clobbering each other. `Lens.checkLaws` verifies the GetPut round trip, `Lens.register` preserves its argument's precise type, and a declarative mapping can be persisted as an ordinary ECHO object (`Lens.Object`) referencing its value conversions by registered codec name.

  `useLens` ships on the new `@dxos/echo-panproto/react` entrypoint, mirroring `@dxos/echo-react`'s `useObject` tuple and overload shape. It sits on its own subpath so the package's main entry stays React-free for worker contexts. A lens holds no state: the hook subscribes to the base object for the render schedule and projects on every render, so replicated changes, overlay writes, and character-level text edits all reproject.

  The wire lens schema moved from `src/lens.ts` to `src/wire-lens.ts`, internal to the package; the `Panproto` export surface is unchanged.

- 4e64123: Add an uncorrelated semi-join query primitive: `Filter.in(query.project('property'))` matches objects whose property is in the set of values projected from a subquery's results (`col IN (SELECT property FROM ...)`), resolved once per reactive run and re-executed when the subquery's inputs change. The mailbox list now uses this to group whole threads — across the feed and this mailbox's space-scoped drafts — instead of only the messages that directly match the active filter, so thread counts and previews reflect the full conversation.
- 7b270f2: Feed-backed objects are now live by default: `Obj.update` synchronously mutates and notifies subscribers, identity is stable across queries and re-appends, and updates persist as a background whole-object re-append. Direct property assignment on a feed-backed object outside `Obj.update` now throws instead of silently mutating in memory.
- af5fbf4: Add soft-fork support to feeds: `Feed.append(feed, items, { parent })` continues a feed from an earlier item, and `Feed.history(items)` resolves the live branch at read time. Feeds that set no parent are unaffected.

### Patch Changes

- 46ec569: Remap branch-registry document urls when a space is imported or copied (branch documents live outside `links`, so they were previously left pointing at the source space), and resolve a ref atom to `undefined` on its initial read when the target is already deleted (previously only handled on later updates).
- b8c0825: Import ECHO data-access hooks (`useQuery`, `useObject`, `useType`, `usePagination`, …) directly from `@dxos/echo-react` in Composer plugins and UI packages instead of through the `@dxos/react-client/echo` re-export, decoupling pure ECHO data access from `@dxos/react-client`.
- 7b270f2: Disposing a feed handle now drains pending local updates before tearing down its object cache, instead of discarding them. Previously an `Obj.update` followed in the same tick by a database close (or a feed-handle eviction) cleared the dirty set before the scheduled background append ran, so the write was always lost. The drain is best-effort, matching the existing append contract where a failed send is retried in the background rather than surfaced — a send that keeps failing can still leave writes unpersisted.
- d547045: Allow the object form of `GeneratorAnnotation` (`{ generator, args }`) in serialized JSON schema, so operations referencing schemas that use it (e.g. `Task`) can be registered on remote hosts. Adds a workerd entry point for the tasks plugin so its operations can run headlessly.
- 923d5be: Auto-create a recurring sync Routine when a mailbox or calendar is bound to a connection (new connection, multi-target selection, or reusing an existing connection); the toolbar "Sync" action force-runs it and disables while a sync is already in progress. Fixes a legacy-DXN compatibility gap in `refToEffectSchema` and a bug where cancelling a Gmail sync left its progress monitor stuck at "running".
- 85893fe: Fix the mailbox silently dropping a compose draft, which has no thread. A draft with no `threadId` is now created as a thread of one — keyed on a fresh id — so the mailbox list's whole-thread semi-join and conversation grouping keep it. Also align the JMAP `Email` schema with RFC 8621, where `threadId` is a required, server-set property.
- 12fd785: Fix memoized language model dynamic-value remapping: collect tokens over the normalized prompt so timestamp metadata cannot shift positional ids, and preserve per-pattern regex flags so uppercase-hex UUIDs match.
- 5f08a6a: Stop the client-side diagnostics from retaining the whole ECHO client graph. Every `QueryResultImpl` added a record to a module-level `QUERIES` set that nothing ever pruned, and while the record held no direct reference to the query, it held a `StackTrace` — which keeps an unformatted `Error`, and V8 retains a captured stack structurally, with a strong reference to each frame's receiver, until `.stack` is read. The frame for `new QueryResultImpl(...)` therefore pinned the query, its query context, the hypergraph, the client, the database and every document loaded through them: one entire client graph per query, for the lifetime of the process. On hosts that never read the diagnostics this was unbounded — a Cloudflare Worker running ECHO operations on a cron trigger OOMed after ~390 invocations. `QueryResultCache` is a `WeakDictionary` precisely so results can be collected; this defeated it.

  `QUERIES` now holds weak refs pruned by a `FinalizationRegistry`, so a query, its diagnostic and its graph collect together. `OBJECT_DIAGNOSTICS` had the same defect on a longer fuse and now stores the formatted string; being keyed by object id and never evicted, it is also capped at 1,000 entries with oldest-first eviction. `StackTrace` formats once and releases the `Error`, making the release deterministic rather than incidental, and documents the retention hazard.

- 3761762: Report writes that were never sent, and stop a scheduled callback from running concurrently with itself. `UpdateScheduler` now starts its callback from a single site: `runBlocking`/`forceTrigger` funnel into the scheduled runner instead of claiming it themselves, so two passes can no longer each claim part of the shared queue — the loss behind server-side writes arriving without their data. `RepoProxy.flush()` rejects when a batch could not be sent instead of always resolving, so a short-lived writer whose isolate is disposed the moment flush resolves can fail its operation rather than silently drop the write.
- 4bb7e3b: Chats no longer spend a `query-skills` call before every `enable-skills` — the available-skills list is already rendered into the system prompt — and project chats pre-bind the artifact-type skills, so creating the artifact you asked for costs fewer tool calls. Deleting an object now also closes planks for the objects it cascade-deletes (e.g. a project's chats), which previously stayed open pointing at removed objects.
- 686fac1: Fix: re-entering Suggesting mode no longer strikes through text typed on main in between. An unedited per-user suggestion branch whose fork point fell behind is retired and re-forked at the current heads; a branch with pending suggestions is preserved.
- ac51564: Documents created from the editor's slash/link menu are now filed in the same collection as the document they were created from, instead of the space root.
- Updated dependencies [aea1e6e]
- Updated dependencies [3f1fc67]
- Updated dependencies [6a03a30]
- Updated dependencies [f6a01e3]
  - @dxos/async@0.11.0
  - @dxos/util@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/log@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/echo-protocol@0.11.0
  - @dxos/debug@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
