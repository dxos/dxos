# @dxos/compute-runtime

## 0.18.0

### Minor Changes

- bc5e2ab: Composer, functions and agents on EDGE reach every EDGE model — Claude, DeepSeek, Gemini and the open-weight models on Workers AI — through EDGE's provider-neutral AI protocol (`/ai/v1/generate`) instead of a provider SDK per model family. A key you add for Anthropic or DeepSeek is still sent with requests for that developer's models. Neither `@dxos/compute-runtime` nor the script runtime EDGE serves carries a provider SDK any more; functions need an EDGE whose ai-service binding serves the protocol (`generate`).
- ac5df84: An operation that runs in a plugin bundle on EDGE gets the full `Agent.Service` from the EDGE process that hosts its session (`PluginProtocol.InvocationScope.agent`), and the bundle runs no process of its own. There, `Agent.running` answers an atom fixed at the time of the call rather than a live one, since a live atom would hold an RPC open past the invocation. `Agent.open` there takes no `provider`, `systemPrompt` or `location` and dies if given them, since EDGE opens a session's process as the session was created. `Agent.conversationService` is removed. The `ProcessProtocol` decoders are now `ProcessProtocolCodec` in `@dxos/compute-runtime/remote-process`, and `@dxos/agent-runtime` exports `prepareSessionDelegation` and `prepareAgentDelegation`.
  
  `Database.absorbWorkingSet` now waits until the documents a refresh delivered are integrated (`RepoProxy.integrated`), so a caller resolves the objects a nested call created instead of falling back to a lagging index.
- 4a8493f: echo-client's registry can now consult async sources for what it does not hold. `HypergraphImpl.registerRegistrySource(source)` takes a `RegistrySource` (`resolve(uri)`, and optionally `query(query)`) and replaces `registerTypeSource`. A registry query's `run()` asks the sources before it answers: by key, or, for a query that names none, by enumerating. A registry URI (`dxn:`) resolves through them too. `runSync()` and `results` still read only what the registry holds, and `@dxos/echo`'s `Registry` interface is unchanged. The compute runtime's `typeSource` option becomes `registrySource`. `describeTypes` now takes the type entities to describe rather than a database. The skill manager's `queryTypes` reads them with a registry-scoped database query, so it also lists types from the registry's sources.
  
  `PluginProtocol.Env` gains an optional `REGISTRY` (`PluginProtocol.Registry`). EDGE uses it to resolve and list the types, skills and operation records its enabled plugins publish, and a plugin bundle's host makes it the source of each invocation's registry. A skill bound by registry URI, `querySkills` and `queryTypes` then reach whichever plugin contributes the entity, not only the bundle's own. `TYPE_REGISTRY` remains for hosts published before `REGISTRY`.
- 1aaee09: Channels and thread chats support replies, editing and deleting your own messages, emoji reactions to other people's, `@` mentions that alert people through their inbox, `+` object links, `/` commands, shortcodes for every emoji and starting a call, and a meeting can be created without a calendar event. Mentioning `@Kai` in a channel or thread chat gets a reply from the assistant, which works in a sub-thread of the chat's feed (`AppCapabilities.ChatAgentRunner`), shows the step it is at and can be stopped from the message's toolbar, as it now also does in comment threads (`PendingReply` in `@dxos/app-toolkit`). Its replies link the objects it created, and comments draw such links as chips. A new comment's input takes focus also when another companion tab was showing. It can create and edit objects from there but not delete them: `Process.Authority.withhold` refuses a process, and whatever it spawns, the operations of a mutation class. A chat's messages fade out under its top edge (`MessageList.Fade`; `ScrollContainer.Fade` takes `visible` from a host that scrolls its own viewport), and an SVG drawing spans its whole card. A call that cannot be joined now shows why, and the call button is disabled for an identity with no DXOS account. The assistant, chats and comments share one input (`ChatComposer` in `@dxos/react-ui-chat`) and one message list, and the assistant links objects with `+` instead of `@`. Breaking: `Message.Textbox`, `Message.Group` and the `editable` and `currentId` props are removed from `@dxos/react-ui-thread`; pass `onMessageUpdate`, `onMessageDelete` and `onMessageReply` to `Thread.Root` to offer editing, deleting and replying.
- 56b78ea: `ServiceBroker` now lists what it reaches: `resolver.services` is a live list of `ServiceInfo` (key, host, lifecycle, contract methods, where each requirement is bound — local, host, remote or missing — whether it is built, and call counts), and `compose` concatenates the lists of the resolvers it joins. A `LayerStack`'s resolver lists its providers. Add `ServiceRuntime`, which runs a host's providers over a `LayerStack` and makes its `resolver` the gateway to everything the host can reach: its system services and own providers by reference, and the contracts of an upstream host over rpc (`ServiceRuntime.connect`, `ServiceLink`), whose services it lists alongside its own. `LayerStack` takes an `upstream` resolver for requirements no slice or ambient service supplies. plugin-devtools adds a Services companion to Composer's R0 rail that shows the app resolver's services, each tagged local or remote.
  
  **Breaking:** `@dxos/compute/ServiceResolver` is renamed `@dxos/compute/ServiceBroker`, with every name built on it: `ServiceBroker.ServiceBroker`, `Capabilities.ServiceBroker`, `LayerStack.getServiceBroker()`. No alias is kept; import the new module path.
