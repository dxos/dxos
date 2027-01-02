# @dxos/protocols

## 0.18.0

### Minor Changes

- ac5df84: An operation that runs in a plugin bundle on EDGE gets the full `Agent.Service` from the EDGE process that hosts its session (`PluginProtocol.InvocationScope.agent`), and the bundle runs no process of its own. There, `Agent.running` answers an atom fixed at the time of the call rather than a live one, since a live atom would hold an RPC open past the invocation. `Agent.open` there takes no `provider`, `systemPrompt` or `location` and dies if given them, since EDGE opens a session's process as the session was created. `Agent.conversationService` is removed. The `ProcessProtocol` decoders are now `ProcessProtocolCodec` in `@dxos/compute-runtime/remote-process`, and `@dxos/agent-runtime` exports `prepareSessionDelegation` and `prepareAgentDelegation`.
  
  `Database.absorbWorkingSet` now waits until the documents a refresh delivered are integrated (`RepoProxy.integrated`), so a caller resolves the objects a nested call created instead of falling back to a lagging index.
- 296efd1: `PluginProtocol.Catalog` gains an optional `hooks` list of `HookRecord`s: the end-request hooks a plugin bundle's plugin contributes, each naming one of the catalog's operations. EDGE reads hooks only from catalogs, so a plugin's hooks keep firing after it is served from its bundle. A catalog without `hooks` has none.
- 4a8493f: echo-client's registry can now consult async sources for what it does not hold. `HypergraphImpl.registerRegistrySource(source)` takes a `RegistrySource` (`resolve(uri)`, and optionally `query(query)`) and replaces `registerTypeSource`. A registry query's `run()` asks the sources before it answers: by key, or, for a query that names none, by enumerating. A registry URI (`dxn:`) resolves through them too. `runSync()` and `results` still read only what the registry holds, and `@dxos/echo`'s `Registry` interface is unchanged. The compute runtime's `typeSource` option becomes `registrySource`. `describeTypes` now takes the type entities to describe rather than a database. The skill manager's `queryTypes` reads them with a registry-scoped database query, so it also lists types from the registry's sources.
  
  `PluginProtocol.Env` gains an optional `REGISTRY` (`PluginProtocol.Registry`). EDGE uses it to resolve and list the types, skills and operation records its enabled plugins publish, and a plugin bundle's host makes it the source of each invocation's registry. A skill bound by registry URI, `querySkills` and `queryTypes` then reach whichever plugin contributes the entity, not only the bundle's own. `TYPE_REGISTRY` remains for hosts published before `REGISTRY`.
