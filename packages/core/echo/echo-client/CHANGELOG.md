# @dxos/echo-client

## 0.18.0

### Minor Changes

- 4a8493f: echo-client's registry can now consult async sources for what it does not hold. `HypergraphImpl.registerRegistrySource(source)` takes a `RegistrySource` (`resolve(uri)`, and optionally `query(query)`) and replaces `registerTypeSource`. A registry query's `run()` asks the sources before it answers: by key, or, for a query that names none, by enumerating. A registry URI (`dxn:`) resolves through them too. `runSync()` and `results` still read only what the registry holds, and `@dxos/echo`'s `Registry` interface is unchanged. The compute runtime's `typeSource` option becomes `registrySource`. `describeTypes` now takes the type entities to describe rather than a database. The skill manager's `queryTypes` reads them with a registry-scoped database query, so it also lists types from the registry's sources.
  
  `PluginProtocol.Env` gains an optional `REGISTRY` (`PluginProtocol.Registry`). EDGE uses it to resolve and list the types, skills and operation records its enabled plugins publish, and a plugin bundle's host makes it the source of each invocation's registry. A skill bound by registry URI, `querySkills` and `queryTypes` then reach whichever plugin contributes the entity, not only the bundle's own. `TYPE_REGISTRY` remains for hosts published before `REGISTRY`.

### Patch Changes

- ac5df84: An operation that runs in a plugin bundle on EDGE gets the full `Agent.Service` from the EDGE process that hosts its session (`PluginProtocol.InvocationScope.agent`), and the bundle runs no process of its own. There, `Agent.running` answers an atom fixed at the time of the call rather than a live one, since a live atom would hold an RPC open past the invocation. `Agent.open` there takes no `provider`, `systemPrompt` or `location` and dies if given them, since EDGE opens a session's process as the session was created. `Agent.conversationService` is removed. The `ProcessProtocol` decoders are now `ProcessProtocolCodec` in `@dxos/compute-runtime/remote-process`, and `@dxos/agent-runtime` exports `prepareSessionDelegation` and `prepareAgentDelegation`.
  
  `Database.absorbWorkingSet` now waits until the documents a refresh delivered are integrated (`RepoProxy.integrated`), so a caller resolves the objects a nested call created instead of falling back to a lagging index.
- c9e6cdc: Skills gain `resources`, named documents read on demand. Code mode's reference docs are now the resources of a Code mode skill that every Effect-dialect turn states; there, a program finds documentation with `yield* search(words)`, a full-text query over skills, their resources, operations and types that ranks what the query names first, and reads it with `yield* read(skill, resource?)`. `EFFECT_API` is replaced by `CodeModeSkill.API`. Ref traversal follows a map of refs, and a plugin's bundled spec is linked as the `spec` resource of its skills. Code mode has `Feed` in scope, and its docs cover feeds and foreign keys. An operation whose fields are all optional is handed `{}` when invoked with no input, and a routine whose runnable is a Script runs from "Run now".
- 1b4efd0: A database opened with a working set reads every document, the space root included, from its data service instead of seeding it from the working set's rows, and reports only the documents it wrote. A change another client stored is no longer hidden behind a copy the working set held.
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
- Updated dependencies [cd0e531]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [2a4a00c]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [f00bc5d]
- Updated dependencies [69f2b65]
- Updated dependencies [c53dd84]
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
  - @dxos/echo-host@0.18.0
  - @dxos/async@0.18.0
  - @dxos/echo-protocol@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/tracing@0.18.0
  - @dxos/blob@0.18.0
  - @dxos/context@0.18.0
  - @dxos/debug@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- 908c301: A plugin bundle on EDGE resolves types other plugins publish. A registry query for types by key (`Filter.and(Filter.type(Type.Type), Filter.key(typename))` over `Scope.registry()`) asks the type sources registered with `HypergraphImpl.registerTypeSource` (`@dxos/echo-client`) for the types the in-process registry lacks, and caches what they return there; with no source installed it behaves as before. `PluginProtocol.Env` gains `TYPE_REGISTRY`, EDGE's registry of published types, which the plugin host installs as a type source, so `space.queryObjects`, `space.addObject` and `space.addRelation` find types other plugins publish with the same query on a client and on EDGE.
