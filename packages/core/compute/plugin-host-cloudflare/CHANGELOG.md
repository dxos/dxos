# @dxos/plugin-host-cloudflare

## 0.18.0

### Minor Changes

- b382ee0: Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
  
  A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, runs any other plugin's through `COMPUTE`, and reaches the services only EDGE holds through `SERVICE_BROKER`, bound to its space; both are bindings in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.
  
  A plugin host now routes every call through its env bindings: other plugins' operations through `COMPUTE`, host services and other plugins' contracts through `SERVICE_BROKER`, and credentials through `CREDENTIALS_SERVICE`, whose request names its space. A nested call carries the caller's `InvocationContext` (`PluginProtocol.InvocationContext`); the access token service, working set and agent pass only to a call in the same space.
  
  `PluginProtocol.AgentService` replaces the flattened `AgentSession`: one method per verb. A plugin drives processes, including `spawn`, `enqueueMessage` and `setAlarm` on the session, through ProcessManager, whose targets are `{ spaceId, pid }`. `SessionControlRpcs` moves from `@dxos/agent-runtime` to `Agent` in `@dxos/compute`. `DiscordSource.DiscordHttp` is gone: a host serves Discord HTTP through `DiscordService.fetch`.
  
  Env bindings are renamed: `FUNCTIONS_AI_SERVICE` is `AI_SERVICE` for bundles and functions, a function's `ACCESS_TOKEN_SERVICE` is `CREDENTIALS_SERVICE`, and a bundle reads `REGISTRY` only, no longer `TYPE_REGISTRY`. EDGE still binds the old names for bundles built before this release, but a bundle built from this release needs an EDGE that serves the new ones, so deploy EDGE first.
  
  `Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.

### Patch Changes

- b368fb2: A bundle's RPC to a process it spawned through `Agent.spawn` no longer fails with `DataCloneError: AbortSignal serialization is not enabled`: the request crosses to EDGE's session target without the client's `AbortSignal`, which Workers RPC cannot carry.
- eed4132: On EDGE, a registry query that names no type, such as `search`'s full-text query, now enumerates EDGE's types, skills and operations, and the registry keeps the ones that match, so an agent's `search` finds other plugins' skills and operations. The Discord skill's description names its send operation by its full DXN and says `channel` is a string, so a code-mode agent answers a Discord message without looking the operation up.
- Updated dependencies [6182ac4]
- Updated dependencies [7f6439e]
- Updated dependencies [ac46f00]
- Updated dependencies [e5add47]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [95565bc]
- Updated dependencies [bc5e2ab]
- Updated dependencies [70fd4dc]
- Updated dependencies [8352d6b]
- Updated dependencies [38ced3f]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [62415d8]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [89a0c8f]
- Updated dependencies [ab30077]
- Updated dependencies [24286eb]
- Updated dependencies [56b78ea]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [a4e80a1]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [38f956b]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [97e4a7d]
- Updated dependencies [3f25f94]
- Updated dependencies [ede3361]
- Updated dependencies [1f7cddc]
- Updated dependencies [6f5a3c5]
- Updated dependencies [be7d2db]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [c0626bd]
- Updated dependencies [2464771]
- Updated dependencies [664db09]
- Updated dependencies [06e681f]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [2c50285]
- Updated dependencies [5dab0a2]
- Updated dependencies [94efc6d]
- Updated dependencies [37c0c6c]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
- Updated dependencies [352c3fc]
- Updated dependencies [5780381]
- Updated dependencies [7690d3c]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [5080a7d]
- Updated dependencies [02584ce]
- Updated dependencies [3094061]
- Updated dependencies [6dc833e]
- Updated dependencies [807392a]
- Updated dependencies [52a4d2f]
- Updated dependencies [3d2162a]
- Updated dependencies [23ae207]
- Updated dependencies [8d94d3b]
- Updated dependencies [2718cd4]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [41b45cf]
- Updated dependencies [c9e6cdc]
- Updated dependencies [32f7615]
- Updated dependencies [2a3c74c]
- Updated dependencies [545ec28]
- Updated dependencies [acb123f]
- Updated dependencies [2752812]
- Updated dependencies [65b8f0d]
  - @dxos/app-toolkit@0.18.0
  - @dxos/compute@0.18.0
  - @dxos/compute-runtime@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/app-framework@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/edge-compute@0.18.0
  - @dxos/types@0.18.0
  - @dxos/functions-runtime-cloudflare@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/blob@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0

## 0.17.0

### Minor Changes

- 66304b6: Plugin bundles on EDGE get a default file storage backend (EDGE plugins spec D-84). `PluginProtocol.Env` takes an optional `BLOB_SERVICE` binding to EDGE's hosted blob store; the host registers it as the default `edge` blob backend (`FunctionWrappingOptions.blobBackends`, new in `@dxos/compute-runtime`) and offers it as a `FileCapabilities.Backend` from a host plugin activated beside the bundle's own (`FileStorage`). plugin-file's `file.create*` operations no longer fail `NoBackendError` in a bundle, and no plugin has to contribute a backend on EDGE.

### Patch Changes

- d53982f: A plugin bundle on EDGE no longer leaves a caller's cancellation wait pending when one of its skills fails to build, and no longer registers operations marked `skipRegistry`, or operations whose schema cannot be serialized.
- 59fc727: A plugin bundle on EDGE now resolves its own skills by registry URI, and the tools those skills name, because each space-scoped invocation's registry holds the plugin's skills and operation records beside its types.
- 0cb6c97: A plugin bundle on EDGE no longer leaves a caller's cancellation wait pending when the invoked operation's schema cannot be serialized.
- Updated dependencies [5d280a1]
- Updated dependencies [3f250b7]
- Updated dependencies [fc5e071]
- Updated dependencies [b6d1c9c]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [9cb96c7]
- Updated dependencies [812ae94]
- Updated dependencies [cb058b9]
- Updated dependencies [a458aef]
- Updated dependencies [710da43]
- Updated dependencies [cab57d0]
- Updated dependencies [e8029c3]
- Updated dependencies [f142d06]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [d105c19]
- Updated dependencies [cfc5c42]
- Updated dependencies [498840b]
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
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [3aef671]
- Updated dependencies [f10c1dc]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [853af68]
- Updated dependencies [2176f79]
- Updated dependencies [7ab1f89]
- Updated dependencies [b844925]
- Updated dependencies [49df146]
- Updated dependencies [a18cb35]
- Updated dependencies [ece15ab]
- Updated dependencies [6ba7a88]
- Updated dependencies [074e3e6]
- Updated dependencies [92ef425]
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
- Updated dependencies [392bed0]
- Updated dependencies [34643a3]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [80c25fe]
- Updated dependencies [20a14b9]
- Updated dependencies [5970ed3]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [f175a2d]
- Updated dependencies [2cebedc]
- Updated dependencies [8d7d5e1]
- Updated dependencies [d159a7d]
- Updated dependencies [f299590]
- Updated dependencies [fba77f7]
- Updated dependencies [02254b0]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [6cd526c]
- Updated dependencies [b159f41]
- Updated dependencies [3b37cd1]
- Updated dependencies [9f2cacf]
- Updated dependencies [101f620]
- Updated dependencies [8e2f718]
- Updated dependencies [0a14251]
- Updated dependencies [768db81]
- Updated dependencies [1a0fff1]
- Updated dependencies [901c1e4]
- Updated dependencies [df65316]
  - @dxos/assistant@0.17.0
  - @dxos/app-toolkit@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/ai@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/app-framework@0.17.0
  - @dxos/compute-runtime@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/functions-runtime-cloudflare@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/blob@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