- 1f7cddc: The services EDGE provides to an operation are now built from one `Service.provide` provider per service in `EdgeServices`, over root tags each host fills (`EdgeServices.HostContext`); `FunctionContext.createLayer` builds that list. A host adds its own providers and per-call roots through the `services` option of `wrapFunctionHandler` (`EdgeServices.Extension`); a host provider replaces a shared one of the same tag, and a provider that requires `ServiceBroker` gets the stack's own broker, from which `EdgeServices.resolveContext` builds a fresh context. The new opt-in `signal` option interrupts the handler's fiber when that signal aborts; the EDGE plugin host does not pass it, so its cancellation stays cooperative. Breaking for EDGE plugin bundles: an operation or contract a handler calls in the same bundle runs in a fresh context of only the services it declares, plus `Operation.Service`, `Cancellation` and `Registry`; it no longer inherits the caller's undeclared services. `makeOperationServiceLayer` is no longer exported from the package root.
- be7d2db: A feed trigger's catch-up now traces as one run, so a routine's run history, its pipeline view and the trace panel's process tree each show one run for it instead of one per batch. A routine's pipeline counts now start from its latest pass over the whole feed, so resetting it starts them over.
- b382ee0: Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
  
  A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, runs any other plugin's through `COMPUTE`, and reaches the services only EDGE holds through `SERVICE_BROKER`, bound to its space; both are bindings in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.
  
  A plugin host now routes every call through its env bindings: other plugins' operations through `COMPUTE`, host services and other plugins' contracts through `SERVICE_BROKER`, and credentials through `CREDENTIALS_SERVICE`, whose request names its space. A nested call carries the caller's `InvocationContext` (`PluginProtocol.InvocationContext`); the access token service, working set and agent pass only to a call in the same space.
  
  `PluginProtocol.AgentService` replaces the flattened `AgentSession`: one method per verb. A plugin drives processes, including `spawn`, `enqueueMessage` and `setAlarm` on the session, through ProcessManager, whose targets are `{ spaceId, pid }`. `SessionControlRpcs` moves from `@dxos/agent-runtime` to `Agent` in `@dxos/compute`. `DiscordSource.DiscordHttp` is gone: a host serves Discord HTTP through `DiscordService.fetch`.
  
  Env bindings are renamed: `FUNCTIONS_AI_SERVICE` is `AI_SERVICE` for bundles and functions, a function's `ACCESS_TOKEN_SERVICE` is `CREDENTIALS_SERVICE`, and a bundle reads `REGISTRY` only, no longer `TYPE_REGISTRY`. EDGE still binds the old names for bundles built before this release, but a bundle built from this release needs an EDGE that serves the new ones, so deploy EDGE first.
  
  `Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.

### Patch Changes

- ac46f00: A prompt sent to an agent at the moment its last turn finishes is answered; before, the agent's process could end with the prompt accepted and never run.
- 97e4a7d: Agents hosted on EDGE can run the models EDGE serves over its AI protocol, such as Gemini, instead of failing with "AI Model not available". `Header.byokLayer` in `@dxos/compute` is deprecated.
- cc0397f: Pipelines: a routine marked by a new `pipeline` field on `Routine`, here backed by a script, that the assistant builds, tests against the data its feed already holds, and the user deploys. Under the routine's form, the routine article shows a pipeline's state and its last run as a horizontal chain of ObjectNavigator cards, source to sink, whose rows are the items processed out of the feed's total, each stage's in and out counts and the artifacts it created, and the outputs, with Test, Deploy, Reset, Run now and Enable in the toolbar. Run now takes the feed's next batch and moves its cursor even while the pipeline is switched off, through the new `Trigger.Manager.runPending`. `@dxos/pipeline` stages and the sink report their counts through `Stage.Reporter`, which a script run writes to the trace as `pipeline.stage` events with each stage's position in the chain, `Stage.created` lets a stage say what it made and `Pipeline.run` takes a `name` for its sink, and a trigger enabled while the dispatcher runs takes effect at once. plugin-debug adds a Follow-ups space template: an inbox and an empty task list. `ObjectNavigator.Root` takes `sideCardMode`, so cards outside the focus column can render in full.
- 807392a: A process that several callers revive at once after a reload runs as one process, so the operations it calls keep its space.
- 52a4d2f: Enabling a routine or pipeline no longer publishes its script as a function: its trigger keeps running the Script, so an edit takes effect from the next run, locally and on EDGE (`PublishRoutine` is deprecated). Reset now rewinds a pipeline whose trigger runs on EDGE, through the new `ResetRoutine` operation, and a switched-off feed trigger can run its pending batches locally. In the assistant chat, each code-mode `eval` call carries a title the model gives it, and a tool call that is still streaming joins its run instead of rendering below it.
- c9e6cdc: Skills gain `resources`, named documents read on demand. Code mode's reference docs are now the resources of a Code mode skill that every Effect-dialect turn states; there, a program finds documentation with `yield* search(words)`, a full-text query over skills, their resources, operations and types that ranks what the query names first, and reads it with `yield* read(skill, resource?)`. `EFFECT_API` is replaced by `CodeModeSkill.API`. Ref traversal follows a map of refs, and a plugin's bundled spec is linked as the `spec` resource of its skills. Code mode has `Feed` in scope, and its docs cover feeds and foreign keys. An operation whose fields are all optional is handed `{}` when invoked with no input, and a routine whose runnable is a Script runs from "Run now".
- 2752812: An agent that EDGE was already starting when its chat was moved off EDGE, or given another model, is now stopped there; it used to stay running. Reading a process that was terminated before EDGE started it no longer asks EDGE about it.
- Updated dependencies [7f6439e]
- Updated dependencies [e5add47]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [70fd4dc]
- Updated dependencies [38ced3f]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [ab30077]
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
- Updated dependencies [69f2b65]
- Updated dependencies [c0626bd]
- Updated dependencies [2464771]
- Updated dependencies [664db09]
- Updated dependencies [06e681f]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [52152cd]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
- Updated dependencies [5780381]
- Updated dependencies [7690d3c]
- Updated dependencies [5080a7d]
- Updated dependencies [02584ce]
- Updated dependencies [6dc833e]
- Updated dependencies [2718cd4]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [41b45cf]
- Updated dependencies [c9e6cdc]
- Updated dependencies [545ec28]
- Updated dependencies [acb123f]
- Updated dependencies [65b8f0d]
- Updated dependencies [1b4efd0]
  - @dxos/compute@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/link@0.18.0
  - @dxos/operation@0.18.0
  - @dxos/edge-client@0.18.0
  - @dxos/rpc@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/permission@0.18.0
  - @dxos/blob@0.18.0
  - @dxos/context@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- 66304b6: Plugin bundles on EDGE get a default file storage backend (EDGE plugins spec D-84). `PluginProtocol.Env` takes an optional `BLOB_SERVICE` binding to EDGE's hosted blob store; the host registers it as the default `edge` blob backend (`FunctionWrappingOptions.blobBackends`, new in `@dxos/compute-runtime`) and offers it as a `FileCapabilities.Backend` from a host plugin activated beside the bundle's own (`FileStorage`). plugin-file's `file.create*` operations no longer fail `NoBackendError` in a bundle, and no plugin has to contribute a backend on EDGE.

### Patch Changes

- d95ffc3: Plugin operations now work when EDGE runs them from their own plugin bundles. An invocation's writes are saved even when its operation declares no `Database.Service`, so `tasks.move` and the Gmail, Calendar and JMAP materialize operations keep what they create. A bundle's skills keep `agentCanEnable`, so an agent can still enable them. Fixes in individual plugins:

  - `thread.createChannel` saves the channel in the space, and the feed backend loads the channel's feed before appending.
  - Markdown creates documents with an empty history.
  - Magazine's `loadPostContent` loads its post.
  - Loading an object by reference resolves its type from the type sources when the registry lacks it, so an object whose type another plugin publishes arrives with a schema.
  - Unsubscribing from a sender keeps the first skip filter, and plugin-inbox registers the `Tag` type it creates.

  plugin-google and plugin-jmap now ship EDGE bundles.

- 853af68: `wrapFunctionHandler` now flushes ECHO writes when an operation exits with `Operation.runAgain()`, as it does on success. Before, a run that wrote a checkpoint and then asked to run again could lose those writes.
- f175a2d: An EDGE run's progress meter now takes over from the pending meter a sync button starts, instead of timing out with "sync reported no progress". The remote trace subscription ignores messages that are not trace broadcasts and skips a payload that does not decode, where either used to end it for the session. Progress broadcasts may arrive in any order: a run's count no longer moves back, and an update from the same run that lands within 10 s after its terminal no longer reopens its meter.
- Updated dependencies [d65fd2a]
- Updated dependencies [6f6547f]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [cb058b9]
- Updated dependencies [a458aef]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [034e231]
- Updated dependencies [498840b]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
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
- Updated dependencies [a245692]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [1054c31]
- Updated dependencies [3aef671]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [a18cb35]
- Updated dependencies [ece15ab]
- Updated dependencies [6ba7a88]
- Updated dependencies [074e3e6]
- Updated dependencies [3eefd80]
- Updated dependencies [2f4eb26]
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
- Updated dependencies [de25be8]
- Updated dependencies [2cebedc]
- Updated dependencies [8d7d5e1]
- Updated dependencies [d159a7d]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b159f41]
- Updated dependencies [101f620]
- Updated dependencies [8e2f718]
- Updated dependencies [768db81]
- Updated dependencies [901c1e4]
- Updated dependencies [df65316]
  - @dxos/edge-client@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/ai@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/context@0.17.0
  - @dxos/echo-client@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/link@0.17.0
  - @dxos/util@0.17.0
  - @dxos/operation@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/blob@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- @dxos/echo-client@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/link@0.16.0
  - @dxos/ai@0.16.0
  - @dxos/operation@0.16.0
  - @dxos/context@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/blob@0.16.0
  - @dxos/edge-client@0.16.0
  - @dxos/protocols@0.16.0

## 0.15.0

### Patch Changes

- 5490cbc: A remote agent process that EDGE no longer hosts now fails in place instead of retrying its input forever, so the agent's next turn starts a new process; the agent Discord bot is now reached at EDGE's `/discord/bots` routes (served by discord-service), and the agent knowledge panel can show each fact as the RDF it is stored as.
- b82150a: An operation invoked with `on: 'edge'` now runs as one request to EDGE's operation host (`POST /functions/dxn:<key>`) instead of spawning a process there, so a call such as the Brain panel's `InspectBrain` poll no longer creates a Durable Object per invocation. `RemoteOperationInvoker.invoke` takes the space per call and carries input and output in their wire form, which the invoker encodes and decodes with the operation's schemas. `@dxos/plugin-routine` provides the EDGE invoker once for the application instead of per space, and `EdgeOperationInvoker` presents the current identity on every call.
- 5e3e00c: Types defined through `space.addType` now hold objects without declaring `id`, can be relation types, and store a new definition for a new version; `space.queryObjects` finds objects of such types by typename, and a remote caller can pass references to `space.addRelation`.
- e398906: A trigger whose operation has no handler, or whose target object is gone, is now parked as a stale reference in production builds. Before, the check compared against the error class's own name, which minification renames, so the trigger failed and re-ran every 30 seconds.
- Updated dependencies [9b2a2c0]
- Updated dependencies [94ec06d]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [b7d83c9]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [460bbc3]
- Updated dependencies [d84f9b8]
- Updated dependencies [0420f87]
- Updated dependencies [cd70a43]
- Updated dependencies [45ab961]
- Updated dependencies [16bde33]
- Updated dependencies [ef9aea9]
- Updated dependencies [37edd53]
- Updated dependencies [7b47951]
- Updated dependencies [2b6a93a]
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/echo-client@0.15.0
  - @dxos/edge-client@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/ai@0.15.0
  - @dxos/link@0.15.0
  - @dxos/operation@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/util@0.15.0
  - @dxos/blob@0.15.0
  - @dxos/context@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0

## 0.14.0

### Minor Changes

- ec6da5a: A chat can run on Claude Code on this computer or on EDGE.

  A chat names the durable process that runs it in `session.process`. Plugins contribute agent processes through `AssistantCapabilities.AgentProcess`, and `AgentService` spawns the one a chat names, falling back to the assistant's own. The Claude plugin's Claude Code process starts the agent through the new `ShellService` (`@dxos/compute/ShellService`), which runs operating-system processes and bash scripts for a compute process. Each process gets its own instance, and every child it started ends when that process ends. The Node.js implementation is `@dxos/compute-runtime/node-shell`.

  "Claude Code (cloud)", built on plugin-code's new `EdgeAgent.make`, runs a chat's turns on EDGE's coding-agent process in a sandbox container. The session keeps working with no client connected, and EDGE restarts the container and resumes the turn when the agent dies or stalls. Each turn lends the process the user's credential, so the credential never enters the container. The cloud session runs unattended by default: a permission request is denied on the spot, and the agent skips that step and carries on.

  A new **Claude Code** connector stores a Claude subscription token: open a terminal, run `claude setup-token`, and paste the token it prints. The token is kept apart from the Anthropic API key. Claude Code on this computer receives it as `CLAUDE_CODE_OAUTH_TOKEN`, and the cloud harness lends it in preference to the API key.

  A project lists the GitHub repositories its cloud sessions work on (`Project.repositories`), set in the project's header next to its name. The sandbox checks out the project's `repo` and each listed repository before the agent starts. Each turn lends the space's GitHub token to EDGE, resolving it through EDGE when EDGE holds it, and EDGE proxies the sandbox's git calls with it, so the token never enters the container either. The project folder setting applies only to Claude Code on this computer.

  The Code plugin's coding-agent permission setting gains `bypassPermissions`, which never asks and runs everything.

### Patch Changes

- 0715304: An app now has one process manager: the stack's `Process.ManagerService`, which the app's operation invoker, `Capabilities.ProcessManager` and `AgentService` all use. Operations the app invokes with `on: 'edge'` therefore run on EDGE instead of dying with "Remote process requested, but RemoteProcessManager offers no process control", which an agent's watches and Brain store views logged every three seconds. `@dxos/app-framework` now owns the unified-manager spec that `@dxos/plugin-routine` used to contribute, with a no-op remote manager as a fallback, and a `LayerStack` spec now outranks an ambient service of the same tag.
- 35217f4: An operation invoked with `on: 'edge'` now fails with EDGE's reason when EDGE refuses its process (for example `Unknown process key`), and with `RemoteRuntimeUnreachableError` when EDGE has not accepted it within 30 seconds, instead of waiting forever; the agent's Brain store view shows that error rather than "Reading the brain…". `EdgeCallFailedError` now carries the response's HTTP `status`, and a remote process control dies with `RemoteCommandRejectedError` for a refusal so the queued client stops retrying it.
- 5324de6: Switching a routine's action between Instructions and an operation no longer carries one kind's trigger inputs into the other: a stray `input: {}` (or an operation's `connection`) failed every run until EDGE switched the trigger off. Switching a broken trigger back on now repairs it. Pressing Sync on an account whose sync routine is switched off now shows a toast that links to the routines panel, instead of retrying EDGE's 409 refusal for about 30 seconds. The trigger manager refuses a disabled trigger with a typed `TriggerDisabledError`, and EDGE force-runs no longer retry a 409 that is not about the trigger being switched off.
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [ed52cb7]
- Updated dependencies [6847fe2]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [5324de6]
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/echo-client@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/operation@0.14.0
  - @dxos/ai@0.14.0
  - @dxos/link@0.14.0
  - @dxos/edge-client@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/context@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/blob@0.14.0

## 0.13.0

### Patch Changes

- 0ee5ecf: `RemoteProcessHandle` retries a failed event read with backoff instead of ending the subscription, so one dropped request no longer stops a remote process's outputs from reaching its subscribers. `@dxos/react-ui-form` number fields take their stepper increment from a new `StepAnnotation`, defaulting to 1 for integers and otherwise 0.1 or 0.01 by the size of the value.
- Updated dependencies [bbe9f18]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [c6922ce]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [1b2e9f3]
- Updated dependencies [5a27d5c]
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
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [3e73e53]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [596728d]
- Updated dependencies [7715216]
- Updated dependencies [1737cad]
- Updated dependencies [a999417]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [a449958]
  - @dxos/compute@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/ai@0.13.0
  - @dxos/util@0.13.0
  - @dxos/edge-client@0.13.0
  - @dxos/echo-client@0.13.0
  - @dxos/operation@0.13.0
  - @dxos/link@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/blob@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0

## 0.12.0

### Minor Changes

- 497caab: Report every write to a space as a product event, however it happened, with whether it was a person's action. ECHO emits vendor-neutral events on a new `trace.events` channel in `@dxos/tracing` for adds and removes of objects and relations, persisted types, and feed appends, named by `Database.TraceEvents`. Each carries an origin: `user` for a person's own action, `system` for everything else (agents, syncs and imports, seeding, automation), or `unknown` when nothing attributed the write, so unattributed call sites stay visible. The origin is passed with the new `origin` write option or provided once as `Database.Origin`, and replaces the `track` add option. Operations the app framework's invoker runs are attributed to the `user`, trigger runs and operations in an agent's conversation to the `system`, and each process passes its origin to the operations it invokes. The new `ObservabilityProvider.ObjectEvents` data provider reports every write as `space.object.add`, `space.object.remove`, `space.relation.add`, `space.relation.remove`, `space.type.add` or `space.feed.append`, with the `origin` as a property.
- 608a172: The client services stack is built from `LayerSpec`s aggregated by a `LayerStack`, instead of a hand-written chain of `provideMerge` calls.

  Each part of the stack is its own top-level spec declaring the tags it requires and the tags it provides, so build order — and which specs are built at all — follows from the graph. `clientServiceSpecs` is the list of them with the option-driven choices applied, and `makeClientServicesStack` is what every embedder builds: the worker runtime, `LocalClientServices` and the test `ServiceContext`. They reach services through `resolve(tag)` rather than a context of everything.

  `LayerSpec` takes an `eager` flag, and `LayerStack` builds those specs when a slice initializes rather than waiting for one of their tags to be requested. Specs are resolved lazily by tag, so a spec whose point is a side effect — registering an rpc service, subscribing to lifecycle events, attaching a replicator — provides nothing anyone asks for and would never run. `eager: true` builds it (with whatever provides its requirements) as soon as the slice's own requirements are in place, once per slice. `LayerStack.init` builds those specs without asking for a tag, which is how an embedder starts a stack whose point is its side effects.

  `LayerStack.layer` declares the ambient services as tags rather than taking an opaque `Context`, so the returned layer requires exactly those tags and a missing one is a compile error instead of a silently pruned spec. `LayerStack` still accepts ambient `services` directly: a context available to every slice as if a lower-affinity one provided it, which is the only way into the lowest slice.

  `LayerStack` also disposes a slice's batch runtimes newest first rather than concurrently: a batch materialized later may hold services from an earlier one, and Effect orders finalizers only within a single runtime.

- a09e18e: Files can now be stored in an S3-compatible bucket — Cloudflare R2, AWS S3 or MinIO — through a new headless plugin, `@dxos/plugin-s3`. It contributes a `BlobBackend` under the storage name `s3` plus the matching `FileCapabilities.Backend` descriptor, so **S3** appears alongside Inline, Edge and WNFS in the file plugin's storage setting. `plugin-file` itself is unchanged: the backend seam it already exposed for WNFS is the one this uses.

  Credentials go through `plugin-connector`. The connector's credential form takes a bucket endpoint and an access key pair and stores them as an `AccessToken` whose `source` is the bucket host, so one connection addresses exactly one bucket and a blob's `s3://<host>/<key>` URI resolves its own credential with no side table. Requests are signed with SigV4 computed over WebCrypto rather than through an AWS SDK, and the signer is tested against AWS's own published example signatures.

  **The backend is not browser-only.** The protocol code lives in `@dxos/echo-client` under a new `./blob-s3` export — beside the blob manager that owns the backend registry — and its database bindings in `@dxos/compute-runtime`, whose `FunctionContext` registers the backend on the `EchoClient` it builds for operations. So a function — including one invoked by an agent over MCP — writes to the bucket its space is connected to, rather than falling back to inline storage and its 4 MiB cap. Nothing Cloudflare-specific is involved: the backend makes an outbound request to the customer's own endpoint.

  Two operator requirements are worth stating up front. The bucket's CORS policy must allow the app origin for `GET`, `HEAD` and `PUT`, or the browser blocks each request before it is sent and the failure reads as an opaque network error rather than a permissions problem. And because the secret key is stored in the space, every member of that space can read and write the bucket — scope each key pair to one bucket and treat the space as its trust boundary. Reads fall back to an unsigned request when the space holds no credential, which is what lets a public bucket's objects render for a viewer who was never given the keys.