- b382ee0: Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
  
  A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, runs any other plugin's through `COMPUTE`, and reaches the services only EDGE holds through `SERVICE_BROKER`, bound to its space; both are bindings in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.
  
  A plugin host now routes every call through its env bindings: other plugins' operations through `COMPUTE`, host services and other plugins' contracts through `SERVICE_BROKER`, and credentials through `CREDENTIALS_SERVICE`, whose request names its space. A nested call carries the caller's `InvocationContext` (`PluginProtocol.InvocationContext`); the access token service, working set and agent pass only to a call in the same space.
  
  `PluginProtocol.AgentService` replaces the flattened `AgentSession`: one method per verb. A plugin drives processes, including `spawn`, `enqueueMessage` and `setAlarm` on the session, through ProcessManager, whose targets are `{ spaceId, pid }`. `SessionControlRpcs` moves from `@dxos/agent-runtime` to `Agent` in `@dxos/compute`. `DiscordSource.DiscordHttp` is gone: a host serves Discord HTTP through `DiscordService.fetch`.
  
  Env bindings are renamed: `FUNCTIONS_AI_SERVICE` is `AI_SERVICE` for bundles and functions, a function's `ACCESS_TOKEN_SERVICE` is `CREDENTIALS_SERVICE`, and a bundle reads `REGISTRY` only, no longer `TYPE_REGISTRY`. EDGE still binds the old names for bundles built before this release, but a bundle built from this release needs an EDGE that serves the new ones, so deploy EDGE first.
  
  `Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.

### Patch Changes

- 1ae3f18: Past `maxTurns` (still unset by default), code mode gives the model calls without tools to write its answer, instead of ending the request on a fixed notice. The Skill Manager's `queryTypes` lists the skills that manage a type (`skills`), and the projects skill tells the model to use it, so a model creates a project with `projects-create` instead of building it by hand. A hook can now run on `failed-request`, when a turn fails with an error; plugin-agent uses it to tell a channel conversation that its request failed before it replied, instead of leaving it silent.
- 02584ce: "Report an issue" in the command palette files a Linear issue from one line, with optional details, severity, screenshot and debug logs, which are attached to the issue, and names the reporter. The report is saved locally and uploads in the background, with a toast for its progress, so submitting survives a reload or being offline. Dialogs such as search and the command palette open without a delay the first time. Binary values stored through `SqlService` stay binary instead of becoming base64 text.
- Updated dependencies [65b8f0d]
  - @dxos/async@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/context@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/timeframe@0.18.0
  - @dxos/util@0.18.0
  - @dxos/echo-memory@0.18.0

## 0.17.0

### Minor Changes

- a458aef: Add `@dxos/protocols/Awareness`, a gossip channel that shares a small, frequently changing value about an object (a caret, a pointer, a cell selection) with the other clients in its space. The surface defines the value's schema in its own coordinates; the channel throttles posts, re-announces state for late joiners and drops sessions that leave or stop answering. The editor's `SpaceAwarenessProvider` now runs on it and keeps its wire format, so text cursors work between old and new clients, and its posts now carry the member's `hue`.
- 66304b6: Plugin bundles on EDGE get a default file storage backend (EDGE plugins spec D-84). `PluginProtocol.Env` takes an optional `BLOB_SERVICE` binding to EDGE's hosted blob store; the host registers it as the default `edge` blob backend (`FunctionWrappingOptions.blobBackends`, new in `@dxos/compute-runtime`) and offers it as a `FileCapabilities.Backend` from a host plugin activated beside the bundle's own (`FileStorage`). plugin-file's `file.create*` operations no longer fail `NoBackendError` in a bundle, and no plugin has to contribute a backend on EDGE.
- 908c301: A plugin bundle on EDGE resolves types other plugins publish. A registry query for types by key (`Filter.and(Filter.type(Type.Type), Filter.key(typename))` over `Scope.registry()`) asks the type sources registered with `HypergraphImpl.registerTypeSource` (`@dxos/echo-client`) for the types the in-process registry lacks, and caches what they return there; with no source installed it behaves as before. `PluginProtocol.Env` gains `TYPE_REGISTRY`, EDGE's registry of published types, which the plugin host installs as a type source, so `space.queryObjects`, `space.addObject` and `space.addRelation` find types other plugins publish with the same query on a client and on EDGE.
- 78e96da: Plugin bundles on EDGE now get what operation-service gives a handler. `PluginProtocol.InvocationScope` carries the request context (conversation, origin, caller, trace sink and pids, cancellation, test id seed), the services only EDGE holds (`services`, a `ServiceHost` stub with service descriptors) and other plugins' operations (`operations`, an `OperationHost` stub). The protocol is versioned: `PluginProtocol.PROTOCOL_VERSION` is 2, `isSupported` and `scopeFor` let EDGE speak each bundle's version, `Catalog.protocolVersion` records it, and the main module `PluginLoader.workerCode` generates answers `protocolVersion()` from the vendored host (1 for a host that predates versioning).

  EDGE's plugin loader ships only the modules that run on workerd, leaving out browser-only bodies and the UI packages they vendor, and a plugin chunk that declares its own top-level `Map` (such as plugin-map's ECHO type) now loads instead of failing with "is not a constructor".

  Agent operations declare the types they write but plugin-agent does not register, so they run on EDGE, where a plugin bundle registers only its own types; before this, `agent.create` on EDGE failed with `Schema not registered Schema: org.dxos.type.instructions`.

  `dx` initializes the ECHO client only when a command first uses it, so a command that never uses it (such as `dx plugin list` or `dx registry publish --upload-only --edge-url <url>`) no longer waits for or fails with initialization. Breaking: `ClientService` now provides a handle rather than the client; resolve the client with `yield* ClientService.client`. `ClientService.layer` stays eager; the new `ClientService.layerLazy` initializes the client on first use. `ClientPlugin` gains `initializeOnUse`, which the CLI sets, and loses `awaitInitialization`.

- 5b4830e: Composer plugins run on EDGE. `@dxos/protocols` gains `PluginProtocol`, the typed contract between EDGE and a plugin's Dynamic Worker, and `@dxos/edge-compute/plugin-loader` turns one plugin bundle into the modules that worker loads; each plugin runs alone, with no other plugin's bundle beside it. `dx registry publish` checks the bundle with `@dxos/plugin-builder`'s `check-bundle` when the plugin installs it, and gains `--channel` and `--upload-only`. `@dxos/app-framework/vite-plugin/config` loads a `dx.config.ts` without pulling in Vite.
- ece15ab: Add the `IdentityAdmin` credential: an identity makes another identity its admin, one admin per credential, and keeps the grant in its HALO. `createIdentityAdminCredential` issues one, and `verifyIdentityAdmin` checks that the administered identity signed it.

### Patch Changes

- 500360c: Functions hosted on EDGE can fork feed branches. `FeedService.insertIntoFeed` in `@dxos/functions-runtime-cloudflare` now passes on the block ids and predecessors that EDGE's queue service reports, instead of returning nothing, so `Feed.fork` confirms a branch on EDGE as it does on a client. `EdgeFunctionEnv.QueueService.insertIntoQueue` may resolve to that `InsertIntoFeedResponse`.
- d95ffc3: Plugin operations now work when EDGE runs them from their own plugin bundles. An invocation's writes are saved even when its operation declares no `Database.Service`, so `tasks.move` and the Gmail, Calendar and JMAP materialize operations keep what they create. A bundle's skills keep `agentCanEnable`, so an agent can still enable them. Fixes in individual plugins:

  - `thread.createChannel` saves the channel in the space, and the feed backend loads the channel's feed before appending.
  - Markdown creates documents with an empty history.
  - Magazine's `loadPostContent` loads its post.
  - Loading an object by reference resolves its type from the type sources when the registry lacks it, so an object whose type another plugin publishes arrives with a schema.
  - Unsubscribing from a sender keeps the first skip filter, and plugin-inbox registers the `Tag` type it creates.

  plugin-google and plugin-jmap now ship EDGE bundles.

- Updated dependencies [034e231]
- Updated dependencies [3585abc]
- Updated dependencies [3aef671]
- Updated dependencies [c9c3867]
- Updated dependencies [768db81]
- Updated dependencies [e50d1e5]
  - @dxos/context@0.17.0
  - @dxos/echo-memory@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/util@0.17.0
  - @dxos/async@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/timeframe@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- @dxos/async@0.16.0
  - @dxos/context@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/timeframe@0.16.0
  - @dxos/util@0.16.0

## 0.15.0

### Minor Changes

- 0420f87: The EDGE websocket supports credit-based flow control, negotiated as the `edge-ws-v2` subprotocol.
  A client no longer runs arbitrarily far ahead of a router that cannot keep up, which previously
  drove the router into resets that silently dropped in-flight messages while the socket stayed open.
  Credit is per service channel, so a stalled replication sync no longer blocks presence or
  invitations on the same connection.

  `EdgeClient.createStream({ serviceId })` returns a `WritableStream<Message>` whose writes resolve
  only once their bytes reach the socket, so `writer.ready` reports whether EDGE is keeping up and
  `pipeTo` slows its source instead of buffering without bound. `EdgeClient.send` is unchanged and
  still returns without waiting.

  Credit is counted in bytes and in messages. `EDGE_FLOW_CONTROL_MAX_MESSAGES` bounds the messages one
  channel may have unacknowledged, since a byte window alone admits thousands of small replication
  frames and each is its own request downstream. `EDGE_FLOW_CONTROL_MAX_CONNECTION_MESSAGES` bounds the
  whole connection, since a channel is one space and a reconnect's feed burst across many spaces would
  otherwise put thousands of messages in flight to one router. A receiver rebuilt mid-connection asks
  for the sender's totals and rebases onto them, so a channel never stalls on grants counted from zero.

  EDGE can pause one channel whose replicator is overloaded: the client starts no new message on it
  until the pause ends, while its other channels keep flowing and the connection stays up.
  `EdgeClient.pausedUntil(serviceId)` reports a pause in effect.

  `WebSocketMuxer.receiveFrame` and `consumed` expose the credit loop to a muxer's owner, and `pause`
  lets it pause a peer's channel; `receiveData` keeps its signature for callers without flow control.

- 37edd53: Service-RPC timeouts name the call that timed out, e.g. `RPC timeout: DataService.getDocumentHeads`, instead of `RPC timeout: call`.

  - `@dxos/protocols`: `runServiceCall` now takes `(runtime, client, tag, payload, options?)` and uses the tag as the timeout label; payload and result types come from the client method. The old effect form is `runServiceEffect(runtime, effect, { label, timeout? })`, with `label` required.
  - `@dxos/devtools`: the Indexer card logs a failed heads comparison as a warning instead of reporting an exception for every space on every poll.

### Patch Changes

- ef9aea9: Errors are now matched by their declared name rather than the class name, so `ProtocolError` and `UnknownProtocolError` decode correctly, stale trigger references park, and the inbox AI gate recognizes a missing model in minified builds. `@dxos/eslint-plugin-rules` adds `no-error-class-name` to flag `SomeError.name` and `constructor.name === '…Error'` checks.
- Updated dependencies [1e9c017]
  - @dxos/async@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/timeframe@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [1819960]
  - @dxos/effect@0.14.0
  - @dxos/async@0.14.0
  - @dxos/context@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/timeframe@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [cb1e218]
- Updated dependencies [e99ee70]
- Updated dependencies [1894fc1]
  - @dxos/util@0.13.0
  - @dxos/async@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/timeframe@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0

## 0.12.0

### Minor Changes

- 6388838: **Breaking:** `EdgeFunctionEnv.DataService.getDocument` is replaced by `getDocuments`, which takes an array of ids and returns the documents that exist. A host implementing this interface must provide the batched form; the singular one is gone, because every call is a Durable Object round trip and a singular read invites a caller loop that costs one wake latency per document.
- e954c0f: Resolve `google.protobuf.Any` in the buf shape-compat layer, so every `protoMessage()` type encodes through buf, and move the ECHO metadata stores onto it.
- 9ef5485: Support the `preserveAny` encoding option in the buf shape-compat layer, and move the RPC envelope and reliable-payload codecs onto it.
- 22bea85: `@dxos/config` is converted to buf (`@bufbuild/protobuf`) and no longer depends on protobuf.js.

  **Breaking** (riding the minor, per the pre-1.0 policy): `defs` and `ConfigProto` now come from the buf-generated module, which renders nested
  types flat — `Runtime.Client.ServicesMode` is `Runtime_Client_ServicesMode`, and so on for every
  nested message and enum. Config _inputs_ (loaders, savers, the `Config` constructor) take the new
  `ConfigInit` type; `Config.values` is a buf message, so it carries `$typeName` and compares against
  `toJson(ConfigSchema, …)` rather than a plain object.

  `runtime.app.env` is a `google.protobuf.Struct`, so its values are typed `JsonValue` rather than
  `any`. `getEnvString(config, key)` reads a string out of it, returning `undefined` for any other
  JSON value.

  `validateConfig` normalises through `create(ConfigSchema, …)` instead of running the protobuf.js
  `verify` pass; field types are checked by the compiler through `ConfigInit`. Loaders that read
  untrusted YAML should validate as they parse.

  `@dxos/protocols` gains `bufMessage()` alongside `protoMessage()`: an Effect codec for a buf message
  type with the same wire format, used by `SystemService.getConfig`.

- b4ceea2: Service descriptors can now be resolved from buf, via the new `@dxos/protocols/buf-service` export. `getBufService(typeName)` returns a descriptor built from `DescService` that encodes payloads through the shape-compat layer, and it is interchangeable with the protobuf.js one inside a `ServiceBundle`.

  `@dxos/codec-protobuf` gains `ServiceDescriptorLike`, the contract a service bundle actually needs — `name`, `createClient`, `createServer`. `ServiceDescriptor` implements it, and `@dxos/rpc`'s `ServiceBundle` is typed against it, so `pb.Service` is no longer reachable from the RPC layer.

  Wire-visible change for anyone reading it: `Any.type_url` on the RPC service path now carries buf's dot-free `typeName` rather than protobuf.js's dot-prefixed `fullName`. Peers dispatch on `Request.method` and decode `payload.value` by the method's declared type, so this is inert across versions — asserted by fixtures pairing a legacy peer with a buf one in both directions. The dot-free form already matched everywhere else: `Codec.encode` has always written it, and the messaging and swarm paths compare against it exactly.

- bdb02cd: `@dxos/protocols` gains a `./buf-shape-compat` entry point: `encodeCompat` / `decodeCompat` encode and decode buf (`@bufbuild/protobuf`) messages using the same JS object shapes the protobuf.js codec produces, so call sites can move to buf one at a time without every substituted field (`PublicKey`, `PrivateKey`, `TimeframeVector`, `Struct`, `Timestamp`) changing type under them.

  A message carrying `google.protobuf.Any` throws `UnsupportedSubstitutionError` rather than encode a differently-shaped value: the protobuf.js version resolves the payload through the schema registry via an `@type` discriminator and honours the `preserve_any` field option, which needs a buf-side type registry.

  The keyring (`dxos.halo.keyring.KeyRecord`) and the SQLite heads store (`dxos.echo.query.Heads`) now encode through this layer. Neither message has substituted fields, so the wire format is unchanged — asserted byte-for-byte against the protobuf.js codec. The heads store no longer needs its lazy-codec workaround, since the buf codec loads in workerd.

  `@dxos/effect-proto` (private, unpublished) is removed; its only consumer was a `@dxos/react-ui-form` storybook, now driven by a hand-authored Effect Schema.

- 48eb05d: Route service RPC payloads through buf. `protoMessage()` resolves each type in a buf registry over
  the generated file descriptors and encodes via the shape-compat layer, which preserves the
  protobuf.js field shapes, so no call site changes. Types whose descriptors carry a transitive
  `google.protobuf.Any` stay on the protobuf.js codec — 31 of 46 route through buf today.

  Fixes a `google.protobuf.Struct` double-encoding bug in that layer: `protoc-gen-es` already types a
  Struct field as a plain `JsonObject`, so re-encoding it produced a Struct keyed `fields` and decoded
  valid legacy bytes to `{}`. It affected every service call, since `dxos.error.Error` carries the only
  Struct on the RPC error channel.

  `DevtoolsHost.subscribeToCredentialMessages` also moves to `bufMessage(SignedMessageSchema)`; its
  only handler is an unimplemented stub, so no consumer observes the type change.

- 73daef4: Send `dx account login --method passkey` to the auth origin rather than the hub's API host.

  A passkey is bound to the WebAuthn relying party it was registered against, and Composer pins that to `composer.space` rather than the page host, so only an origin under that domain can present one. The hub answers on its API host as well, where the prompt renders, returns 200, and then fails in the browser with `SecurityError` and nothing else to go on. MCP avoided this by pinning `DX_AUTH_BASE_URL` to a blessed hostname, an unwritten constraint each new caller had to rediscover.

  `Runtime.Services.Hub` gains `auth_url`, resolved by `Account.getAuthUrl` the same way `url` is resolved by `getHubUrl`: `DX_AUTH_URL`, then `runtime.services.hub.authUrl`, then `DEFAULT_AUTH_URL` (`https://account.composer.space`). The `dev` and `local` CLI profiles set it to the dev hub's own serving origin.