- 1054c31: A database can be given a working set that its owner keeps across the databases it starts (`constructDatabase({ workingSet })`), which EDGE's agent process uses so its consecutive operations read each other's writes before the index holds them. As the boot cache does, the database seeds itself from it as it opens and snapshots the documents it holds back to it as it closes (`saveWorkingSet`, also before a call it makes); `absorbWorkingSet` takes the working set again after another database changed it. The working set is a local copy of documents, as the boot cache's rows are; its objects count among the database's unindexed writes, so queries return them before the index holds them, and a query with a limit and no order now gains such objects when the index answer is short of its limit. `WorkingSetService` (with `WorkingSet` and `WorkingSetReport`) is new in `@dxos/protocols`.

  A created document whose host wrote a change of its own while the client's first send was in flight (EDGE writes an empty first change) now counts as stored once that send is acknowledged; before, it never did.

  Breaking: `WorkingSetRow` moved from `@dxos/echo-client` to `@dxos/protocols`; import it from there.

### Patch Changes

- b2d8572: Loading an object with a parent no longer reports it missing while the parent is still loading. A fresh client, such as each operation invocation on EDGE, could not load an object another invocation had just created until EDGE had indexed it: `Database.load` threw `EntityNotFoundError`.
- c80b89d: The transitive deletion check (`Obj.isDeleted`, and the one query recompute runs per candidate) is about 4× faster: an entity's deletion-relevant system fields are read once per document change, not on every check.
- 6a41aa7: Integrating a host update and acknowledging a local write no longer look up every head's change by hash, which cost up to ~200 µs per update on documents with concurrent edits.
- f3dde57: An index hit whose database closes while it waits for the space root to link its object now resolves to no result, instead of throwing `Database was not initialized with root object` from a timer that outlived the database, or rejecting the load with `ContextDisposedError`.
- 68d1c38: New documents now reach the host as Automerge bytes in `DataService.createDocument`'s new `initialDocument` field, so initial values holding `RawString` links or bytes are no longer rejected by the RPC transport. The JSON `initialValue` field is deprecated and logs a warning when a host receives it. A creation the transport refuses as invalid now fails once instead of retrying forever, and retried creations back off instead of re-sending every 250 ms.
- d95ffc3: Plugin operations now work when EDGE runs them from their own plugin bundles. An invocation's writes are saved even when its operation declares no `Database.Service`, so `tasks.move` and the Gmail, Calendar and JMAP materialize operations keep what they create. A bundle's skills keep `agentCanEnable`, so an agent can still enable them. Fixes in individual plugins:

  - `thread.createChannel` saves the channel in the space, and the feed backend loads the channel's feed before appending.
  - Markdown creates documents with an empty history.
  - Magazine's `loadPostContent` loads its post.
  - Loading an object by reference resolves its type from the type sources when the registry lacks it, so an object whose type another plugin publishes arrives with a schema.
  - Unsubscribing from a sender keeps the first skip filter, and plugin-inbox registers the `Tag` type it creates.

  plugin-google and plugin-jmap now ship EDGE bundles.

- 3eefd80: Index query hydration arms one timer per pass instead of one per 64-record chunk, so re-hydrating a large reactive result no longer repeatedly arms and clears timers on the main thread. Records that outrun the hydration budget are still reported as stalled.

  Replying to a new comment while its thread is still being saved no longer deletes the thread. The reply now waits for the save to end and is then added to the thread.

- 853663c: A malformed `echo:` reference no longer throws `Unsupported URI kind` when read: the resolver returns `undefined` and logs `malformed echo reference` once per URI. Decoding a reference envelope now rejects an `echo:` URI that does not parse, such as a full URI wrapped in `echo:///`, with `Invalid echo URI: <uri>`.
- de25be8: `RepoClosedError` now says what stopped the repo proxy. Its `closeReason` context is the reason the closer gave, read from the `CLOSE_REASON_ATTRIBUTE` attribute of the `Context` passed to `close()` (`'closed'` when none is given), or `'error'` when an error put the proxy in its error state. Its `cause` is that error, or one whose stack is the `close()` call site. The proxy logs once when it stops: at info for a close that gave a reason or an error, at debug for a plain close. `EchoClient`, `DatabaseImpl` and `EntityManager` pass their close context down to the proxy.
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [3058ee6]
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
- Updated dependencies [b3a41d3]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [3aef671]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [2ed9310]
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
- Updated dependencies [b601d34]
- Updated dependencies [aa1cde1]
- Updated dependencies [2cebedc]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b159f41]
- Updated dependencies [768db81]
- Updated dependencies [901c1e4]
- Updated dependencies [e50d1e5]
- Updated dependencies [df65316]
  - @dxos/echo@0.17.0
  - @dxos/echo-host@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/context@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/util@0.17.0
  - @dxos/async@0.17.0
  - @dxos/echo-protocol@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/tracing@0.17.0
  - @dxos/blob@0.17.0
  - @dxos/log@0.17.0
  - @dxos/debug@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [4007fa2]
  - @dxos/echo-host@0.16.0
  - @dxos/echo-protocol@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/async@0.16.0
  - @dxos/context@0.16.0
  - @dxos/debug@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/tracing@0.16.0
  - @dxos/util@0.16.0
  - @dxos/blob@0.16.0
  - @dxos/protocols@0.16.0

