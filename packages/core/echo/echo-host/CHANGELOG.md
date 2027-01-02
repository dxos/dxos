# @dxos/echo-host

## 0.18.0

### Patch Changes

- cd0e531: Inbound sync no longer blocks the worker for seconds while it catches up. `EchoNetworkAdapter` used to handle every buffered frame of an EDGE batch in one task, so timers, RPCs and the storage watchdog waited until the whole batch was done. It now yields between frames once a slice has run 13 ms.
- 2a4a00c: A feed item written locally now gets its position in the query index once the position authority assigns it. Before, the index kept such an item unpositioned, so `Filter.feedCursor` never returned it, `Feed.getCursor` stayed empty and feed triggers never fired for it.
- f00bc5d: `Feed.walk` with a `limit` stops after `limit` items instead of reading the whole path, using a new index of block payload ids (migration 0007, built once on upgrade). A live query that reads a feed from the store, such as a walk of every branch, now re-runs on writes the index does not see, such as an agent writing on its own branch.
- c53dd84: Fix the ECHO host keeping a document handle it could never evict for each garbage-collected document that a client subscribed to again.
- Updated dependencies [05d19a3]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [12ba949]
- Updated dependencies [1ae3f18]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [f00bc5d]
- Updated dependencies [69f2b65]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [b382ee0]
- Updated dependencies [02584ce]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/feed@0.18.0
  - @dxos/async@0.18.0
  - @dxos/index-core@0.18.0
  - @dxos/echo-protocol@0.18.0
  - @dxos/edge-client@0.18.0
  - @dxos/teleport@0.18.0
  - @dxos/teleport-extension-automerge-replicator@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/tracing@0.18.0
  - @dxos/sql-sqlite@0.18.0
  - @dxos/context@0.18.0
  - @dxos/crypto@0.18.0
  - @dxos/debug@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/typings@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- 2ed9310: A paged feed read (`orderBy(Order.natural(…)).skip(k).limit(n)` over a feed) now loads only the `n` documents it returns instead of loading `k + n` and dropping `k`: the planner folds the skip into the feed scan, and the index applies it as `OFFSET` before any document loads.

  `QueryPlan.FeedScan` gains `skip`, and the plan no longer carries a `SkipStep` after such a scan, so a consumer that executes plans itself must pass `feedScan.skip` into its window (`NaturalQueueWindow` in `@dxos/index-core` gains `skip`) or it returns the first `n` rows instead of the page.

### Patch Changes