- fd23a8b: Dissolve `ClientServicesHost` and drive the client-services runtime through Effect layers and an in-process hook controller.

  - `@dxos/effect` gains a `Hook` module (`Hook.make`, `Hook.on`, `Hook.handler`, `Hook.subscribe`, `Hook.emit`, `Hook.Controller`, `Hook.makeController`, `Hook.controllerLayer`). `emit` awaits every handler, so an emit doubles as a barrier for the work it triggers.
  - `@dxos/client-services` replaces the hand-maintained open/close sequences with a lifecycle event chain (`StorageReady → IdentityLoaded → NetworkReady`, `IdentityBound`, `IdentityAvailable → DataSpacesReady`, `StackOpened`, plus `NetworkingEnabled`, `ProfileUpdated` and the `Closing → WipingStorage → Reset` chain). Each component opens on the event it depends on and closes in its layer finalizer, so open order comes from event causality and teardown from scope disposal. Platform inputs (edge clients, signal manager, transport factory) move into `ClientPlatformLayer`; logging, devtools and system services become stack layers with a push-based system status.
  - `ClientServicesHost` is gone: `ClientServicesLayer` composes the whole runtime, and `LocalClientServices`, the worker runtime and the test builder each compose the stack directly over a single runtime and their own SQLite layer.
  - `@dxos/worker-framework` owns session lifetime: the runtime scope lives until shutdown, a session scope is forked from it and closed when the tab releases its session lock, is superseded, or the worker shuts down. `WorkerSession` is inlined into the worker runtime as a scoped effect.
  - `WorkerService` is removed from `@dxos/protocols` and `@dxos/client-protocol`; tab↔worker session control is the framework's own protocol. `@dxos/client-protocol` adds `Rpc.serverLayer` / `layerClientServicesServer`, an effect-native RPC server over the ambient protocol. `@dxos/rpc` adds `RpcRouter`, which serves several rpc groups that come and go over one protocol, routing by longest tag prefix.
  - `@dxos/protocols` exports `normalizeHandlers`, which keys a class-backed implementation's rpc methods by tag and binds them. `RpcGroup.toLayer` otherwise reads own-enumerable properties and effect-rpc calls what it stored unbound, so serving a service tag directly hung every request whose handler touched `this` — including the status stream a tab waits for on boot. `@dxos/client-protocol` serves each service through `layerHandlersFromTag`, which applies it.
  - `@dxos/feed-store` closes the store from its layer finalizer rather than from the host.
  - Removes the `locks` packlet and the `@dxos/lock-file` dependency, and fixes an import cycle that left the bundled `@dxos/client-services` unable to build its RPC layer.