### Patch Changes

- 9477170: Fixed "Process not hydrated" when an agent session was resolved from a persisted process that was not live. `AgentService.getSession` rediscovers such a process as a dormant, read-only handle and now adopts the live handle that `Handle.hydrate` returns instead of the dormant view, so the first prompt is delivered rather than dying.

  `ProcessManager`'s dormant handles also support `terminate()` now: discarding a stale process (for example one whose immutable spawn annotations no longer match the request) deletes its record and those of its dormant descendants without booting it first.

- 7575cb6: Make a crashed process diagnosable from a user-submitted debug bundle.

  A failed process logged `lifecycle: failed` at `debug` with only `Cause.pretty` text, and the deferred `ctx.fail` path logged nothing about the cause at all — so a crashed agent turn left no error-level line to find. Both paths now report at `error` and carry the failing `Error`/defect itself, so the record keeps the message, stack, and nested causes that `Cause.pretty` flattens away.

  `sqlite query` moves from `debug` to `trace` unless the query took at least 20 ms. The persistent log store drops `trace`, and this one line was 80% of a 50 MB feedback upload — enough to cut the retained window to under nine minutes and evict the failure being reported. Slow queries, the ones worth diagnosing after the fact, still log at `debug`. Use `DX_LOG=trace` or a per-file filter to see every query locally; the DevTools `performance.measure` track is unchanged.

