# @dxos/edge-client

## 0.18.0

### Patch Changes

- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [1ae3f18]
- Updated dependencies [b382ee0]
- Updated dependencies [02584ce]
- Updated dependencies [65b8f0d]
  - @dxos/protocols@0.18.0
  - @dxos/async@0.18.0
  - @dxos/credentials@0.18.0
  - @dxos/keyring@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/tracing@0.18.0
  - @dxos/context@0.18.0
  - @dxos/crypto@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- d65fd2a: An agent's admins keep their rights once EDGE checks them against the `IdentityAdmin` credentials the agent issues: an admin's Composer asks EDGE to make each member who can edit the agent's space one of its admins. Admins are only added; a member made a reader or removed stays an admin. `EdgeHttpClient` gains `getBrain` and `addBrainAdmin` for these calls.
- 6f6547f: DevTools has an Agent › HALO page: pick one of the agents you administer to see its identity, its admins, the spaces it is in and every credential in its HALO, read from EDGE with the new `EdgeHttpClient.getAgentHalo`. EDGE answers the agent's admins only. `@dxos/devtools` exports the page as `AgentHaloArticle` and the credentials table it shares with HALO › Credentials as `CredentialsTable`, which now leads with the credential's type and shows its id and issuer as hex rather than `[object Object]`. `JsonView` renders buf public keys and bigint timestamps, so a selected credential's details no longer fail with "Do not know how to serialize a BigInt".
- a245692: `EdgeHttpClient` gains named methods for the agent routes plugin-agent called by path: `provisionBrain`, `addBrainSpace`, `claimMailbox`, `releaseMailbox`, `getMailbox` and `sendMailboxEmail`. plugin-agent now calls those methods instead of building the paths and response schemas itself.

### Patch Changes

- 768db81: A connection sync that starts on EDGE before the client's new connection or binding has replicated there now waits for it, instead of finishing with nothing synced until the next scheduled run. `Binding.loadReplicated` loads such an object with a short retry in the run, then runs the operation again; it gives up once the object is several minutes old. A force-run of a remote trigger now carries the fire event's `data` to EDGE, so the pressed binding is synced first there too.
- Updated dependencies [a458aef]
- Updated dependencies [034e231]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [3aef671]
- Updated dependencies [ece15ab]
- Updated dependencies [c9c3867]
- Updated dependencies [768db81]
- Updated dependencies [e50d1e5]
  - @dxos/protocols@0.17.0
  - @dxos/context@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/util@0.17.0
  - @dxos/async@0.17.0
  - @dxos/credentials@0.17.0
  - @dxos/keyring@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/tracing@0.17.0
  - @dxos/crypto@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- @dxos/async@0.16.0
  - @dxos/context@0.16.0
  - @dxos/crypto@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/tracing@0.16.0
  - @dxos/util@0.16.0
  - @dxos/credentials@0.16.0
  - @dxos/keyring@0.16.0
  - @dxos/protocols@0.16.0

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

### Patch Changes

- d84f9b8: EDGE HTTP calls read each response body once instead of through a clone. WebKit never frees a cloned response whose other branch goes unread, so in Safari and the desktop app every EDGE response stayed in memory for the life of the page.
- Updated dependencies [0420f87]
- Updated dependencies [1e9c017]
- Updated dependencies [ef9aea9]
- Updated dependencies [37edd53]
  - @dxos/protocols@0.15.0
  - @dxos/async@0.15.0
  - @dxos/credentials@0.15.0
  - @dxos/keyring@0.15.0
  - @dxos/crypto@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/tracing@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [1819960]
  - @dxos/effect@0.14.0
  - @dxos/keyring@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/credentials@0.14.0
  - @dxos/async@0.14.0
  - @dxos/context@0.14.0
  - @dxos/crypto@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/tracing@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Minor Changes