- 3058ee6: Update `@automerge/automerge-subduction` to 0.21.0 and `@automerge/automerge-repo` to 2.6.0-subduction.49.
- 0590c11: New Demo space template: sixteen chess games at every stage, a world map of every Cloudflare data centre with a globe tour from Los Angeles to Sydney, a voxel creeper, a voxel town, and a spacetime scene of three race cars and a fire truck. `@dxos/plugin-spacetime` is now public, with a `SpacetimePresets` entry that builds a preset model (fire truck, race car, taxi) as a stored mesh. A game now has an optional `description`, which chess keeps set to the current FEN so tables and cards show each position; chess cards draw their board full width again, and the move list drops its focus ring. A map's `coordinates` are its globe tour route; the globe gets a light street-map palette, small dark-blue markers, a red tour route and a margin at rest, and flat-map pins shrink to 60%. The DXOS Architecture template's metrics sheet gains a pie of the busiest plugins' PR share. Refs to the same object from different clients in one page no longer share a cached atom, so each client resolves a ref through its own database (previously every client's editor bound to whichever client loaded the object first). Replicated comments now show up on every peer: the editor retries an anchor whose cursor cites edits not yet received, and comment sync re-reads anchors when a thread arrives after its anchor. Many clients editing one document replicate much faster: sync no longer rebuilds Automerge changes on every message to check a peer's initial heads (patched `@automerge/automerge-repo`), and a query from objects to typed relations on them (`select(...).targetOf(Type)`, as comment threads use) re-runs only when those objects, relations of that type, or the relations' endpoints change, rather than on every write in the space. A masonry grid now has the same gap on all four sides: inside a padded `Masonry.Content` it adds the gap above and below as well as at the sides, and a non-scrolling grid (`scroll={false}`) adds none, leaving the perimeter to its host. Padding of `p-3` is now the equivalent `p-trim-md` token. A toolbar now insets both ends by the same gap, whether the edge item is a labelled control or an icon-only button, plugin-theme registers the menu translations so the overflow button reads "More", and a project's pipeline toggle reads "Hide pipeline" while the chart is shown.
- b601d34: Quarantine a document whose load runs out of memory only when its stored bytes hold at least 100K ops, counted without loading it, so a small document that fails because the heap is already full is left alone. Log the retirements a space directory re-applies on every open at debug level.
- Updated dependencies [d65fd2a]
- Updated dependencies [6f6547f]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [a458aef]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [28a98e7]
- Updated dependencies [cca2f41]
- Updated dependencies [b3a41d3]
- Updated dependencies [a245692]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [3aef671]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [ece15ab]
- Updated dependencies [074e3e6]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [392bed0]
- Updated dependencies [c9c3867]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [2cebedc]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b159f41]
- Updated dependencies [ad3d5e0]
- Updated dependencies [d2fd7f2]
- Updated dependencies [768db81]
- Updated dependencies [901c1e4]
- Updated dependencies [e50d1e5]
- Updated dependencies [df65316]
  - @dxos/edge-client@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/context@0.17.0
  - @dxos/feed@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/util@0.17.0
  - @dxos/sql-sqlite@0.17.0
  - @dxos/async@0.17.0
  - @dxos/index-core@0.17.0
  - @dxos/echo-protocol@0.17.0
  - @dxos/teleport@0.17.0
  - @dxos/teleport-extension-automerge-replicator@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/tracing@0.17.0
  - @dxos/crypto@0.17.0
  - @dxos/log@0.17.0
  - @dxos/debug@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/node-std@0.17.0
  - @dxos/typings@0.17.0

## 0.16.0

### Patch Changes

- 4007fa2: Quarantine documents whose load runs out of memory instead of hanging the worker, rebuild them from the index, and retire them through the space directory so every peer wipes its copy. A peer never acts on an entry naming a document another space or a live link still uses. Sync cursors whose history has outgrown their state are retired the same way before they stop loading, and any document past 1M changes or ops logs an `oversized automerge document` warning.
- Updated dependencies [4007fa2]
  - @dxos/echo-protocol@0.16.0
  - @dxos/index-core@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/async@0.16.0
  - @dxos/context@0.16.0
  - @dxos/crypto@0.16.0
  - @dxos/debug@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/sql-sqlite@0.16.0
  - @dxos/tracing@0.16.0
  - @dxos/typings@0.16.0
  - @dxos/util@0.16.0
  - @dxos/feed@0.16.0
  - @dxos/edge-client@0.16.0
  - @dxos/teleport@0.16.0
  - @dxos/teleport-extension-automerge-replicator@0.16.0
  - @dxos/protocols@0.16.0

## 0.15.0

### Patch Changes

- ad1686c: A head EDGE lists beyond the local ones is confirmed from storage, before the document is loaded to check it, when storage holds that commit or fragment and its whole history; any other head is still loaded and checked. Confirmations lived only in memory, so every boot loaded and synced each in-sync document whose EDGE heads include a fragment head: on a 3,400-document profile, 40 documents and ~30 MB of reads per boot, which set the ECHO worker's Automerge and Subduction wasm memories at ~40 MiB each. An unchanged collection state from an in-sync peer also no longer copies the collection to compare it; EDGE answers each space's poll every 10 s with every document's heads, and each reply was copied and diffed twice.
- 0858217: Past 50 released documents the host evicts the oldest at once instead of waiting out the 30 s idle delay, so a reindex no longer holds most of a profile loaded together and sizes the worker's Automerge wasm memory, which never shrinks, by it.
- b7d83c9: A one-shot lookup by id, such as `Ref.load` or `db.query(Filter.id(...)).run()`, no longer queries the worker's index for objects the working set can load, and asks it only for the ids the working set did not return. Lookups the worker does answer run as soon as they arrive instead of waiting for the query batch in flight.

  When two clients of one worker write the same document at the same time, each now receives the other's change. Previously the worker could record the other client's change as already delivered to the writer and never send it.