- 261c821: Scheduling an unroutable followup operation in the EDGE runtime no longer fails the operation that scheduled it. `Operation.schedule` is typed as non-failing, but the EDGE-backed `Operation.Service` asserted on a missing `deployedId` — so a handler that scheduled a directly-imported definition (rather than one deserialized from the operation registry) took its caller down with it. Such followups are now logged and dropped. `Operation.invoke` is unchanged and still fails loudly.
- 84622b1: The EDGE function context now provides `Hypergraph.Service` alongside `Database.Service`. Operations declaring the cross-space handle — such as the `tasks.*` verbs a harness hook fires with no space id — previously failed at their first service access with `Service not found: @dxos/echo/Hypergraph/Service`.
- e5c13e4: `Registry.Service` is read off the function context's client graph rather than its database, so the
  registry a handler reaches through `Hypergraph.Service` and the one it resolves directly are the
  same object whether or not the invocation named a space. They already were wherever a database
  exists — `db.graph` _is_ `client.graph` — so this only closes the space-less case, which the
  cross-space handle made reachable.

  Adds coverage for that handle over a live peer: an invocation naming no space reaches the graph and
  runs a `from('all-accessible-spaces')` lookup to an empty answer, an invocation naming a space finds
  that space's database on the graph, and a context with no data service reports
  `Hypergraph not available` at the call rather than resolving to nothing.