## 0.15.0

### Patch Changes

- b7d83c9: A one-shot lookup by id, such as `Ref.load` or `db.query(Filter.id(...)).run()`, no longer queries the worker's index for objects the working set can load, and asks it only for the ids the working set did not return. Lookups the worker does answer run as soon as they arrive instead of waiting for the query batch in flight.

  When two clients of one worker write the same document at the same time, each now receives the other's change. Previously the worker could record the other client's change as already delivered to the writer and never send it.

- 460bbc3: A live query that selects one type, or everything, in a space with no order, limit, skip, traversal or aggregate keeps its results in id order (the natural order the planner and the index use) whichever source holds each object. Other query shapes, by-id queries included, keep their existing order. Before, a write could move the objects it touched ahead of ones only the index held, and an object that started matching was placed by load order instead of id.
- 37edd53: Service-RPC timeouts name the call that timed out, e.g. `RPC timeout: DataService.getDocumentHeads`, instead of `RPC timeout: call`.

  - `@dxos/protocols`: `runServiceCall` now takes `(runtime, client, tag, payload, options?)` and uses the tag as the timeout label; payload and result types come from the client method. The old effect form is `runServiceEffect(runtime, effect, { label, timeout? })`, with `label` required.
  - `@dxos/devtools`: the Indexer card logs a failed heads comparison as a warning instead of reporting an exception for every space on every poll.

- Updated dependencies [ad1686c]
- Updated dependencies [9b2a2c0]
- Updated dependencies [419bf9a]
- Updated dependencies [0858217]
- Updated dependencies [3aed53a]
- Updated dependencies [b7d83c9]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [d0728d8]
- Updated dependencies [0420f87]
- Updated dependencies [1e9c017]
- Updated dependencies [16bde33]
- Updated dependencies [ef9aea9]
- Updated dependencies [ce8f092]
- Updated dependencies [37edd53]
- Updated dependencies [7b47951]
- Updated dependencies [d98e8b9]
- Updated dependencies [2b6a93a]
  - @dxos/echo-host@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/echo-protocol@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/async@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/tracing@0.15.0
  - @dxos/util@0.15.0
  - @dxos/blob@0.15.0
  - @dxos/context@0.15.0
  - @dxos/debug@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0

## 0.14.0

### Patch Changes

- ed52cb7: Identical queries that differ only in `debugLabel` now share one cached query result, and so one worker query.
- Updated dependencies [5528d65]
- Updated dependencies [1eed6b1]
- Updated dependencies [4ea1487]
- Updated dependencies [ea0f796]
- Updated dependencies [6847fe2]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
  - @dxos/echo-host@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/index-core@0.14.0
  - @dxos/echo-protocol@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/async@0.14.0
  - @dxos/context@0.14.0
  - @dxos/debug@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/tracing@0.14.0
  - @dxos/util@0.14.0
  - @dxos/blob@0.14.0

## 0.13.0

### Patch Changes

- a999417: A failed document-update batch, such as one that times out while the worker is busy, no longer stops the space's database for the rest of the session. Before, every new object in that space was refused with `RepoClosedError` until the page reloaded. The batch is now logged and retried with backoff.
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [32f32a0]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [2e96a73]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [c7cc480]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [8d0cdd5]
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
  - @dxos/echo-host@0.13.0
  - @dxos/index-core@0.13.0
  - @dxos/async@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/tracing@0.13.0
  - @dxos/blob@0.13.0
  - @dxos/echo-protocol@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/debug@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/node-std@0.13.0

## 0.12.0

### Minor Changes