- 1e9c017: `IndexEngine` writes each batch over transactions of at most 250 objects or 50 ms, set with the new `transactionLimits` option, and calls an optional `yieldBetweenTransactions` hook between them; a document's cursor advances only with its last object. The OPFS SQLite client now hands its connection to the longest waiter when a transaction ends, so a statement queued behind a transaction runs before the same writer's next one. `EchoHost` pauses between index transactions and full-text batches with the new `yieldBehindQueuedTasks`, which lets messages already queued in the worker run first, unlike `scheduler.yield`. A query issued during a large index pass now waits behind one bounded transaction instead of the whole pass.
- d98e8b9: A Subduction sync round asks only the peers the share policy would serve the document to, instead of every connected peer. When the policy would serve it to none, as for a document whose space is not known locally yet, the round still asks every connected peer. With one EDGE peer per space, every round used to ask each space's peer, and all but one refused; on a reindex that was ~13 requests per document and set the worker's Subduction wasm memory, which never shrinks.
- Updated dependencies [9b2a2c0]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [d0728d8]
- Updated dependencies [d84f9b8]
- Updated dependencies [0420f87]
- Updated dependencies [cd70a43]
- Updated dependencies [1e9c017]
- Updated dependencies [16bde33]
- Updated dependencies [ef9aea9]
- Updated dependencies [ce8f092]
- Updated dependencies [37edd53]
- Updated dependencies [6d8c4ee]
- Updated dependencies [7b47951]
- Updated dependencies [2b6a93a]
  - @dxos/echo@0.15.0
  - @dxos/echo-protocol@0.15.0
  - @dxos/edge-client@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/sql-sqlite@0.15.0
  - @dxos/async@0.15.0
  - @dxos/index-core@0.15.0
  - @dxos/feed@0.15.0
  - @dxos/teleport@0.15.0
  - @dxos/teleport-extension-automerge-replicator@0.15.0
  - @dxos/crypto@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/tracing@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/debug@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0
  - @dxos/typings@0.15.0

## 0.14.0

### Patch Changes

- 5528d65: Update `@automerge/automerge-subduction` to 0.19.0, which adds `Subduction.getHeads(id)` for reading one tree's heads without loading the whole space.
- 4ea1487: A one-shot query's stream now ends after its first result, so the query no longer stays registered and re-runs on invalidations until the client's interrupt arrives. Queries that register while the snapshot store is still filling share one completeness check instead of each running a full scan.
- ea0f796: The worker now logs a warning, above its default log filter, when an index pass, a query batch, full-text catch-up or a storage-only document load takes 1 s or more. A slow query batch names its slowest query.
- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
  - @dxos/echo@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/index-core@0.14.0
  - @dxos/sql-sqlite@0.14.0
  - @dxos/echo-protocol@0.14.0
  - @dxos/feed@0.14.0
  - @dxos/edge-client@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/teleport@0.14.0
  - @dxos/teleport-extension-automerge-replicator@0.14.0
  - @dxos/async@0.14.0
  - @dxos/context@0.14.0
  - @dxos/crypto@0.14.0
  - @dxos/debug@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/tracing@0.14.0
  - @dxos/typings@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Patch Changes

- 8d0cdd5: Speed up local writes on OPFS: SQLite temp files now stay in memory, and Automerge chunk writes that arrive together commit in one transaction instead of one each, so a large flush no longer times out its RPC.
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [32f32a0]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [2e96a73]
- Updated dependencies [fe08304]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [c7cc480]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [7715216]
- Updated dependencies [1737cad]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [e65ca2f]
- Updated dependencies [4f8e566]
- Updated dependencies [a449958]
  - @dxos/echo@0.13.0
  - @dxos/util@0.13.0
  - @dxos/edge-client@0.13.0
  - @dxos/index-core@0.13.0
  - @dxos/async@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/tracing@0.13.0
  - @dxos/echo-protocol@0.13.0
  - @dxos/feed@0.13.0
  - @dxos/teleport@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/teleport-extension-automerge-replicator@0.13.0
  - @dxos/sql-sqlite@0.13.0
  - @dxos/crypto@0.13.0
  - @dxos/debug@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/node-std@0.13.0
  - @dxos/typings@0.13.0