- 6139557: Deliver a remotely hosted process's ephemeral trace as it is produced, rather than by polling.

  `subscribeEphemeral` discovered a remote process's trace by paging the host's event ring, and the
  host flushes that ring at the end of an invocation — so a reader could not see a turn arriving at
  all until it was over, however well the provider streamed, and it polled at a fixed interval
  besides. Given a `RemoteTraceMonitor` the handle now subscribes to the pushed stream first, replays
  the retained ring, then follows the push; with no monitor it polls as before, so local-only
  deployments are unchanged. The monitor is resolved optionally, so no construction site changes shape
  and consumers keep calling `subscribeEphemeral`.

- 490127e: An operation still running when the process manager shuts down now ends as an interruption. Shutdown suspends every live process and closes its outputs, which the invoker read as `Process produced no output` and logged as a failed invocation on every teardown that caught an operation mid-flight; only a process that actually finished without an output is a defect now.
- d535d55: `LayerStack` attempts every teardown before re-emitting the first failure.

  Both destroy loops take their resources off the tracking array and then dispose them one at a time, so a failure part-way through left the rest disposed by nobody: the array no longer held them, and a second `destroy` had nothing to retry. Each teardown now runs under `Effect.exit`, and the first failure is re-emitted once all of them have been attempted.

- 02fe893: Operations invoked through `invokePromise` are now traced on the runtime's tracer instead of Effect's native one, so their spans reach the observability backend and nest under the caller's span rather than each opening its own trace.
- 78e5596: A user dismissing the passkey prompt no longer reports at error severity.

  WebAuthn signals a dismissed (or timed-out) prompt as a `NotAllowedError` `DOMException`, and an aborted signal as `AbortError`. Both reached the production error stream at ERROR — from the process runtime's FAILED transition and from the welcome screen — where they accounted for roughly half of Composer's remaining error-severity logs and hid real regressions.

  `@dxos/errors` gains `isCancellation`, which walks an error's `cause` chain for those two `DOMException` names or for the `Cancellation` marker a domain error sets to declare itself a user cancellation. `PasskeyError.Dismissed` now carries that marker, the process runtime reports a cancelled process at `info` under `lifecycle: cancelled`, and the welcome screen reports a dismissal at `info`. Every other failure, including every other `DOMException`, still reports at `error`; no UI behaviour changes.