- 07565c8: Remove the duplicate clone and version APIs from `@dxos/echo-client`. The deprecated `clone` / `CloneOptions` are gone — use `Obj.clone(obj, { retainId, deep })`, whose `deep: 'all'` clones a referenced graph while preserving the references between the clones. `getVersion` and `ObjectVersion` are gone too — use `Obj.version(obj)`, which returns an `Obj.Version` carrying `automergeHeads`, and compare with `Obj.compareVersions` rather than by structural equality.

  Filter evaluation over a live entity, a raw Automerge document, and the `ObjectJSON` form now shares one AST walk (`makeFilterMatcher` in `@dxos/echo/internal`), so the three matchers can no longer drift. A filter property whose key starts with `@` addresses an annotation rather than data and is now ignored uniformly, and object meta is read only when a filter actually constrains it.

- ddc01c6: Record per-query metrics in ECHO (`queryMetrics`: fired, live, time to answer, items returned, grouped by query text) and show them in a revived devtools Queries card and a new Queries page, with slow queries colour-coded. Remove the unused `QueryInfo` type and `Stats.queries` field from `@dxos/devtools`.

### Patch Changes

- 066b35d: Move the devtools snapshot/feed/metadata responses and the invitation device profile to buf
  messages, and correct `ClientServices` to declare the buf shapes those methods carry. `@dxos/echo-client`
  no longer depends on `@dxos/codec-protobuf`. Gossip stays on protobuf.js: announcements cross the network
  between peers, and the two codecs frame an `Any` payload differently.
- dcf911b: ECHO internals cleanup, plus two serialization fixes.

  `Database.TypeId` now uses the registry key `@dxos/echo/Database/TypeId`. It previously shared `@dxos/echo/Database` with the `[ObjectDatabaseId]` accessor that every ECHO object carries, which made the two the same symbol and `Database.TypeId in obj` true for every object in the graph. `Database.isDatabase` was unaffected (it compares the value, not just the key), but a brand check written as a bare `in` test would have misfired. Consumers that import `Database.TypeId` need no change; only code that hard-coded `Symbol.for('@dxos/echo/Database')` to brand a database is affected.

  `Obj.toJSON` now emits `@deleted` for a tombstone. `Obj.fromJSON` already read the field, so a deleted object re-serialized through JSON (feed compaction, a snapshot hand-off) came back as a live object.

  `Obj.toJSON`'s documentation no longer claims to match `JSON.stringify(obj)` unconditionally: that holds for an in-memory object, but a database-backed object carries its own serializer, which omits `@uri` and leaves `Uint8Array` values unencoded. Unifying the two is left as a follow-up, since it changes what `JSON.stringify` emits for every database object.

  A write to a bound document now refreshes its proxy targets once rather than twice — the second pass re-read the object's full width with the narrowing scope already closed.

  Removed unused internals: the `objectData` debug symbol (use `Obj.toJSON`), and the dead `getObjectDocument`, `coreInspectLabel`, `isBehaviourAccessor` and throttling-bypass constants.

- 9817b6f: Release ECHO objects and their automerge documents once nothing holds them, so a space's client-side footprint tracks what is open rather than everything it has ever loaded.
- f38f3ae: Cancel in-flight object loads when a database is torn down, instead of raising an unhandled `RepoProxy` invariant violation.
- 99dcc7c: Fix writes that hung or were lost: `flush()` throws when a document creation or feed append cannot reach the host, a failed document creation is retried rather than dropping its object, failed feed appends back off instead of spinning or re-sending committed chunks, and objects created just before `Client.destroy()` reach the host.
- 49271cd: An object core whose linked document settled without the body now reports `isBodyAvailable: false`, and the read paths — query selection, filtering, every traversal, entity lookup and load resolution — check it instead of assuming a core has a structure. Such a core previously answered queries with an undefined structure, crashing any relation traversal (which scans every loaded core) with `TypeError: Cannot read properties of undefined (reading 'system')`. The core keeps its identity across the body arriving, at which point it becomes available and queries surface it.
- 0426925: Reopening a database no longer throws `invariant violation [!this._objects.has(id)]`. Closing the entity manager left object cores and the space root doc handle in place, so the next open re-created a core for every inline object over the surviving ones — blocking the space from opening.
- c8b7158: Fix quadratic-time feed append: `FeedHandle` was rebuilding its entire working-set array and id set on every append call, so appending N items to a feed cost O(n²) instead of O(n).
- 5cf307d: A change the host delivers to a document no longer counts as an unsaved local change, and `saveStateChanged` fires only when the set of unsaved documents changes. Before, every change on a handle was marked pending whatever its source, and every send reported the save state again, including sends that carried only subscription changes. Composer's sync status tracker flushes a space after that event settles, so under steady sync traffic it flushed every space twice a second.
- 1160094: Object core pinning no longer installs a timer per registry touch — a single sweep timer expires pins by monotonic last-touch timestamp, removing the dominant timer churn of a bulk object load. The debug plugin's schema table now owns the generator promise it starts: the row shows the work in flight, refuses a concurrent click, and reports a failure instead of leaving it unhandled.
- 2bb84d8: Stop charging index-query time to document hydration. A one-shot index query's 20s budget covered both the host round-trip and the hydration of every hit, so a single unavailable document failed the whole query as a `Timeout: index query` — naming the index, which had answered in microseconds. The budget now ends at the host's response, each hit is hydrated under its own bound, and a stall is reported as `index query result hydration`, naming the objects that did not load.
- 092f3be: Writing to an object whose type is not registered in the current runtime no longer throws `Schema not found in schema registry`. Such an object — one written before its type's version bump, or replicated from a peer carrying a type this runtime lacks — was readable, but assigning a property or inserting into an array failed; those writes now skip validation instead, as they already did for untyped objects.
- a53cabb: Registry-only queries are no longer forwarded to the remote query service. A query whose explicit `from` scopes contain no space or feed scope — e.g. `Query.select(...).from(Scope.registry())` — is answered entirely by the in-process registry source, so `IndexQuerySource` now resolves it locally instead of issuing a `QueryService.execQuery` round-trip.

  Previously such a query still went remote. Hosts that reject space-less queries (EDGE) failed it, and because query sources are merged fail-fast, that rejection discarded the registry source's correct results and failed the whole query — breaking every operation that resolves a type through the registry (`SpaceOperation.AddObject`, and so anything filing an object into the graph). Browser hosts masked it by returning empty for registry scopes.

  Mixed-scope queries (`Scope.space(), Scope.registry()`) are unchanged: they still query the index for the space part.