- fe08304: The EDGE WebSocket now advertises the client's SDK version, sent as a `dxos-version.<semver>` entry in `Sec-WebSocket-Protocol` (prefix `EDGE_CLIENT_VERSION_PROTOCOL_PREFIX` from `@dxos/protocols`), so EDGE can tell which builds are connecting.
- 246ee3c: Add `@dxos/plugin-agent`, an agent that talks to people through any channel, remembers them as ECHO objects, reads every conversation turn into facts, relays messages, and keeps one-time and ongoing ("keep me posted") watches whose updates it writes from the conversation's context. Every subpath of the package is a namespace: `AgentState` and `AgentKnowledge` (each with a `Root` container), one per skill (`ConversationSkill`, `GoalsSkill`, `InterviewSkill`, `ModesSkill`, `NoteTakerSkill`, `RelaySkill`), and one per type and operation set.

  `@dxos/plugin-thread` channel backends can now open direct conversations (`openDirect`), post into threads (`threads.send`), run a connection (`connection.start`/`stop`/`status`), and return a send receipt. New operations `sendToChannel`, `openDirect`, `connectChannel`, `disconnectChannel` and `getChannelStatus` dispatch to them, and the handlers are published as the `ThreadOperationHandlerSet` subpath. The Discord and Slack plugins implement these backends.

  An agent prompt can name its sender: `AgentProcess` accepts `{ prompt, sender?, properties? }` as well as a bare prompt (`AgentInput`, `makeInputMessage`), `AgentService.Session.submitPrompt` and the assistant's request and session take a `sender`, and the model sees a named sender as `[From: <name>]`. `useChatProcessor` and `AiChatProcessor` take a `sender`, and `ChatThread` takes a `userHue`.

  `Agent.loadChat` no longer picks a chat bridged from an external conversation as the agent's primary chat, and finds chats with a child-of filter so it also works on EDGE. `Agent.makeInitialized` accepts a skill ref, and `Skill.makeRef` binds a database skill as-is and any other by registry URI.

  The `ProfileOf` relation moves from `@dxos/plugin-crm` to `@dxos/types` with its typename unchanged, so existing profiles still resolve. `EdgeHttpClient.request` makes an authenticated call to any EDGE route. `pipeline-rdf` exports `DEFAULT_MODEL`. `FormInlineAnnotation` now survives the JSON-schema round trip. A plugin that declares two modules with the same id now fails when it is constructed instead of silently dropping one.

### Patch Changes

- Updated dependencies [cb1e218]
- Updated dependencies [e99ee70]
- Updated dependencies [1894fc1]
  - @dxos/util@0.13.0
  - @dxos/async@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/tracing@0.13.0
  - @dxos/credentials@0.13.0
  - @dxos/keyring@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/crypto@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/node-std@0.13.0

## 0.12.0

### Minor Changes