- 8610d9d: `ProcessManager` releases a process's handle once it finishes and keeps a summary of the last 200 finished processes for the process monitor, so memory no longer grows with every operation a session runs. A finished process can no longer be `attach`ed, and `list` no longer returns finished processes.
- fc8c80c: Fixed two `ProcessManager` spans that reported under the wrong name: process rehydration was exported as `ProcessManager.shutdown` and persisted-record discard as `ProcessManager.startup`. They are now `ProcessManager.rehydrate` and `ProcessManager.discardRecord`.
- 14c2fab: The remote command queue orders commands per process rather than across the whole queue. A command
  the host will never accept now holds up only its own process — the flusher backs off per process and
  delivers for another one meanwhile — instead of being discarded after a timeout, which could drop
  work a user asked for during a long outage. Terminating the stuck process is what releases its
  commands.
- 89f2811: Remote process control now runs as a durable command queue. `QueuedRemoteControl` wraps a
  `RemoteProcessManager.Control` in a write-ahead log persisted to the same KeyValueStore as the process
  registry: spawns, inputs and terminations are durable before they are pushed, delivered in order with a
  stable idempotency key, and retried with exponential backoff or as soon as the connection is signalled up.
  Client-side state moves immediately — a queued process reads as the new `Process.State.STARTING`, a
  terminated one as `TERMINATING`, and inputs are buffered — and a process observed terminal releases
  whatever is still queued for it. The EDGE path uses it: `EdgeProcessManager.fromClient` takes the store to
  queue into, the app wires it to the process registry's own IndexedDB database and to the browser's
  back-online event, and `idempotencyKey` travels on the spawn, input and terminate routes so the host can
  make an at-least-once queue at-most-once.