## 0.12.0

### Minor Changes

- 4ececc6: Projects and chat sessions can be archived. An archived object leaves the navigation tree but stays
  listed in the space's Database section, where its card shows an "Archived" badge and an Unarchive
  action. Types opt in with `ArchivableAnnotation`; the archive state is `ArchivedAnnotation` in the
  object's meta. `Filter.annotation(annotation)` matches entities carrying any meta annotation, and
  `Filter.annotation(annotation, value)` those whose scalar value is equal, in memory and in SQL.
- 5cfa37d: A feed query with a `limit` now reads bounded work: the planner pushes the cap into the index scan (`ORDER BY objectId … LIMIT n`, with the deleted filter folded in), so asking a feed for 10 items reads 10 rows and decodes 10 snapshots instead of materialising every block in the feed to hand back 10. Measured on a 40-item feed, the two tail reads `Cursor.seedDedupSet` issues per sync go from 40 index hits and 40 decoded documents each to 5 and 5.

  The cap moves into the scan only where the planner can prove it sound — a feed-only scope, a natural (insertion-order) ordering in either direction, and no step between the select and the limit that would prune the page. Anything else keeps the previous behaviour.

  A queue read is now scoped by the space that owns the queue. `objectMeta` and the FTS index previously matched a feed on `queueId` alone, so a queue id occurring in two spaces would have read both spaces' rows; the feed URI already carries the space, and the query now uses it. An unqualified feed URI (`echo:///<id>`) names no space to scope to and still matches on the id alone.

  `QueueWindow` in `@dxos/index-core` is now a tagged union: `{ kind: 'cursor', after, before?, limit? }` for a positional cursor read (its previous shape, plus the tag) and `{ kind: 'natural', direction, limit, deleted? }` for a bounded natural read. `queryAll` / `queryTypes` / the FTS query take `queues: QueueRef[]` (`{ queueId, spaceId? }`) in place of `queueIds: string[]`, and a new `objectMeta(spaceId, queueId, objectId)` index backs the natural read.

- f8bfba0: Anchor spaces on a space root document, behind `DX_AUTOMERGE_CREDENTIALS`.

  Off by default: a space keeps its key-derived id and its hypercore control feed, as before.
  Setting `DX_AUTOMERGE_CREDENTIALS=1` (config `runtime.client.automergeCredentials`) opts a client
  in, and then a new space takes its id from an immutable root document rather than from the space
  key and carries it in `SpaceMetadata.space_id`, credentials are mirrored into a credentials
  document, and a legacy space is migrated onto a root when it loads, keeping its id.
  `SpaceMember` credentials gain `space_root_url`, so an admitted member can find the root from its
  admission alone. `createSpace` still takes `useSpaceRootDocument` to override the flag per space.

### Patch Changes

