# @dxos/edge-compute

## 0.18.0

### Minor Changes

- 24286eb: Runtime support for cloud coding:
  
  - `@dxos/edge-compute/host-process-manager`: `HostProcessManager.makeControl` is the full `RemoteProcessManager.Control` over EDGE's `@dxos/compute/Process.ManagerService` host service (adding `list`, `status` and `terminate`, and forwarding the process key on `spawn`), and `HostProcessManager.make` builds the `Process.ManagerService` the Cloudflare plugin host gives every bundle, for processes in the invocation's space on EDGE.
  - `SandboxService` can start a job: a command in an EDGE sandbox with its stdin open, whose output streams out and resumes from offsets, and which can be signalled. A later call re-attaches to it by id.
  - EDGE functions get `Credential.AccessTokenResolver` on its own, and the resolver can ask EDGE to exchange a managed token's grant again when the provider refused the stored token.
- b382ee0: Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
  
  A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, runs any other plugin's through `COMPUTE`, and reaches the services only EDGE holds through `SERVICE_BROKER`, bound to its space; both are bindings in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.
  
  A plugin host now routes every call through its env bindings: other plugins' operations through `COMPUTE`, host services and other plugins' contracts through `SERVICE_BROKER`, and credentials through `CREDENTIALS_SERVICE`, whose request names its space. A nested call carries the caller's `InvocationContext` (`PluginProtocol.InvocationContext`); the access token service, working set and agent pass only to a call in the same space.
  
  `PluginProtocol.AgentService` replaces the flattened `AgentSession`: one method per verb. A plugin drives processes, including `spawn`, `enqueueMessage` and `setAlarm` on the session, through ProcessManager, whose targets are `{ spaceId, pid }`. `SessionControlRpcs` moves from `@dxos/agent-runtime` to `Agent` in `@dxos/compute`. `DiscordSource.DiscordHttp` is gone: a host serves Discord HTTP through `DiscordService.fetch`.
  
  Env bindings are renamed: `FUNCTIONS_AI_SERVICE` is `AI_SERVICE` for bundles and functions, a function's `ACCESS_TOKEN_SERVICE` is `CREDENTIALS_SERVICE`, and a bundle reads `REGISTRY` only, no longer `TYPE_REGISTRY`. EDGE still binds the old names for bundles built before this release, but a bundle built from this release needs an EDGE that serves the new ones, so deploy EDGE first.
  
  `Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.
- 3d2162a: Scripts can import a space's types and operations by DXN with an import attribute, such as `import Contact from 'dxn:com.example.type.contact' with { type: 'dx-type' }` or `with { type: 'dx-operation' }`, which binds the Type entity or the `Operation.Definition` the space holds. A script run in Composer resolves them when it runs; a deployed function resolves them when it is bundled. The bundled `esbuild-wasm` is updated to 0.28.2.
- 8d94d3b: Fix script deploy from Composer: a deploy bundles against the script runtime served by the EDGE it deploys to (`<edge>/compute/script-runtime/`). The Data Generator template now uses `@dxos/compute/Operation` instead of the removed `dxos:functions` API, so it deploys again. `@dxos/edge-compute/bundler` exports `getScriptRuntimeUrl`, which derives that URL from an EDGE URL. `@dxos/edge-compute/script-runtime` exports the runtime's module list (`SCRIPT_RUNTIME_PACKAGES`) and `getMissingScriptRuntimeDependencies`, which checks that the package building the runtime declares every runtime package; `@dxos/edge-compute/native` exports the builder, `buildScriptRuntime`.
  
  Breaking: script deploy from Composer needs an EDGE whose compute-service serves `/compute/script-runtime/` (dxos/edge#1598). Against an older EDGE it fails at bundling, so update EDGE first. `bundleFunction` from `@dxos/edge-compute/bundler` now requires a `runtimeUrl`, and keeps `node:*` and `cloudflare:*` imports external.

### Patch Changes

- ac5df84: An operation that runs in a plugin bundle on EDGE gets the full `Agent.Service` from the EDGE process that hosts its session (`PluginProtocol.InvocationScope.agent`), and the bundle runs no process of its own. There, `Agent.running` answers an atom fixed at the time of the call rather than a live one, since a live atom would hold an RPC open past the invocation. `Agent.open` there takes no `provider`, `systemPrompt` or `location` and dies if given them, since EDGE opens a session's process as the session was created. `Agent.conversationService` is removed. The `ProcessProtocol` decoders are now `ProcessProtocolCodec` in `@dxos/compute-runtime/remote-process`, and `@dxos/agent-runtime` exports `prepareSessionDelegation` and `prepareAgentDelegation`.
  
  `Database.absorbWorkingSet` now waits until the documents a refresh delivered are integrated (`RepoProxy.integrated`), so a caller resolves the objects a nested call created instead of falling back to a lagging index.
- ede3361: EDGE's script runtime serves `@dxos/pipeline-support`, `@dxos/pipeline-email` and `@dxos/echo-memory`, so a pipeline built from the script examples deploys to EDGE.
- 3094061: A pipeline with a remote trigger runs on EDGE: enabling it publishes its script as a function and points the remote trigger at it, and EDGE's script runtime now serves `@dxos/pipeline`.
- 23ae207: EDGE's script runtime now serves `@dxos/extractor-lib`, so a script that imports it runs on EDGE as it does in the app, and the Create function tool names only packages both runtimes serve. The Debug plugin can add a sample space's mail to a mailbox, and a routine's Items tab is hidden while its per-item view is broken.
- Updated dependencies [7f6439e]
- Updated dependencies [ac46f00]
- Updated dependencies [e5add47]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [bc5e2ab]
- Updated dependencies [70fd4dc]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [d6ea4ea]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [a5df320]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [ab30077]
- Updated dependencies [56b78ea]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [a4e80a1]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [0665bc9]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [97e4a7d]
- Updated dependencies [1f7cddc]
- Updated dependencies [6f5a3c5]
- Updated dependencies [be7d2db]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [664db09]
- Updated dependencies [06e681f]
- Updated dependencies [48c6e00]
- Updated dependencies [d57c4d2]
- Updated dependencies [94efc6d]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
- Updated dependencies [5780381]
- Updated dependencies [7690d3c]
- Updated dependencies [5080a7d]
- Updated dependencies [02584ce]
- Updated dependencies [6dc833e]
- Updated dependencies [807392a]
- Updated dependencies [52a4d2f]
- Updated dependencies [2718cd4]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [41b45cf]
- Updated dependencies [c9e6cdc]
- Updated dependencies [545ec28]
- Updated dependencies [2752812]
- Updated dependencies [65b8f0d]
  - @dxos/compute@0.18.0
  - @dxos/compute-runtime@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/client@0.18.0
  - @dxos/functions-runtime-cloudflare@0.18.0
  - @dxos/edge-client@0.18.0
  - @dxos/effect@0.18.0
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

- 78e96da: Plugin bundles on EDGE now get what operation-service gives a handler. `PluginProtocol.InvocationScope` carries the request context (conversation, origin, caller, trace sink and pids, cancellation, test id seed), the services only EDGE holds (`services`, a `ServiceHost` stub with service descriptors) and other plugins' operations (`operations`, an `OperationHost` stub). The protocol is versioned: `PluginProtocol.PROTOCOL_VERSION` is 2, `isSupported` and `scopeFor` let EDGE speak each bundle's version, `Catalog.protocolVersion` records it, and the main module `PluginLoader.workerCode` generates answers `protocolVersion()` from the vendored host (1 for a host that predates versioning).

  EDGE's plugin loader ships only the modules that run on workerd, leaving out browser-only bodies and the UI packages they vendor, and a plugin chunk that declares its own top-level `Map` (such as plugin-map's ECHO type) now loads instead of failing with "is not a constructor".

  Agent operations declare the types they write but plugin-agent does not register, so they run on EDGE, where a plugin bundle registers only its own types; before this, `agent.create` on EDGE failed with `Schema not registered Schema: org.dxos.type.instructions`.

  `dx` initializes the ECHO client only when a command first uses it, so a command that never uses it (such as `dx plugin list` or `dx registry publish --upload-only --edge-url <url>`) no longer waits for or fails with initialization. Breaking: `ClientService` now provides a handle rather than the client; resolve the client with `yield* ClientService.client`. `ClientService.layer` stays eager; the new `ClientService.layerLazy` initializes the client on first use. `ClientPlugin` gains `initializeOnUse`, which the CLI sets, and loses `awaitInitialization`.

### Patch Changes

- 768db81: A connection sync that starts on EDGE before the client's new connection or binding has replicated there now waits for it, instead of finishing with nothing synced until the next scheduled run. `Binding.loadReplicated` loads such an object with a short retry in the run, then runs the operation again; it gives up once the object is several minutes old. A force-run of a remote trigger now carries the fire event's `data` to EDGE, so the pressed binding is synced first there too.
- Updated dependencies [d65fd2a]
- Updated dependencies [6f6547f]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [cb058b9]
- Updated dependencies [a458aef]
- Updated dependencies [d338edb]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [782ee41]
- Updated dependencies [d7dc2fc]
- Updated dependencies [04d5fb1]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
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
- Updated dependencies [853af68]
- Updated dependencies [7ab1f89]
- Updated dependencies [b844925]
- Updated dependencies [a18cb35]
- Updated dependencies [ece15ab]
- Updated dependencies [9471682]
- Updated dependencies [074e3e6]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [a843e27]
- Updated dependencies [392bed0]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [f175a2d]
- Updated dependencies [2cebedc]
- Updated dependencies [8d7d5e1]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b8e76f9]
- Updated dependencies [b159f41]
- Updated dependencies [97de470]
- Updated dependencies [101f620]
- Updated dependencies [8e2f718]
- Updated dependencies [768db81]
- Updated dependencies [901c1e4]
- Updated dependencies [df65316]
  - @dxos/edge-client@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/client@0.17.0
  - @dxos/context@0.17.0
  - @dxos/compute-runtime@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/functions-runtime-cloudflare@0.17.0
  - @dxos/util@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/crypto@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- @dxos/echo@0.16.0
  - @dxos/client@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/compute-runtime@0.16.0
  - @dxos/functions-runtime-cloudflare@0.16.0
  - @dxos/context@0.16.0
  - @dxos/crypto@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/util@0.16.0
  - @dxos/edge-client@0.16.0
  - @dxos/protocols@0.16.0

## 0.15.0

### Patch Changes

- b82150a: An operation invoked with `on: 'edge'` now runs as one request to EDGE's operation host (`POST /functions/dxn:<key>`) instead of spawning a process there, so a call such as the Brain panel's `InspectBrain` poll no longer creates a Durable Object per invocation. `RemoteOperationInvoker.invoke` takes the space per call and carries input and output in their wire form, which the invoker encodes and decodes with the operation's schemas. `@dxos/plugin-routine` provides the EDGE invoker once for the application instead of per space, and `EdgeOperationInvoker` presents the current identity on every call.
- Updated dependencies [5490cbc]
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
- Updated dependencies [16bde33]
- Updated dependencies [5e3e00c]
- Updated dependencies [ef9aea9]
- Updated dependencies [37edd53]
- Updated dependencies [7b47951]
- Updated dependencies [e398906]
- Updated dependencies [2b6a93a]
  - @dxos/compute-runtime@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/edge-client@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/client@0.15.0
  - @dxos/functions-runtime-cloudflare@0.15.0
  - @dxos/crypto@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0

## 0.14.0

### Patch Changes

- 5324de6: Switching a routine's action between Instructions and an operation no longer carries one kind's trigger inputs into the other: a stray `input: {}` (or an operation's `connection`) failed every run until EDGE switched the trigger off. Switching a broken trigger back on now repairs it. Pressing Sync on an account whose sync routine is switched off now shows a toast that links to the routines panel, instead of retrying EDGE's 409 refusal for about 30 seconds. The trigger manager refuses a disabled trigger with a typed `TriggerDisabledError`, and EDGE force-runs no longer retry a 409 that is not about the trigger being switched off.
- Updated dependencies [0715304]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [35217f4]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [5324de6]
  - @dxos/compute-runtime@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/client@0.14.0
  - @dxos/functions-runtime-cloudflare@0.14.0
  - @dxos/edge-client@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/context@0.14.0
  - @dxos/crypto@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [bbe9f18]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [32f32a0]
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
- Updated dependencies [8980a93]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [0ee5ecf]
- Updated dependencies [596728d]
- Updated dependencies [7715216]
- Updated dependencies [1737cad]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [a449958]
  - @dxos/compute@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/util@0.13.0
  - @dxos/edge-client@0.13.0
  - @dxos/client@0.13.0
  - @dxos/compute-runtime@0.13.0
  - @dxos/functions-runtime-cloudflare@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/crypto@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/node-std@0.13.0

## 0.12.0

### Patch Changes

- 071530e: Onboarding teardown awaits the manager's disposal instead of dropping the promise, so a failure during teardown is logged rather than surfacing as an unhandled rejection. Effect operations that previously left `unknown` in their error channel now carry a typed error.
- Updated dependencies [a92ea18]
- Updated dependencies [9477170]
- Updated dependencies [0c6c186]
- Updated dependencies [86d1482]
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
- Updated dependencies [0fe00c5]
- Updated dependencies [b8762ef]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [577b434]
- Updated dependencies [7d04444]
- Updated dependencies [194b1d3]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [ea11703]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [34f7d92]
- Updated dependencies [a3d45c4]
- Updated dependencies [dcf911b]
- Updated dependencies [881f900]
- Updated dependencies [b63506b]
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
- Updated dependencies [261c821]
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
- Updated dependencies [84362af]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [84622b1]
- Updated dependencies [e5c13e4]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [967b130]
- Updated dependencies [75d9c7c]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [6139557]
- Updated dependencies [5ceaf9c]
- Updated dependencies [8ca2ac7]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
- Updated dependencies [a74e9b0]
- Updated dependencies [3ea0b0f]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [490127e]
- Updated dependencies [851791f]
- Updated dependencies [608a172]
- Updated dependencies [d535d55]
- Updated dependencies [5180720]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bcfe4c5]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [9d2466a]
- Updated dependencies [ca34a80]
- Updated dependencies [df22dec]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [63e500b]
- Updated dependencies [7c426d4]
- Updated dependencies [02fe893]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [5959b41]
- Updated dependencies [2a41efd]
- Updated dependencies [139a3b0]
- Updated dependencies [a09e18e]
- Updated dependencies [142ba02]
- Updated dependencies [e1ee9dd]
- Updated dependencies [cff311f]
- Updated dependencies [8610d9d]
- Updated dependencies [fc8c80c]
- Updated dependencies [a5dfa5e]
- Updated dependencies [f3c02b3]
- Updated dependencies [256f286]
- Updated dependencies [4689d66]
- Updated dependencies [61becad]
- Updated dependencies [690dcaa]
- Updated dependencies [14c2fab]
- Updated dependencies [e207c68]
- Updated dependencies [89f2811]
- Updated dependencies [c4188a6]
- Updated dependencies [5b504b4]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [16e0588]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [17ed864]
- Updated dependencies [b125655]
- Updated dependencies [10defed]
- Updated dependencies [9996125]
- Updated dependencies [9e91762]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9a3f01e]
- Updated dependencies [dd039d2]
- Updated dependencies [adcad97]
- Updated dependencies [f8bfba0]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [56276cd]
- Updated dependencies [0280a6a]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [bda45ac]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [72b2984]
- Updated dependencies [693d1b4]
- Updated dependencies [32353e6]
- Updated dependencies [559acfa]
- Updated dependencies [e8088ea]
- Updated dependencies [bb94124]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [85e6347]
- Updated dependencies [512dcc1]
- Updated dependencies [78523d2]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [e64e2b5]
- Updated dependencies [85bdad2]
- Updated dependencies [4a10672]
- Updated dependencies [c209b42]
- Updated dependencies [4da1052]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/compute-runtime@0.12.0
  - @dxos/client@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/edge-client@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/log@0.12.0
  - @dxos/context@0.12.0
  - @dxos/functions-runtime-cloudflare@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/crypto@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/client@0.11.1
- @dxos/compute@0.11.1
- @dxos/compute-runtime@0.11.1
- @dxos/context@0.11.1
- @dxos/crypto@0.11.1
- @dxos/echo@0.11.1
- @dxos/echo-client@0.11.1
- @dxos/edge-client@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/functions-runtime-cloudflare@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/protocols@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- d79482a: Fix the function bundler's `resolveDir` in the built `@dxos/edge-compute/native` entry. It was computed with `new URL('.', import.meta.url).pathname`, which Vite's library-mode build treats as an asset reference and base64-inlines as a `data:video/mp2t;base64,…` data URL. In `dist` that left `resolveDir` pointing at garbage, so the bundler could not resolve `@dxos/compute-runtime` / `@dxos/functions-runtime-cloudflare` and function bundling failed. The directory is now derived via `dirname(fileURLToPath(import.meta.url))`, which the bundler leaves untouched.
- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [46ec569]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [eec72c5]
- Updated dependencies [1a9bca1]
- Updated dependencies [bf013a1]
- Updated dependencies [a83d98a]
- Updated dependencies [a19443b]
- Updated dependencies [3f1fc67]
- Updated dependencies [6df314a]
- Updated dependencies [962c8cd]
- Updated dependencies [856c4f0]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [6a03a30]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [d547045]
- Updated dependencies [410a019]
- Updated dependencies [f6a01e3]
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [c727a43]
- Updated dependencies [6067460]
- Updated dependencies [12fd785]
- Updated dependencies [d547045]
- Updated dependencies [f7d7735]
- Updated dependencies [5f08a6a]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [f15c632]
- Updated dependencies [3761762]
- Updated dependencies [bf055c8]
- Updated dependencies [c727a43]
- Updated dependencies [4bb7e3b]
- Updated dependencies [7b270f2]
- Updated dependencies [686fac1]
- Updated dependencies [37c17cc]
- Updated dependencies [08a3eea]
- Updated dependencies [4f24c4e]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/client@0.11.0
  - @dxos/compute-runtime@0.11.0
  - @dxos/echo-client@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/log@0.11.0
  - @dxos/edge-client@0.11.0
  - @dxos/functions-runtime-cloudflare@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/crypto@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