- 23d2d8c: Both edge clients now acquire their auth challenge from `GET /auth` instead of provoking a 401. `BaseHttpClient` prefetched `/auth` and acted only on a failure; `EdgeClient` never touched `/auth` at all — it fired a GET at the `/ws/:identityDid/:peerKey` upgrade path purely to harvest that path's 401. Both produced a red `Failed to load resource: 401` in the browser console on every client boot, and a routine `auth.failure` in edge's audit trail, for an operation that succeeded.

  The shared `authenticateViaChallengeEndpoint` reads the challenge from either a 200 body (edge answers 200 for anonymous callers as of dxos/edge#775) or a `WWW-Authenticate` header, so this works against servers on either side of that change. Both clients keep their lazy 401-and-retry path for stale credentials.

  Three bugs fell out of the shared parser:

  - **Challenge lists were unparseable.** `WWW-Authenticate` carries a comma-separated list (RFC 9110 §11.6.1), but the old code asserted the header _started with_ `VerifiablePresentation challenge=`, so `Bearer realm="dxos", VerifiablePresentation …` — what edge emits whenever admin-key auth is also allowed — failed the invariant outright.
  - **Quotes were never stripped**, relying on `Buffer.from` silently discarding them.
  - **A dead protocol assignment** (`httpUrl.protocol = getEdgeUrlWithProtocol(...)`) assigned a whole URL string to `URL.protocol` and was silently ignored.

  `handleAuthChallenge` keeps its signature, and the 401 assertion is relaxed to accept either shape, so callers such as `plugin-payments` need no change. `EdgeCredentialsHeaderCodec` in `@dxos/protocols` is new: it owns the `Authorization` and `sec-websocket-protocol` encodings that were previously open-coded on both sides.

- 9d2466a: The MESH byte pipe is now WHATWG web streams rather than Node `Duplex`, and the browser-facing paths through it no longer use `Buffer`. The hypercore bridge still converts with `Buffer.from`, because hypercore requires it, and the node-only websocket upgrade path keeps `Buffer` deliberately.

  `WireProtocol.stream`, `TransportOptions.stream`, `Teleport.stream` and `Muxer.createStream()` now carry `{ readable: ReadableStream<T>; writable: WritableStream<T> }` — exported as `DuplexStream<T = Uint8Array>` from `@dxos/teleport` — instead of a `Duplex`. Cross-connect two of them with `connectDuplexStreams(a, b)` where you previously wrote `a.pipe(b).pipe(a)`; it returns a detach that stops both directions without ending either endpoint. The channel router — `Muxer.createPort()` and `RpcPort` — is unchanged.

  `WireProtocol` gains a `closed: Event<Error | undefined>`, since a web stream has no `close`/`error` events to listen to. Implementors outside this repo must supply it; a Teleport-backed protocol forwards `teleport.closed`.

  `TestStream` from `@dxos/async/testing` is no longer a `Duplex`: use `stream.readable` / `stream.writable` in place of `pipe`.

  Backpressure is preserved throughout and is now denominated in bytes: the framer reports it via `desiredSize` against a `ByteLengthQueuingStrategy`, the WebRTC transport via `bufferedAmount` / `bufferedAmountLow`, and the TCP transport via the socket's `drain`.

  Hypercore replication is unaffected. `@dxos/vendor-hypercore` dictates a Node stream, so `teleport-extension-replicator` keeps a single explicit `Duplex` bridge; that file and the Node-only TCP transport are the only places the stack still touches Node streams.

  `concatUint8Arrays` is added to `@dxos/util` as the `Buffer.concat` replacement.

  Space and device authentication now compares the auth nonce byte-wise rather than through
  `Buffer.prototype.equals`. The browser `buffer` polyfill's `isBuffer()` rejects a plain
  `Uint8Array` — which is what protobuf decoding yields for `credential.proof.nonce` — and threw
  `TypeError: Argument must be a Buffer`, failing every authentication and so blocking all feed
  replication in the browser. The remaining browser-reachable `Buffer` calls in `edge-client` are
  gone for the same reason: a Node `Buffer` is a `Uint8Array`, so one `instanceof` check covers both
  runtimes, and base64 is decoded with the protobuf wire codec already in use.

  Throughput: Node's web-stream primitives cost a promise and a microtask per chunk, so the framer alone measures ~5x slower than the `Duplex` it replaces (822k -> 126k frames/s at 64B). The full muxer stack peaks at ~27k frames/s, well below that ceiling, so the estimated end-to-end cost is ~18%. Frame batching and a manual pump were both tried and neither helps, because every producer awaits each send.

- cff311f: `dx registry publish --private` publishes a plugin to your own private registry, owned by your identity and never written to AT Protocol, and Plugins → Registry lists it for you alongside the public catalog. A sandbox can publish as you once you grant it account access, and the Composer Plugin project template now does so in the browser. `EdgeHttpClient` gains `uploadPrivatePluginBundle`, `getPrivateRegistryPlugins` and `createApiToken`.

### Patch Changes

- b0953f0: Pre-authenticate every EdgeHttpClient endpoint that the edge worker authenticates, so credentials go
  out with the first request instead of after a 401 challenge.
- 375b863: Proactively refresh the cached HTTP auth header shortly before the server-advertised challenge TTL elapses, instead of provoking a 401 once per window. `/auth` responses may now carry `expiresInMs` beside the challenge; against servers that do not advertise it, behavior is unchanged (refresh on 401 only).

  Signature change: `authenticateViaChallengeEndpoint` (public since the previous release train, introduced in #12541) now returns `{ presentation, expiresInMs }` instead of the bare presentation bytes — destructure `presentation` at call sites.

- 020af54: Bound inbound segmented-message reassembly in `WebSocketMuxer`. A peer that sends segments without ever setting the terminator flag previously drove unbounded per-channel memory growth. Accumulation is now capped per channel (32MB, `MAX_INBOUND_MESSAGE_BYTES`), by chunk count (`MAX_INBOUND_CHUNK_COUNT`) and across the muxer (`MAX_INBOUND_TOTAL_BYTES`); tripping a cap releases the channel's accumulator and throws `SegmentedMessageLimitError`, which the connection logs and drops.
- 4864912: `WebSocketMuxer.send` writes a segmented (16 KiB or larger) message in one run of its send task, a `DeferredTask`, and resolves right after its last segment. The task waits only while the socket is connecting or has over 1 MB buffered; before, every segment waited for its own timer turn. `destroy()` disposes the task's context, so no timer outlives the muxer, and any later send rejects. While a message waits, a later message from the same service waits behind it instead of overtaking it. `send` now rejects instead of hanging or dropping the message: with `WebSocketClosedError` on a closing or closed socket, or when the socket starts closing or the muxer is destroyed while the message waits; with the new `MessageTooLargeError` past Cloudflare's limit (1 MB sent whole, 32 MB segmented), where it used to log and drop; or with the error the socket's `send` threw. A throwing socket no longer stalls every later segmented send on that muxer. Once a message is cut off mid-sequence, later segmented sends on that muxer reject, because the receiver still holds its first segments. Past 255 services, channels are shared instead of wrapping onto a channel id already in use.

  The new `sendSync` writes every frame before it returns, with no queue, timer or back-pressure. It is for servers only, such as the EDGE router on workerd, since it holds the thread until the whole message is written; clients keep using `send`. It throws where `send` rejects, and throws instead of writing while `send` has messages queued.

  `EdgeWsConnection` no longer restarts a connection after heavy local work blocked its event loop for most of the 12 s keepalive window; the restart cost a re-handshake and failed the in-flight sync rounds. A stalled loop is excused only until three probes in a row go unanswered, so a dead socket is still restarted during long stretches of heavy work.

- 3e02201: Default service URLs follow the EDGE environment rename (DX-1150): the config preset and CLI profile
  templates gain `preview` (with `main` preserved as a deprecated alias of the same worker), the default
  edge URL moves to `https://preview.dxos.network`, and the Image/Introspect service defaults become the
  production hostnames (`image.dxos.network`, `introspect.dxos.network/mcp`), including
  `@dxos/edge-client`'s `DEFAULT_IMAGE_SERVICE_URL` (the retired `image-service-main` workers.dev
  name no longer resolves).
- dde6714: Report edge connection uptime as whole seconds, fixing the `invalid int32` error thrown when encoding `EdgeStatus`.
- 9d4dec3: Messages sent on an EDGE WebSocket that is still completing its handshake are now buffered and flushed on `open`, instead of throwing `InvalidStateError: Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.` (V0 path) or being silently dropped (muxer path). The queue is bounded at 256 messages and cleared on close.
- 4c52ca6: Chained `Effect.provide` calls are collapsed into a single `Layer.provideMerge`. Build order, override direction, memoisation and finaliser order are unchanged; this satisfies the `multipleEffectProvide` diagnostic and is not a runtime change.
- 5ceaf9c: EDGE HTTP requests now use the prefix-per-service paths (`/db`, `/identity`, `/compute`, `/blob`) instead of the legacy top-level ones, per `docs/design/system/http-route-migration.md` in `dxos/edge`.

  - `EdgeHttpClient`: `/spaces/*` → `/db/spaces/*`, `/identity/recover` → `/db/identity/recover`, `/agents/*` → `/identity/agents/*`, `/users/:did/agent/*` → `/identity/users/:did/agent/*`, `/functions/*` and `/workflows/*` → `/compute/*`, and `getBlobUrl` now returns `/blob/file/:key`.
  - `@dxos/plugin-wnfs` blockstore requests move from `/api/file` to `/blob/file`.

  Both forms answer on edge today, so this is not a breaking change for callers of these methods; `/oauth/*`, `/atproto/*`, `/registry/*`, `/status` and `/auth` are pinned and unchanged, and `/triggers/*` is left alone (it is not a migration target).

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

- bb94124: Run OAuth in the system browser on desktop, via a loopback callback server, so sign-in and integration flows work in the native app. Adds `NativeOAuth` to app-toolkit and a public `getAuthHeader()` to the EDGE HTTP clients.
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [6388838]
- Updated dependencies [e954c0f]
- Updated dependencies [9ef5485]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [b4ceea2]
- Updated dependencies [bdb02cd]
- Updated dependencies [48eb05d]
- Updated dependencies [73daef4]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [194b1d3]
- Updated dependencies [23d2d8c]
- Updated dependencies [782a442]
- Updated dependencies [472ca95]
- Updated dependencies [e56276b]
- Updated dependencies [967b130]
- Updated dependencies [882ac2a]
- Updated dependencies [3ea0b0f]
- Updated dependencies [ce194c0]
- Updated dependencies [4aa6a33]
- Updated dependencies [9d2466a]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [4689d66]
- Updated dependencies [e207c68]
- Updated dependencies [4663f24]
- Updated dependencies [2896a58]
- Updated dependencies [9e91762]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [f8bfba0]
- Updated dependencies [56276cd]
- Updated dependencies [e8088ea]
- Updated dependencies [1a3de22]
- Updated dependencies [85e6347]
- Updated dependencies [4da1052]
- Updated dependencies [6dadb41]
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/tracing@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/credentials@0.12.0
  - @dxos/context@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/keyring@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/crypto@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/context@0.11.1
- @dxos/credentials@0.11.1
- @dxos/crypto@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keyring@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/protocols@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Minor Changes

- 08a3eea: Plumb ephemeral trace events through the swarm (DX-1125).

  Adds tag-based broadcast pub/sub over the existing swarm messaging layer (spec 1): a message may carry `tags` instead of a single `recipient`, and a subscriber registers a tag set and receives any broadcast whose tags intersect (logical OR). New wire fields (`signal.Message.tags`, `signal.SubscribeMessagesRequest`, `messenger.Message.tags`, `SwarmRequest.SUBSCRIBE`/`subscribe_tags`) and a dedicated `onBroadcast` channel keep broadcasts off the point-to-point path.

  On top of that (spec 2), remote runtimes broadcast their ephemeral trace messages so clients can watch live progress: `Trace.messageToTags`/`Filter`/`matchesFilter`/`encodeTraceMessage`, a `SwarmTraceSink` producer, `Process.Monitor.subscribeToTraceMessages(filter)`, a `RemoteTraceMonitor` swarm source merged into the aggregate monitor, and a plugin-client consumer that projects remote `status.update` events into the progress registry.

### Patch Changes

- Updated dependencies [aea1e6e]
- Updated dependencies [3f1fc67]
- Updated dependencies [962c8cd]
- Updated dependencies [6a03a30]
- Updated dependencies [f6a01e3]
- Updated dependencies [c727a43]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [c727a43]
- Updated dependencies [08a3eea]
  - @dxos/async@0.11.0
  - @dxos/util@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/log@0.11.0
  - @dxos/credentials@0.11.0
  - @dxos/keyring@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/crypto@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