- 2079755: Keep a peer's replication running when it gains access to another space: under Subduction the host now re-drives denied rounds instead of re-announcing the peer, which bound a second connection and stranded the rounds pending on the first.
- 2d9ecf8: Queries load each object's parent and relation endpoints once per evaluation instead of once per result: the host shares loaded dependencies between its deleted-object and unresolvable-dependency filters for the run. A query over 200 tasks under one project made 400 index lookups for that project on every re-evaluation.
- ed9aeba: Host document handles are acquired through ref-counted `DocumentLease`s (`Symbol.dispose`, usable with `using`), and a document is evicted from the repo cache once its last lease is disposed.
- afe2e41: Let a test wait for an automerge chunk to reach SQLite: `createTestSqliteStorageAdapter` now takes `SqliteStorageCallbacks`, whose `afterSave` fires once a write has landed.
- 5c8d7ef: A document that sync has to bring up to date now stays loaded until its sync round lands, so a slow peer no longer leaves it on an older copy for good. `EdgeClient` also closes connection attempts that time out and connections it has replaced, so EDGE can no longer deliver its replies to a socket the client ignores.
- 882ac2a: The ECHO indexer now reports why it ran.

  Each pass is a single `EchoHost._runIndexPass` span carrying the histogram of requests that triggered it (`documents-saved`, `feed-blocks`, `batch-continuation`, …) plus what the pass did (`updated`, `done`, `invalidates`), and the two `IndexEngine.update` calls nest under it instead of each starting its own root trace.

  The trigger and outcome ride on the span rather than a log line: the only level the OTLP log sink exports is INFO, which is also a level the browser console shows, and at three passes a second that would bury the console it is meant to help.

  Supporting changes:

  - `EffectEx.withContext(ctx)` runs an Effect under a DXOS `Context`: the context's W3C trace identity becomes the effect's parent span, and disposing the context interrupts the fiber. Apply it before `RuntimeProvider.runPromise`/`provide`.
  - `@trace.span({ attributes })` accepts a function of the decorated call's own arguments, and a new `resultAttributes` derives attributes from the return value, attached when it resolves. A fault in either extractor costs the span its attributes and never fails the traced method.
  - `RemoteSpan.setAttributes` lets a backend attach attributes after a span started; buffered spans replay them.

- c993432: `EchoHost.updateIndexes` now runs an index pass only when something it reads has changed since the last pass began: a saved document, new feed blocks, or an unfinished batch. A request that finds nothing pending waits for any pass in flight and returns. In production traces 99.6% of passes were such requests, each re-reading every space's feed cursor and every document's heads to index nothing, at a median of 89 ms of worker time.

  Requests are now attributed on the pass span: `rpc-update-indexes` for the client's `DataService.updateIndexes`, `feed-scoped-query` for a feed-scoped query opening, and `epoch` for epoch creation, instead of one label for all three.

  `FeedStore` keeps each space's cursor token in memory after its first read, since the token is written once and every poll validated it with a query.

- 4864912: A space reopened from storage no longer clears and rebuilds its collection sync state each time its
  document list changes, and a replaced space directory is reported as retired only once. A device
  joining a space that another device is syncing no longer receives EDGE's first replies as one router
  message per frame, which could overload its connection and delay the join by several seconds.
- 8967ed3: Fixed a stream of `invariant violation [!this._destroyed]` errors from the automerge replicator when a peer had more than one teleport session open.

  A second session to a peer queues behind the enabled one. If that queued session's extension was destroyed while it was still disabled, nothing retired it, so it stayed in line and was promoted to enabled when the primary session closed — leaving the network adapter writing sync and collection-state messages to a destroyed extension. A queued connection is now retired as soon as its extension closes, a closed connection is never promoted, and a write to an inactive connection is dropped instead of throwing at a fire-and-forget caller.

- 10defed: Report a space's root document to edge once the space is anchored.

  `EdgeHttpClient` gains `recordSpaceRoot`, which names the automerge document that roots a space.
  Edge cannot derive it — a space id is the hash of its space key, and no document id reproduces
  that — so without being told, edge never finds the credentials document and the space stays on its
  control feed. `DataSpaceManager` calls it as part of anchoring, behind the same
  `DX_AUTOMERGE_CREDENTIALS` opt-in; a failed report is logged rather than raised, since anchoring is
  local and already complete by then.

  The record is write-once on the edge side, so re-anchoring an existing space returns the root
  already in force rather than replacing it.

  `EchoHost` also enrols the space root and credentials documents in the space's replicated set. They
  hang off the space rather than the directory's links, so nothing replicated them and edge could not
  read the documents it was being asked to validate.