- 5a00dcb: Removed the 2-second per-hit budget on hydrating an index hit. It dropped any object whose load outran it, with only a log line, so a one-shot caller — an agent or an MCP tool, which unlike a reactive query gets no second pass — read the short result as the whole set. The load is now awaited to completion; hits the loader establishes are gone (deleted elsewhere, released, or behind a document url that no longer resolves) are still excluded, as before.
- f81a4f0: Closing a `RepoProxy` now rejects `whenReady()` with `RepoClosedError` for a document that was still loading, instead of leaving it pending forever.
- 6668dba: `RepoProxy.find`/`create` now throw a typed `RepoClosedError` instead of failing an invariant when the proxy is closing or closed, so work that outlives the client (query hydration, a graph rebuild on a timer) can recognise the teardown and abandon quietly.
- 4f55909: Collapse the routine editor into a single composite form (general fields, action, and trigger in one schema-driven form) and reuse it in the create-object dialog: picking a routine template now opens the full routine form over an unpersisted draft, persisted on Save. Routine templates scaffold enabled routines, since the dialog is now the review step.

  Connector sync becomes account-level: `ConnectorSpec.SyncInput` is now a shared schema (`{ connection, priority? }`) that every connector sync operation (Gmail, Google Calendar/Contacts, JMAP, Bluesky, Discord, GitHub, Linear, Slack, Trello) uses, fanning out over the connection's bindings via `Binding.syncAll`, with one routine per connection wrapping the connector's own operation. The fan-out isolates bindings: every binding runs to completion and its outcome is collected, so one broken target neither interrupts a concurrent sibling nor starves the queued rest, and a provider 401 is retagged for reauthentication whether it arrives as a typed failure or a defect (including one buried in a wrapper's `cause`). Deleting a connection now removes its sync routine, so no orphaned schedule keeps firing. The routine is offered through the create-routine form when connecting an account — single- and multi-target alike — instead of created silently; the sync runs when the routine is saved, a target's Sync button syncs its account with the pressed target first, and a deleted routine is re-offered through the form on the next sync press.

  Reading an unpersisted object no longer throws when one of its refs names a registry entry by type DXN rather than an object by entity id (`Ref.fromURI`). Off-database refs resolve against the link cache, which is keyed by entity id, so such a ref is now left unresolved instead of failing an invariant — the routine draft the create dialog renders binds its runnable operation that way.

- 63629c5: Fixed the sync progress indicator getting stuck showing "sync in progress" after replication had caught up, and collapsed a space's CRDT and feed backlogs into a single progress item.

  - `subscribeToSyncState` now re-establishes the feed sync-state stream after a reconnect (leader change) and clears the feed backlog while it is down — previously the stream died silently and every later document update re-published the last (non-zero) feed counts forever.
  - The space replication progress capability no longer stacks a subscription fiber per space on every spaces-subscription delivery (duplicate writers raced over one monitor key), drops the monitor for a space that leaves the list, and reconciles against a fresh `getSyncState` read every 10s so a missed update cannot outlive the backlog.
  - Documents and feed blocks now share one monitor per space; the breakdown (`4 CRDTs · ↓6 ↑2`) is rendered as the meter's note, which `ProgressMeter` previously ignored.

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
- Updated dependencies [2079755]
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
- Updated dependencies [2d9ecf8]
- Updated dependencies [1aabb03]
- Updated dependencies [d0beedc]
- Updated dependencies [731b264]
- Updated dependencies [a69d861]
- Updated dependencies [ba08e65]
- Updated dependencies [07565c8]
- Updated dependencies [5fcd238]
- Updated dependencies [5e8878c]
- Updated dependencies [ed9aeba]
- Updated dependencies [afe2e41]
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
- Updated dependencies [5c8d7ef]
- Updated dependencies [915db6a]
- Updated dependencies [6c25ed3]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [782a442]
- Updated dependencies [b02fe16]
- Updated dependencies [472ca95]
- Updated dependencies [252ca39]
- Updated dependencies [8fb29b3]
- Updated dependencies [c439ba0]
- Updated dependencies [6af130f]
- Updated dependencies [5cfa37d]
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
- Updated dependencies [84362af]
- Updated dependencies [9b0d4b5]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [967b130]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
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
- Updated dependencies [f3c02b3]
- Updated dependencies [256f286]
- Updated dependencies [4689d66]
- Updated dependencies [61becad]
- Updated dependencies [690dcaa]
- Updated dependencies [e207c68]
- Updated dependencies [5b504b4]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [17ed864]
- Updated dependencies [4864912]
- Updated dependencies [8967ed3]
- Updated dependencies [b125655]
- Updated dependencies [10defed]
- Updated dependencies [9e91762]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9a3f01e]
- Updated dependencies [631ade3]
- Updated dependencies [2b6eb8d]
- Updated dependencies [f8bfba0]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [56276cd]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [549e87c]
- Updated dependencies [0b2f04a]
- Updated dependencies [f3756d0]
- Updated dependencies [21edea0]
- Updated dependencies [fce2060]
- Updated dependencies [4fc8f3a]
- Updated dependencies [49e30c0]
- Updated dependencies [bda45ac]
- Updated dependencies [ec0803d]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [72b2984]
- Updated dependencies [693d1b4]
- Updated dependencies [32353e6]
- Updated dependencies [559acfa]
- Updated dependencies [e8088ea]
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
  - @dxos/echo-host@0.12.0
  - @dxos/index-core@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/tracing@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/debug@0.12.0
  - @dxos/context@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/blob@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/codec-protobuf@0.11.1