- 16e0588: `RemoteProcessHandle.subscribeEphemeral` no longer treats `RemoteTraceMonitor.layerNoop` as a live
  trace source. The noop monitor hands back an empty stream, so a subscription took the pushed path,
  replayed the host's (still empty) event ring and completed before the turn it was meant to observe
  had started — a local-only deployment saw no ephemeral trace at all. It now falls back to polling
  the ring, as it does when the tag is unset.
- e64e2b5: Trigger dispatcher tolerates stale trigger references: a trigger whose target object was deleted or whose operation has no registered handler is parked and surfaced on the dispatcher state instead of failing the dispatch or refresh pass it runs in.
- Updated dependencies [a92ea18]
- Updated dependencies [0c6c186]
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
- Updated dependencies [592b00e]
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
- Updated dependencies [212361b]
- Updated dependencies [0fe00c5]
- Updated dependencies [b8762ef]
- Updated dependencies [b2d5bb2]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [194b1d3]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [49aee6c]
- Updated dependencies [ea11703]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [34f7d92]
- Updated dependencies [a3d45c4]
- Updated dependencies [dcf911b]
- Updated dependencies [b63506b]
- Updated dependencies [88e3ebd]
- Updated dependencies [a7f4329]
- Updated dependencies [da37a13]
- Updated dependencies [0a01ff7]
- Updated dependencies [1c995c4]
- Updated dependencies [6f4a887]
- Updated dependencies [1aabb03]
- Updated dependencies [d0beedc]
- Updated dependencies [731b264]
- Updated dependencies [a69d861]
- Updated dependencies [ba08e65]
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
- Updated dependencies [7b49616]
- Updated dependencies [4c52ca6]
- Updated dependencies [472ca95]
- Updated dependencies [49271cd]
- Updated dependencies [0426925]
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
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [e56276b]
- Updated dependencies [66e9264]
- Updated dependencies [84362af]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [967b130]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [5cf307d]
- Updated dependencies [5ceaf9c]
- Updated dependencies [8ca2ac7]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
- Updated dependencies [3ea0b0f]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [608a172]
- Updated dependencies [5180720]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bcfe4c5]
- Updated dependencies [6328de3]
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
- Updated dependencies [1160094]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [2bb84d8]
- Updated dependencies [63e500b]
- Updated dependencies [7c426d4]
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
- Updated dependencies [ddc01c6]
- Updated dependencies [690dcaa]
- Updated dependencies [e207c68]
- Updated dependencies [092f3be]
- Updated dependencies [5b504b4]
- Updated dependencies [a53cabb]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [5a00dcb]
- Updated dependencies [17ed864]
- Updated dependencies [f81a4f0]
- Updated dependencies [6668dba]
- Updated dependencies [b125655]
- Updated dependencies [10defed]
- Updated dependencies [9e91762]
- Updated dependencies [4f55909]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9ffccd5]
- Updated dependencies [9a3f01e]
- Updated dependencies [f8bfba0]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [56276cd]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [bda45ac]
- Updated dependencies [63629c5]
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
- Updated dependencies [578b543]
- Updated dependencies [78523d2]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [85bdad2]
- Updated dependencies [e426625]
- Updated dependencies [3d23fd7]
- Updated dependencies [4a10672]
- Updated dependencies [c209b42]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/ai@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/link@0.12.0
  - @dxos/echo-client@0.12.0
  - @dxos/edge-client@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/log@0.12.0
  - @dxos/context@0.12.0
  - @dxos/operation@0.12.0
  - @dxos/blob@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/ai@0.11.1