- 631ade3: Fix a space's directory-update context being torn down by another space that shares its root document, and keep an accepted space's anchor retry alive after the invitation context is disposed.
- 2b6eb8d: A space whose automerge root document stalls mid-load (e.g. after a network reconnect during space setup) is now re-driven with a bounded, backing-off retry instead of waiting on a single unbounded `loadDoc` call forever.
- 549e87c: Losing one Subduction peer no longer holds every in-flight sync round, and the local edits queued behind them, until the request timeout: the lost peer is disconnected in Subduction, which settles its pending requests, so rounds finish against the peers still connected.
- 0b2f04a: A document that is `ready` locally but whose heads disagree with a peer's is now resynced once per head pair, so a push that never landed gets retried instead of leaving the space's sync progress stuck. The repo-wide share-policy kick is throttled in proportion to the number of loaded documents, which stops a loop that re-probed every document every few seconds.

  `deleteSubductionRemoteHeads` (echo-host) deletes the Subduction `remote-heads` records a profile accumulated while edge came back under a new identity after every restart. They are sync bookkeeping that is re-learned on the next sync. When they outnumber the other rows, the chunk table is rebuilt in one transaction instead of deleting them row by row. It runs once on every profile's next open.

  `FeedStore` no longer scans the whole `blocks` table for every pulled block: evicting a block's position slot now uses two index searches instead of one `OR` that SQLite planned as a table scan, which kept the storage worker saturated during a large initial feed sync.

- f3756d0: Repair Subduction storage on open through a ledger of data migrations: delete the stored remote-heads records and rewrite fragments written by clients on Automerge before 3.5, which listed their own head as a checkpoint and so made the document look unsynced with the edge forever.
  Non-convergence diagnostics now report heads, sedimentree ids and handle states for the documents the remote is missing as well as the diverged ones, and escalate to `error` once a pair has made no progress for ~15 minutes.