- 4e417e9: Delete the protobuf `service {}` definitions for `ContactsService`, `EdgeAgentService`,
  `DevicesService`, `NetworkService`, `InvitationsService`, `IdentityService`, `SystemService`,
  `LoggingService`, `FeedService`, and `QueryService` from `dxos/client/services.proto`,
  `dxos/client/logging.proto`, `dxos/client/feed.proto` (file removed entirely), and
  `dxos/echo/query.proto`, now that all ten are served entirely over `@effect/rpc`. Message
  types still shared outside the RPC boundary (`ContactBook`, `QueryEdgeStatusResponse`,
  `QueryAgentStatusResponse`, `Device`, `Invitation`, `Identity`, `NetworkStatus`, `Platform`,
  `LogEntry`, and the `QueryService` request/response types, among others) are unaffected and
  remain protobuf-encoded on the wire. Consumers that imported a generated proto service
  interface type for any of these ten services must use `@dxos/protocols/rpc`'s effect-rpc
  definitions instead. `@dxos/client-protocol`'s deprecated `ClientServices` map keeps its existing entries'
  signatures — each is now backed by a hand-written Promise/`Stream` interface with the same
  shape as before — except `ClientServices['ContactsService']`, which had no consumers and is
  removed.
- 194b1d3: Connect a Cloudflare account to Composer. The new Cloudflare connector runs Cloudflare's OAuth flow through EDGE and stores the grant under the `cloudflare.com` source, so anything resolving credentials through `CredentialsService` can call the Cloudflare v4 API on the user's behalf. The grant covers the deploy path — Workers scripts, bindings, routes, tail and observability, KV, R2, D1, Queues, Pipelines, Vectorize, Hyperdrive, Secrets Store, Workers AI and Containers — with only the identity reads required, so a user can decline whatever they do not use. Picking a connector that needs no credentials now starts its OAuth flow immediately instead of asking for a second confirmation. Removes the deprecated `OAuthProvider.BLUESKY` member, superseded by `OAuthProvider.ATPROTO` since April; nothing has requested a flow under the old value since June, and legacy `'bluesky'` connector ids on existing connections are unaffected.
- 23d2d8c: Both edge clients now acquire their auth challenge from `GET /auth` instead of provoking a 401. `BaseHttpClient` prefetched `/auth` and acted only on a failure; `EdgeClient` never touched `/auth` at all — it fired a GET at the `/ws/:identityDid/:peerKey` upgrade path purely to harvest that path's 401. Both produced a red `Failed to load resource: 401` in the browser console on every client boot, and a routine `auth.failure` in edge's audit trail, for an operation that succeeded.

  The shared `authenticateViaChallengeEndpoint` reads the challenge from either a 200 body (edge answers 200 for anonymous callers as of dxos/edge#775) or a `WWW-Authenticate` header, so this works against servers on either side of that change. Both clients keep their lazy 401-and-retry path for stale credentials.

  Three bugs fell out of the shared parser:

  - **Challenge lists were unparseable.** `WWW-Authenticate` carries a comma-separated list (RFC 9110 §11.6.1), but the old code asserted the header _started with_ `VerifiablePresentation challenge=`, so `Bearer realm="dxos", VerifiablePresentation …` — what edge emits whenever admin-key auth is also allowed — failed the invariant outright.
  - **Quotes were never stripped**, relying on `Buffer.from` silently discarding them.
  - **A dead protocol assignment** (`httpUrl.protocol = getEdgeUrlWithProtocol(...)`) assigned a whole URL string to `URL.protocol` and was silently ignored.

  `handleAuthChallenge` keeps its signature, and the 401 assertion is relaxed to accept either shape, so callers such as `plugin-payments` need no change. `EdgeCredentialsHeaderCodec` in `@dxos/protocols` is new: it owns the `Authorization` and `sec-websocket-protocol` encodings that were previously open-coded on both sides.

- e56276b: Finishes the client-services protobuf-removal pass for the last three services —
  `DataService`, `DevtoolsHost`, `SpacesService` — completing the effect-rpc conversion for all
  13 client services. Inlines the remaining `protoMessage`-wrapped payloads that had no shared
  consumers outside the RPC boundary (`DataService`'s `BatchedDocumentUpdates`/`SpaceSyncState`;
  `DevtoolsHost`'s `Event`, `StorageInfo`, `GetSnapshotsResponse`, `SubscribeToFeedsResponse`,
  `SubscribeToSignalStatusResponse`) as Effect schemas, and deletes every proto message body and
  `service {}` block left dead by this and earlier partial-inlining passes — `dxos/echo/service.proto`
  is removed outright, and `dxos/devtools/host.proto`/`dxos/client/services.proto` keep only the
  handful of messages still embedding un-inlinable proto substitutions (`Timeframe`, etc.).
  `ClientServices.DataService`/`DevtoolsHost`/`SpacesService` are now typed via hand-written
  Promise/Stream interfaces instead of generated protobuf service types.
- 3ea0b0f: Invitation codes can have a capacity and a vanity prefix, so one code such as `SF-MEETUP-7K2Q` can sign up up to 100 people at an event.

  `InvitationCodeSchema` accepts vanity codes (letters, digits and hyphens, any case, 8–50 characters). `AdminCreateInvitationCodesRequestSchema` gains `planName`, `maxRedemptions` (1–100) and `prefix`, and refuses a batch of vanity codes or a plan on a multi-use code. `AdminListInvitationCodesResponse` rows carry optional `maxRedemptions` and `redemptionCount`.

  `Account.isValidAccessCodeFormat` accepts vanity codes, so the welcome screen and `dx` signup no longer reject them before they reach the hub. Codes are still sent without hyphens and in upper case.

- 4689d66: **Breaking:** the RPC service contract (`RequestOptions`, `AnyEnvelope`, `TaggedType`, `ServiceBackend`, `ServiceProvider`, `ServiceDescriptorLike`) now lives in `@dxos/protocols/service-contract`; import it from there instead of `@dxos/codec-protobuf`. `ServiceDescriptorLike.createClient`/`createServer` take the compat layer's `CompatOptions` rather than protobuf.js's `EncodingOptions`, and `@dxos/codec-protobuf`'s `ServiceDescriptor.createClient` is declared to return the service type alone rather than intersected with its internal stub holder.

  `@dxos/rpc`, `@dxos/client-protocol`, `@dxos/messaging` and `@dxos/blade-runner` no longer depend on `@dxos/codec-protobuf`.

- 4663f24: Remove the `@dxos/teleport-extension-object-sync` package and the blob-sync teleport extension it
  implemented (peer-to-peer sync of opaque binary blobs), which had no active feature depending on
  it. `SpaceManager`/`SpaceProtocol` no longer accept or thread a `blobStore` option, and
  `DevtoolsHost.getBlobs` (and the devtools "Blobs" panel) are removed along with the underlying
  `dxos.echo.blob`/`dxos.mesh.teleport.blobsync` protobuf definitions. Also deletes 22 other
  protobuf `.proto` files under `@dxos/protocols` (KUBE/DXNS/bot-daemon/pre-Automerge-era message
  and service definitions) confirmed to have zero consumers anywhere in the codebase.
- 2896a58: Delete four more protobuf definitions confirmed to be entirely dead: `value.proto` (`Value`/`Stats`,
  never used as a field type anywhere), `echo/filter.proto` (`Filter`/`QueryOptions`, only reachable via
  `QueryRequest`'s `@deprecated` `filter` field, which no caller ever set and no handler ever read),
  `echo/model/document.proto` (the pre-Automerge DocumentModel mutation format), and `EchoObjectBatch`
  from `echo/object.proto` (`EchoObject`/`MutationMeta` in the same file are still live and unaffected).

  This also removes the now-provably-dead call chain each one anchored: `FeedMessage.Payload`'s `data`
  variant and the `DataMessage` message it carried (superseded entirely by direct Automerge persistence —
  no feed-writer in the repo ever constructed one), and `SpaceCache`/`SpaceMetadata.cache` (populated by
  `IMetadataStore.setCache`, which had zero call sites) along with the `Space.cache` RPC response field
  it fed, since space cache was never actually written by any code path.

- 9e91762: Recovery credentials can be labelled, told apart by kind, and revoked from Composer.

  `dxos.halo.credentials.IdentityRecovery` gains `label` and `kind` (`PASSKEY`, `RECOVERY_CODE`, `OAUTH`), so a management surface can distinguish a passkey from a recovery code rather than showing a column of identical dates. Both are set at creation: the passkey flow derives a default label from the platform, the recovery-code flow labels itself.

  A new `dxos.halo.credentials.IdentityRecoveryRevoked` assertion cancels a recovery credential. It is written to the identity's own control feed, mirroring how `SpaceDeleted` tombstones a space — the feed is append-only, so the original credential stays and the revocation marks it spent, and it replicates to the user's other devices. `IdentityService.revokeRecoveryCredential` writes it and refuses the last un-revoked credential.

  `Identity.Credential` gains an optional `recovery` field (`lookupKey`, `label`, `kind`, `revoked`) so consumers of the public HALO view can render and revoke without reaching into protobuf assertions.

- 3e08678: Rename the WebRTC bridge to `RTCService` and transfer the `RTCDataChannel` to the worker instead of relaying every packet through RPC.

  `RTCDataChannel` is a transferable object on every platform we support, so the tab now hands the established channel straight to the worker and the worker reads and writes it directly. Only signalling crosses the rpc boundary. `RTCService.open` takes the caller's end of a dedicated `MessageChannel` as part of its payload (transferred via effect's worker protocol) and posts the channel to it; the response stream is now purely a stream of signalling messages. The channel cannot ride that stream — a browser only allows an `RTCDataChannel` to be transferred in the task it was created in, and a stream chunk is encoded and sent a task later.

  Removed with it: the `sendData` rpc and its `DataRequest` message, the `BridgeEvent` data/connection-state events, and the duplex relay and manual backpressure callbacks that existed on both sides to carry them. The channel's own send buffer is now the only flow-control signal, applied by a single shared `bindDataChannel` helper used by the direct and proxied transports alike.

  A transferred channel does not deliver its events in the order the creating context would have seen, so that helper attaches the two directions separately: it starts reading on whichever of the first message or the `open` event arrives first, since dropping that first frame stalls the wire protocol's handshake for good, and it starts writing only once the channel is really open, since `send` throws while it is still connecting. A `*.browser.test.ts` suite covers the handover end to end against real Chromium WebRTC and a real worker, and unit tests pin each of those orderings.

  Breaking for embedders that wire the worker themselves:

  - `@dxos/protocols/rpc`: `BridgeService` → `RTCService`; its proto payloads moved from `dxos.mesh.bridge` to `dxos.mesh.rtc` and the `dxos.mesh.bridge.BridgeService` protobuf service is gone (the surface is effect-rpc only).
  - `@dxos/network-manager`: `RtcTransportService` → `RtcService`, now implementing the effect-rpc handlers directly; `RtcTransportProxyFactory.setBridgeService` → `setRtcService`, which takes an `RTCService.Client` rather than a proto-shaped service. `TransportKind.WEB_RTC_PROXY` is gone — the proxy transport needs a real browser now, so it is covered by the browser suite rather than the node `TestBuilder`.
  - `@dxos/client-protocol`: `serveBridgeService`/`makeBridgeServiceClient`/`makeBridgeServiceClientOverProtocol` → `serveRtcService`/`makeRtcServiceClient`/`makeRtcServiceClientOverProtocol`, the latter two now scoped effects rather than promises.
  - `@dxos/client-services`: `WorkerSession.bridgeService` → `rtcService`, `WorkerRuntimeService.connectWebrtcBridge` → `connectWebrtc`.

- f8bfba0: Anchor spaces on a space root document, behind `DX_AUTOMERGE_CREDENTIALS`.

  Off by default: a space keeps its key-derived id and its hypercore control feed, as before.
  Setting `DX_AUTOMERGE_CREDENTIALS=1` (config `runtime.client.automergeCredentials`) opts a client
  in, and then a new space takes its id from an immutable root document rather than from the space
  key and carries it in `SpaceMetadata.space_id`, credentials are mirrored into a credentials
  document, and a legacy space is migrated onto a root when it loads, keeping its id.
  `SpaceMember` credentials gain `space_root_url`, so an admitted member can find the root from its
  admission alone. `createSpace` still takes `useSpaceRootDocument` to override the flag per space.

### Patch Changes

- a069511: Move the identity, contacts, devices and spaces service RPCs to buf messages, and correct
  `ClientServices` to declare the buf shapes those methods actually carry. The credential subsystem
  keeps its protobuf.js shapes — the payloads cross the RPC boundary as their shared wire bytes — so
  `@dxos/client`'s public API is unchanged.
- 066b35d: Move the devtools snapshot/feed/metadata responses and the invitation device profile to buf
  messages, and correct `ClientServices` to declare the buf shapes those methods carry. `@dxos/echo-client`
  no longer depends on `@dxos/codec-protobuf`. Gossip stays on protobuf.js: announcements cross the network
  between peers, and the two codecs frame an `Any` payload differently.
- e207c68: The queue replicator service id now encodes the space id ahead of the namespace — `queue-replicator:{spaceId}:{namespace}` — matching every other replicator, which puts the space id first.

  `FeedProtocol.decodeServiceId` accepts both orderings, telling them apart by which segment is a valid space id, so no version marker is needed and clients on the old encoding keep working. The inbound path on the client only reads the service name (`serviceId.split(':')[0]`) and takes the space and namespace from the payload, so a peer decoding an id it did not encode is unaffected in either direction; there is no rollout ordering constraint.

  Why it matters: EDGE could not read the addressed space at a shared segment index, so every queue replicator frame — its highest-volume inbound path — fell through to a KV lookup per frame inside the router Durable Object's critical section, and was metered against the identity's HALO space instead of the space it addressed.

- 2df0297: Client service RPCs are registered with an `RpcRouter` at the bottom of the client-services layer stack instead of being enumerated per connection.

  `RpcRouter` is now a registry of rpc groups that any number of transports serve: `RpcRouter.layer` provides it with no transport, `RpcRouter.layerTransport` attaches the ambient `RpcServer.Protocol`, and a group registered before or after a transport is attached is served either way. A registration can carry an in-process client, and `RpcRouter.client` merges those into one tag-keyed surface with no wire hop.

  Each service registers itself: `RegisterService(rpc, tag)` (`@dxos/client-protocol`) is a layer requiring the service's handler tag and the router, kept separate from the layer that creates the handler. `ServiceStack` is now the whole stack — the components with the RPC services over them — so the per-connection lists are gone along with `layerClientServicesServer`, `layerHandlersFromTag` and `handlersFromStack`: a worker session builds `RpcRouter.layerTransport` over its protocol, and in-process consumers (`LocalClientServices`, diagnostics, tests) source their handlers from the router through `makeClientServicesRpcFromRouter`. `SystemService` depends on the router rather than on every other service tag.

  Also in this change:

  - One open/close state machine backs every transport server in `@dxos/client-protocol`'s `Rpc`, so concurrent opens cannot build two runtimes and a close during startup disposes the runtime that startup created.
  - `normalizeHandlers` resolves each method per call, so an implementation replaced after registration serves subsequent requests.
  - `ServiceContext.services` (test builder) is replaced by the scoped `ServiceContext.rpc`, and `TestBuilder.createClientServer` returns an `Rpc.GroupServer` served off the host's router.

- 85e6347: Distinguish a rejected email login token from a recovery that failed for another reason, so a backend failure is no longer reported as an expired link.
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [fd23a8b]
- Updated dependencies [782a442]
- Updated dependencies [472ca95]
- Updated dependencies [967b130]
- Updated dependencies [882ac2a]
- Updated dependencies [ce194c0]
- Updated dependencies [9d2466a]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [56276cd]
- Updated dependencies [e8088ea]
- Updated dependencies [1a3de22]
- Updated dependencies [6dadb41]
  - @dxos/effect@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/context@0.12.0
  - @dxos/timeframe@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/codec-protobuf@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/timeframe@0.11.1

## 0.11.0

### Minor Changes

- 962c8cd: Delete the redundant `dxos.iframe.WorkerService` protobuf service (and its `StartRequest` message) now that the tab→worker control channel is defined and served via effect-rpc (`WorkerService` in `@dxos/protocols/rpc`, over the app `MessagePort`). Also removes the now-unused `iframeServiceBundle` and `workerServiceBundle` exports from `@dxos/client-protocol` (they had no consumers). The `dxos.mesh.bridge.BridgeService` and `dxos.iframe.AppService`/`ShellService` protobuf definitions are retained — they are still used by the WebRTC transport bridge and the shell↔app iframe transport respectively.
- c727a43: Google OAuth access tokens are no longer replicated through ECHO. EDGE stores the granted token and
  returns a `MANAGED_ACCESS_TOKEN` placeholder in its place, which `Credential.CredentialsService`
  resolves transparently — consumers no longer see whether a credential came from the space or from
  EDGE. `CredentialQuery` gains `accessTokenId` so a specific `AccessToken` can be looked up rather
  than any credential for a service, which also fixes a by-service lookup that picked arbitrarily among
  a space's several connections to the same provider. `OnTokenCreated` and `TestConnection` now take
  `Credential.CredentialsService` in their requirement channel rather than reading `accessToken.token`.
  Existing connections keep working until their token expires; re-authenticating migrates them.
- c727a43: Deployed functions can now resolve server-custodied access tokens. A function has no identity to
  authenticate to EDGE's `/oauth/token` with, so `EdgeFunctionEnv.Env` gains an optional
  `ACCESS_TOKEN_SERVICE` binding that the runtime turns into a `Credential.AccessTokenResolver`. The
  binding is created bound to the invocation's space, so a function can only reach credentials for the
  space it runs in. Built-in operations run in a separate worker that does not yet receive the binding
  and so cannot resolve a managed token; EDGE must supply it there before enrolling a provider whose
  operations run server-side.
- 08a3eea: Plumb ephemeral trace events through the swarm (DX-1125).

  Adds tag-based broadcast pub/sub over the existing swarm messaging layer (spec 1): a message may carry `tags` instead of a single `recipient`, and a subscriber registers a tag set and receives any broadcast whose tags intersect (logical OR). New wire fields (`signal.Message.tags`, `signal.SubscribeMessagesRequest`, `messenger.Message.tags`, `SwarmRequest.SUBSCRIBE`/`subscribe_tags`) and a dedicated `onBroadcast` channel keep broadcasts off the point-to-point path.

  On top of that (spec 2), remote runtimes broadcast their ephemeral trace messages so clients can watch live progress: `Trace.messageToTags`/`Filter`/`matchesFilter`/`encodeTraceMessage`, a `SwarmTraceSink` producer, `Process.Monitor.subscribeToTraceMessages(filter)`, a `RemoteTraceMonitor` swarm source merged into the aggregate monitor, and a plugin-client consumer that projects remote `status.update` events into the progress registry.

### Patch Changes

- 114fb98: Fix corruption of large query results containing emoji or other astral characters. The `QueryService` RPC now encodes its payloads with Effect schemas instead of protobuf, avoiding a `@protobufjs/utf8` bug that injected a lone surrogate into string fields larger than 8KB and broke object hydration.
- b591791: Add an in-app `@dxos/log` viewer (new `@dxos/react-ui-debug` `LogPanel`) so logs can be filtered, level-configured, and copied without opening DevTools; plugin-debug surfaces it as an R0 companion tab and a status-bar popover, and the devtools performance panel reuses the same component. Make the devtools `subscribeToFeeds`/`subscribeToSpaces` `feedKeys`/`spaceKeys` payload fields optional, fixing a Storage-panel schema decode error on empty subscriptions. Reimplement the devtools performance `Panel` and `PanelContainer` on the shared `@dxos/react-ui` `Panel` primitive.
- Updated dependencies [6a03a30]
  - @dxos/keys@0.11.0
  - @dxos/codec-protobuf@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/timeframe@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