- @dxos/compute@0.11.1
- @dxos/context@0.11.1
- @dxos/echo@0.11.1
- @dxos/echo-client@0.11.1
- @dxos/edge-client@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/link@0.11.1
- @dxos/log@0.11.1
- @dxos/operation@0.11.1
- @dxos/protocols@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Minor Changes

- 1a9bca1: Collapse `@dxos/functions` and `@dxos/functions-runtime` into `@dxos/compute-runtime` (local runtime + `Remote*` interface tags) and a new private `@dxos/edge-compute` (EDGE deploy/scripts + `Edge*` implementations). Assistant-coupled agent runtime and test helpers move to a new private `@dxos/agent-runtime` (avoiding a `compute-runtime`↔`assistant` build cycle).

  `@dxos/compute-runtime` now exports the former functions SDK/services/protocol/triggers/executor plus new namespace modules: `RemoteOperationInvoker`, `RemoteProcessManager`, `RemoteTriggerManager` (interface tags with `layerNoop`), and the aggregate `ProcessMonitor.layer` / `TriggerMonitor.layer` that merge local and remote views. `FunctionInvocationService` now routes through `RemoteOperationInvoker` (superseding `RemoteFunctionExecutionService`). Breaking: `ProcessManager.layer` no longer provides `Process.ProcessMonitorService` — provide `ProcessMonitor.layer` (plus a `RemoteProcessManager` layer) instead; imports of `@dxos/functions` / `@dxos/functions-runtime` move to `@dxos/compute-runtime`, `@dxos/edge-compute`, or `@dxos/agent-runtime`.

- bf013a1: Remove the deprecated local/remote function-execution machinery:
  `FunctionInvocationService`, `LocalFunctionExecutionService`,
  `FunctionImplementationResolver`, `ServiceContainer`, and `FunctionExecutor`.
  Operation invocation now runs exclusively through `Operation.Service`
  (`ProcessOperationInvoker`); select edge dispatch per invocation with
  `{ on: 'edge' }`, keyed by the operation's `deployedId`.
- bf055c8: Fix running a routine manually. The runnable's input now comes from the routine's first trigger, so a sync routine's `binding` reaches the operation instead of throwing, and a routine whose trigger is `remote` force-runs on the edge dispatcher rather than silently running on the client. Also export `createInvocationPayload` for building a trigger's invocation payload.
- 08a3eea: Plumb ephemeral trace events through the swarm (DX-1125).

  Adds tag-based broadcast pub/sub over the existing swarm messaging layer (spec 1): a message may carry `tags` instead of a single `recipient`, and a subscriber registers a tag set and receives any broadcast whose tags intersect (logical OR). New wire fields (`signal.Message.tags`, `signal.SubscribeMessagesRequest`, `messenger.Message.tags`, `SwarmRequest.SUBSCRIBE`/`subscribe_tags`) and a dedicated `onBroadcast` channel keep broadcasts off the point-to-point path.

  On top of that (spec 2), remote runtimes broadcast their ephemeral trace messages so clients can watch live progress: `Trace.messageToTags`/`Filter`/`matchesFilter`/`encodeTraceMessage`, a `SwarmTraceSink` producer, `Process.Monitor.subscribeToTraceMessages(filter)`, a `RemoteTraceMonitor` swarm source merged into the aggregate monitor, and a plugin-client consumer that projects remote `status.update` events into the progress registry.

### Patch Changes

- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [48d168e]
- Updated dependencies [46ec569]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [a83d98a]
- Updated dependencies [a19443b]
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
- Updated dependencies [d547045]
- Updated dependencies [2543b63]
- Updated dependencies [f6a01e3]
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [c727a43]
- Updated dependencies [6067460]
- Updated dependencies [12fd785]
- Updated dependencies [f7d7735]
- Updated dependencies [5f08a6a]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [3761762]
- Updated dependencies [bdf9f68]
- Updated dependencies [c727a43]
- Updated dependencies [4bb7e3b]
- Updated dependencies [7b270f2]
- Updated dependencies [686fac1]
- Updated dependencies [37c17cc]
- Updated dependencies [08a3eea]
- Updated dependencies [4f24c4e]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/link@0.11.0
  - @dxos/echo-client@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/log@0.11.0
  - @dxos/ai@0.11.0
  - @dxos/edge-client@0.11.0
  - @dxos/operation@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