- 21edea0: A document whose data this device received through Subduction while the document was not loaded now opens from local storage at once. It used to wait for a peer to answer its first sync round, so it stayed loading while peers were slow and was reported unavailable with no peer connected. A heal retry again retries a peer that fails after another peer has answered, so that peer gets the edits it missed.
- 4fc8f3a: Stop re-persisting already-stored Automerge data on startup, and halve the indexer's per-pass reads.

  **Reload no longer rewrites the whole document history.** `SubductionSource` dedupes writes against `entry.knownHashes`, which starts empty every process and was never seeded from disk, so the first save after reattaching a document treated its entire on-disk sedimentree as new and wrote all of it back. The pinned `@automerge/automerge-repo@2.6.0-subduction.40` patch now mirrors the attach-time hash scan into `knownHashes` (ports upstream automerge/automerge-repo#712). Measured on a real profile, `subduction-commits-*` / `subduction-fragments-*` inserts on boot drop to zero.

  Note this does not cover `subduction-remote-heads-*` records, which are deduped through a separate in-memory cache with the same cold-start blindness and are still rewritten each boot.

  **Indexer reads halved per pass.** Document heads are read once per `IndexEngine.update` and shared across the `fts5` and `reverseRef` indexes instead of being re-scanned for each, and each source's cursors load in a single statement rather than one per index. Cursor state remains per-index, so what gets indexed is unchanged; the heads snapshot lives only for the duration of one pass, so it cannot go stale. On a real boot this took `indexCursor` from 4 to 2 reads and the unbounded `automerge_heads` scan from 2 to 1 per pass.

  The index-pass completion log now reports `reasons`, `durationMs`, and `invalidates`, attributing each run to what scheduled it — `DeferredTask` coalesces callers, so the reason is recorded as a multiset.

- 49e30c0: Loading a space from EDGE is faster on a fresh device. A sync round, heal retries included, no longer waits for its slowest peer once another peer has delivered the document, so a slow or silent peer-to-peer connection no longer throttles the load. That peer is still sent one request per document at a time. A device pulling documents it has never stored no longer lists every stored document id on each sync round, which made the first sync of a large space quadratic.
- ec0803d: The `CollectionSynchronizer.syncPeer` span now runs from a collection diverging from a peer until they are fully synced, opens a new span with its own id for each later divergence, and records the space, what exposed the divergence and how it ended. The guest's `acceptInvitation` span records the space, the invitation type, how the flow ended and whether EDGE or a peer admitted the guest. `trace.spanEnd` accepts end attributes and always frees the span id, and the node OTel backend keeps attributes set after a span starts.
- Updated dependencies [a92ea18]
- Updated dependencies [0c6c186]
- Updated dependencies [af1c007]
- Updated dependencies [12461e1]
- Updated dependencies [4862c8e]
- Updated dependencies [106d38a]
- Updated dependencies [9049c30]
- Updated dependencies [6186edc]
- Updated dependencies [e3ceced]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [c95def4]
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [6388838]
- Updated dependencies [f82c78f]
- Updated dependencies [e954c0f]
- Updated dependencies [9ef5485]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [63fc847]
- Updated dependencies [b4ceea2]
- Updated dependencies [bdb02cd]
- Updated dependencies [48eb05d]
- Updated dependencies [0fe00c5]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [194b1d3]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [ea11703]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [34f7d92]
- Updated dependencies [dcf911b]
- Updated dependencies [da37a13]
- Updated dependencies [0a01ff7]
- Updated dependencies [1c995c4]
- Updated dependencies [6f4a887]
- Updated dependencies [1aabb03]
- Updated dependencies [7575cb6]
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
- Updated dependencies [23d2d8c]
- Updated dependencies [b0953f0]
- Updated dependencies [375b863]
- Updated dependencies [915db6a]
- Updated dependencies [020af54]
- Updated dependencies [4864912]
- Updated dependencies [3e02201]
- Updated dependencies [6c25ed3]
- Updated dependencies [dde6714]
- Updated dependencies [9d4dec3]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [782a442]
- Updated dependencies [b02fe16]
- Updated dependencies [4c52ca6]
- Updated dependencies [472ca95]
- Updated dependencies [252ca39]
- Updated dependencies [34e4fb7]
- Updated dependencies [8fb29b3]
- Updated dependencies [c439ba0]
- Updated dependencies [6af130f]
- Updated dependencies [5cfa37d]
- Updated dependencies [2c442f9]
- Updated dependencies [0264069]
- Updated dependencies [707fd04]
- Updated dependencies [2922d36]
- Updated dependencies [d62a947]
- Updated dependencies [872f391]
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [e56276b]
- Updated dependencies [66e9264]
- Updated dependencies [84362af]
- Updated dependencies [9b0d4b5]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [967b130]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [5ceaf9c]
- Updated dependencies [8ca2ac7]
- Updated dependencies [346175b]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [c993432]
- Updated dependencies [0132aab]
- Updated dependencies [3ea0b0f]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bcfe4c5]
- Updated dependencies [ce194c0]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [9d2466a]
- Updated dependencies [ca34a80]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [eb2fd6d]
- Updated dependencies [63e500b]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [2a41efd]
- Updated dependencies [142ba02]
- Updated dependencies [e1ee9dd]
- Updated dependencies [cff311f]
- Updated dependencies [f3c02b3]
- Updated dependencies [256f286]
- Updated dependencies [4689d66]
- Updated dependencies [61becad]
- Updated dependencies [690dcaa]
- Updated dependencies [e207c68]
- Updated dependencies [df93cc2]
- Updated dependencies [5b504b4]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [17ed864]
- Updated dependencies [b125655]
- Updated dependencies [10defed]
- Updated dependencies [9e91762]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9a3f01e]
- Updated dependencies [f8bfba0]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [74acdc6]
- Updated dependencies [a24c7fb]
- Updated dependencies [09fedd7]
- Updated dependencies [56276cd]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [0b2f04a]
- Updated dependencies [fce2060]
- Updated dependencies [4fc8f3a]
- Updated dependencies [bda45ac]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [72b2984]
- Updated dependencies [693d1b4]
- Updated dependencies [32353e6]
- Updated dependencies [559acfa]
- Updated dependencies [e8088ea]
- Updated dependencies [bb94124]
- Updated dependencies [dac61d5]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [85e6347]
- Updated dependencies [40b50c2]
- Updated dependencies [85bdad2]
- Updated dependencies [4a10672]
- Updated dependencies [c209b42]
- Updated dependencies [4da1052]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/echo-protocol@0.12.0
  - @dxos/index-core@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/sql-sqlite@0.12.0
  - @dxos/edge-client@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/feed@0.12.0
  - @dxos/util@0.12.0
  - @dxos/tracing@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/teleport@0.12.0
  - @dxos/debug@0.12.0
  - @dxos/context@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/teleport-extension-automerge-replicator@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/crypto@0.12.0
  - @dxos/invariant@0.12.0
  - @dxos/typings@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/codec-protobuf@0.11.1