- @dxos/context@0.11.1
- @dxos/debug@0.11.1
- @dxos/echo@0.11.1
- @dxos/echo-host@0.11.1
- @dxos/echo-protocol@0.11.1
- @dxos/edge-client@0.11.1
- @dxos/effect@0.11.1
- @dxos/index-core@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/kv-store@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/protocols@0.11.1
- @dxos/sql-sqlite@0.11.1
- @dxos/teleport@0.11.1
- @dxos/tracing@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- a83d98a: Assigning a nested record read off a detached (never-added) object into a database-backed object now copies it by value, as it already did for records read off database-backed objects. Previously it threw `Object references must be wrapped with \`Ref.make\``, because the copy-on-assign path only recognized proxies from the database handler; callers had to spread by hand.
- 4f24c4e: `EchoDatabase.waitUntilHeadsReplicated` now also waits for the client's replica of the space root document to carry the given heads, so a query issued right after it sees the replicated objects instead of racing the client's routing table.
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
- Updated dependencies [ae18615]
- Updated dependencies [14983db]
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
- Updated dependencies [da66270]
- Updated dependencies [686fac1]
- Updated dependencies [08a3eea]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/async@0.11.0
  - @dxos/util@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/echo-host@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/index-core@0.11.0
  - @dxos/log@0.11.0
  - @dxos/edge-client@0.11.0
  - @dxos/codec-protobuf@0.11.0
  - @dxos/tracing@0.11.0
  - @dxos/teleport@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/echo-protocol@0.11.0
  - @dxos/kv-store@0.11.0
  - @dxos/sql-sqlite@0.11.0
  - @dxos/debug@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