- @dxos/context@0.11.1
- @dxos/crypto@0.11.1
- @dxos/debug@0.11.1
- @dxos/echo@0.11.1
- @dxos/echo-protocol@0.11.1
- @dxos/edge-client@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/feed@0.11.1
- @dxos/index-core@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/kv-store@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/protocols@0.11.1
- @dxos/sql-sqlite@0.11.1
- @dxos/teleport@0.11.1
- @dxos/teleport-extension-automerge-replicator@0.11.1
- @dxos/timeframe@0.11.1
- @dxos/tracing@0.11.1
- @dxos/typings@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Minor Changes

- ae18615: Resolve a replicated document's containing space from local collection membership in the share policy, so a document whose handle is evicted or still loading is no longer falsely reported as belonging to no space, removing the false share-policy denials and the replication stalls they caused on both the edge/subduction and mesh replication paths.

  Additionally, the subduction WASM console log level is set to `error` once the repo is constructed. Subduction syncs every document with every connected peer, so with multiple spaces each space-scoped edge peer is asked for every foreign document and correctly denied — and subduction_core logged each denial as a `not authorized to access sedimentree` warning, flooding the console (dispatch-scoping gap tracked as DX-1121). Set `localStorage.debug` to a value matching `subduction` (or set `globalThis.__SUBDUCTION_DEBUG`) to restore verbose WASM logging when debugging.

  Breaking: `createIdFromSpaceKey` is no longer re-exported from `@dxos/echo-host`; import it from `@dxos/echo-protocol` instead.

- 14983db: Move the space protocol, control/feed pipeline, and metadata store out of `@dxos/echo-host` into `@dxos/client-services`. `@dxos/echo-host` now exposes only `EchoHost` and its Automerge/database implementation. Consumers of `SpaceManager`, `SpaceProtocol`, `Space`, `AuthProvider`/`AuthVerifier`, `Pipeline`, `MetadataStore`, `SqliteMetadataStore`, `createMappedFeedWriter`, and `valueEncoding` must now import them from `@dxos/client-services` (test helpers from `@dxos/client-services/testing`).

### Patch Changes

- da66270: Fix silent stalls in subduction edge replication. Reconnects now run a clean connection restart (no unbounded re-subscribe loop) and replaced connections close immediately so in-flight sync rounds settle and re-drive promptly; the keepalive watchdog no longer false-restarts a healthy connection when the event loop is CPU-pinned by bulk sync. Client-side frame batching plus an in-flight sync gate and reconnect re-drive (automerge-repo patch) let large host→edge→guest replications complete reliably instead of wedging.
- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [aea1e6e]
- Updated dependencies [46ec569]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [3f1fc67]
- Updated dependencies [962c8cd]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [6a03a30]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [7b270f2]
- Updated dependencies [d547045]
- Updated dependencies [f6a01e3]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [c727a43]
- Updated dependencies [12fd785]
- Updated dependencies [5f08a6a]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [3761762]
- Updated dependencies [c727a43]
- Updated dependencies [4bb7e3b]
- Updated dependencies [686fac1]
- Updated dependencies [08a3eea]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/async@0.11.0
  - @dxos/util@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/index-core@0.11.0
  - @dxos/log@0.11.0
  - @dxos/edge-client@0.11.0
  - @dxos/codec-protobuf@0.11.0
  - @dxos/tracing@0.11.0
  - @dxos/feed@0.11.0
  - @dxos/teleport@0.11.0
  - @dxos/teleport-extension-automerge-replicator@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/timeframe@0.11.0
  - @dxos/echo-protocol@0.11.0
  - @dxos/kv-store@0.11.0
  - @dxos/crypto@0.11.0
  - @dxos/sql-sqlite@0.11.0
  - @dxos/debug@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
  - @dxos/typings@0.11.0
