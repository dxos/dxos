# @dxos/compute

## 0.18.0

### Minor Changes

- 7f6439e: An `Agent.Event` takes `annotations`, an `Annotation.Dictionary` of typed source metadata that the session copies into the prompt message's `properties`, also when the session runs on EDGE.
- e5add47: `Agent.sendEvent({ content, target })` is the one way to give an agent work. The target is a session, a new session, or an object the event is about; for an object, an injectable `EventRouter` picks the session that works on it, and the service starts one when there is none. The trace panel gains a Sessions section that lists every agent session in the space with the objects it is associated with, drawn with `SessionList` from `@dxos/react-ui-trace`.
  
  Breaking: `sendEvent` replaces `Agent.submitPrompt` and `Agent.enqueueMessage`. `Agent.getContext`, `addContext` and `waitForThread` are removed; read and bind context with `AiContext`. `Agent.delegate` takes the calling session first, and `Agent.delegateCurrent` delegates for the current one. `currentSession`, `currentAgent`, `currentThread`, `setAlarm`, `listSessions`, `listAgents` and `spawn` are no longer members of `Agent.Service` but functions that require `Process.ManagerService` and `Database.Service`. `AgentService.layer` drops `serviceBroker` and takes `onStart`, `router`, `createSession`, `prepareSession` and `sessionOptions`.
- f1eb193: Every `Agent.Service` verb now requires only `Agent.Service`: session verbs (`Agent.open`, `waitForCompletion`, ...) take the database from the session. `Process.current` now reads the new `Process.CurrentProcess` reference, which each process handle sets on the context its handlers run with, so it no longer requires `Process.ManagerService`; `Manager.current` returns the same process.
- 70fd4dc: Agents can delegate work to another agent: `Agent.delegate({ target: { kind: 'agent', agent: Obj.getURI(receiver) } })` and the delegation skill's delegate-to-agent hand a request to that agent's session, which runs on its own permissions; an ambiguous agent name is refused.
  
  Processes now carry an `authority` (a principal and the grants it holds) instead of a guard: `Process.Guard`, `SpawnOptions.guard` and `@dxos/permission`'s `Guard` module are removed. Every call a process makes is held to its own authority and those it inherited, checked by compute-runtime's `Verifier`. Authorities persist with the process. `Process.Manager.grant` adds grants to a live process and to the copies its children inherited; the manager a process sees grants only to processes held to its own authorities, never to itself. Operations declare what they need with `Operation.requires`.
  
  A consentable call an authority refuses is put to a `Consent` service, and a one-time consent covers only the requirement it was asked about. In a chat, "Allow for this chat" grants the permission to the session. Plugins give a chat's agent its authority with `AssistantCapabilities.SessionAuthority`. The chat shows a refused call as denied rather than failed, and offers Try again on a failed request. These permission APIs are experimental. `@dxos/permission` is now published.
- ac5df84: An operation that runs in a plugin bundle on EDGE gets the full `Agent.Service` from the EDGE process that hosts its session (`PluginProtocol.InvocationScope.agent`), and the bundle runs no process of its own. There, `Agent.running` answers an atom fixed at the time of the call rather than a live one, since a live atom would hold an RPC open past the invocation. `Agent.open` there takes no `provider`, `systemPrompt` or `location` and dies if given them, since EDGE opens a session's process as the session was created. `Agent.conversationService` is removed. The `ProcessProtocol` decoders are now `ProcessProtocolCodec` in `@dxos/compute-runtime/remote-process`, and `@dxos/agent-runtime` exports `prepareSessionDelegation` and `prepareAgentDelegation`.
  
  `Database.absorbWorkingSet` now waits until the documents a refresh delivered are integrated (`RepoProxy.integrated`), so a caller resolves the objects a nested call created instead of falling back to a lagging index.
- 1aaee09: Channels and thread chats support replies, editing and deleting your own messages, emoji reactions to other people's, `@` mentions that alert people through their inbox, `+` object links, `/` commands, shortcodes for every emoji and starting a call, and a meeting can be created without a calendar event. Mentioning `@Kai` in a channel or thread chat gets a reply from the assistant, which works in a sub-thread of the chat's feed (`AppCapabilities.ChatAgentRunner`), shows the step it is at and can be stopped from the message's toolbar, as it now also does in comment threads (`PendingReply` in `@dxos/app-toolkit`). Its replies link the objects it created, and comments draw such links as chips. A new comment's input takes focus also when another companion tab was showing. It can create and edit objects from there but not delete them: `Process.Authority.withhold` refuses a process, and whatever it spawns, the operations of a mutation class. A chat's messages fade out under its top edge (`MessageList.Fade`; `ScrollContainer.Fade` takes `visible` from a host that scrolls its own viewport), and an SVG drawing spans its whole card. A call that cannot be joined now shows why, and the call button is disabled for an identity with no DXOS account. The assistant, chats and comments share one input (`ChatComposer` in `@dxos/react-ui-chat`) and one message list, and the assistant links objects with `+` instead of `@`. Breaking: `Message.Textbox`, `Message.Group` and the `editable` and `currentId` props are removed from `@dxos/react-ui-thread`; pass `onMessageUpdate`, `onMessageDelete` and `onMessageReply` to `Thread.Root` to offer editing, deleting and replying.
- f3b7b73: Code mode runs the Effect dialect, with its real ECHO bindings, in a Cloudflare Worker Loader isolate, and MCP's `runScript` runs that dialect too.
  
  - `WorkerSandboxWorkerd` is a `WorkerSandbox` spawner for a Worker Loader isolate, as `WorkerSandboxBrowser` is for a Web Worker: a deployment bundles `@dxos/agent-code-mode/workerd-worker-entry` and hands it to `WorkerSandboxWorkerd.spawn`. The isolate's ECHO services are limited to its own space (`WorkerHandle.limit`). `WorkerSandbox.Options` gains `refresh` and `workingSet` for services that, like EDGE's, can neither report nor wait for heads, and its `echo` is passed the space it serves.
  - `Operation.hiddenInCodeMode` (`HiddenInCodeModeAnnotation`, read with `isHiddenInCodeMode`) hides an operation from the dialects that hold the database (`Dialect.database`: the Effect dialect, and MCP scripts) while the plain dialect and tool callers still see it; plugin-space and plugin-document hide the operations the database API does entirely. `EFFECT_API` exports the Effect dialect's API reference.
  - MCP `runScript` scripts are written against the DXOS API (`Database.query(Filter.type(...)).run`, `Obj.update`, `Database.add`, `print`, `DOCS`) on the space `spaceId` names. `yield* Operation.invoke(yield* Database.resolve(key), input)` runs an operation as `invokeOperation` does, through the skill gate with the script's `skillTokens`.
  
  Breaking for `@dxos/mcp-server`: `invoke(key, input?, { spaceId }?)` and runScript's other verbs are gone; an operation's failure fails the program rather than being a `ToolFailure`; `spaceId` is required. `ScriptOptions` takes a code mode `Sandbox` or a `runner` (`Operation.ScriptRunner`) that the request is handed to. `inProcessScriptSandbox`, `isolateScriptSandbox`, `scriptIsolateModule`, `SCRIPT_EFFECT_MODULE`, `scriptRunner`, `scriptDispatch`, `scriptCallOutcome`, `ScriptCall` and `ScriptOutcome` are removed.
- b3a4549: `dx eval` and the MCP server's `runScript` now run a program the way a Composer agent's `eval` call runs: as a script process spawned through the host's process manager, and in the CLI on a worker thread with its own ECHO client, so a program that outruns its timeout is stopped. `dx eval` also reaches the operations and skills of the plugins enabled in the profile, not only the CLI's built-in set, and binds the service broker to the space it opens, so a program reaches space-scoped services that read the space's credentials. Breaking: `evaluate` needs `Process.ManagerService` in its `runtime`, and `McpServer`'s `script: { sandbox }` option also takes `processes`. `WorkerSandbox.echoServices` builds the worker's services from a client's rpc surface. A script that ran and failed is logged at info level instead of error, since the failure is the program's answer.
  
  Services can now be discovered through the `ServiceBroker`. A contract may declare `metadata`, a record of schemas like its methods and properties, and several providers can then serve it at once, each declared with `Service.provide(contract, { id, metadata, … })`. `ServiceBroker.query(contract, filter?)` returns every provider the broker reaches, in its own host and over rpc, as a list of `Service.Instance`: each carries the provider's typed metadata and, yielded, gives its client. The filter is an ECHO `Filter` over the metadata, so it is data a broker can forward. `ServiceBroker.get(contract)` picks the first provider when there are several. Code that holds no contract uses `ServiceBroker.list`, and `ServiceBroker.query(key, filter?)`, whose instances call each method by name with plain JSON. `ServiceInfo` gains `contract` and `metadata`. plugin-finance uses it: `GetPriceHistory` now asks the `PriceSource` services whose metadata names the instrument's asset class, and plugin-yahoo provides one instead of handling the operation.
  
  Catalogs too large to list are `ServiceRegistry`s, which plugins contribute through `Capabilities.ServiceRegistry` (`AppCapability.serviceRegistry`). Every broker now has `search({ text, key, filter, limit })`, answering `{ services, errors }`: the app's broker asks its own services and every contributed registry in parallel, reports a registry that fails instead of failing the search, and resolves a registry's listing under the caller's space, so `ServiceBroker.query(key)` finds and calls a listing a search returned. `ServiceBroker.fromRegistries` builds such a broker. The new plugin-apis-guru, plugin-modelcontextprotocol and plugin-apify cover the APIs.guru directory, the official MCP registry and the Apify Store, which bills runs to the Apify token stored in the space. Code mode's worker sandbox reaches `list`, `search`, `query` and the found services through the process's broker.
  
  plugin-studio adds a second discoverable contract, `VideoGenerator`, whose metadata states a price per second, and two operations on it: `listVideoGenerators` lists the generators the broker reaches, cheapest first, and `generateClip` makes one clip with a generator whose listed price fits a budget, reporting what is left. The new plugin-cloudflare-ai provides the contract once per text-to-video model in Cloudflare's AI catalog, billed to the account connected through plugin-cloudflare.
  
  Spend on services is recorded and capped as an aspect, without changing any type. Every call a process makes through its broker to a priced service writes a `Trace.ServiceCall` to the space's trace, billed to the tool call that made it and to the operations that call started; a provider can state what a call cost with `Budget.reportCost`, as plugin-apify does from the run's usage. `Budget` reads spend from those records and a cap from the `org.dxos.annotation.budget` annotation on any object, such as a chat or a task. The new plugin-budget shows both through three new surface roles that hosts render where they have room: `AppSurface.PromptAspect` (a budget strip by the prompt), `AppSurface.ItemAspect` (spend on a task row) and `AppSurface.ToolCallAspect` (the cost of a tool row, and the total in a run's header). plugin-registry adds a Services page to space settings that shows the space's registries and searches them.
- ab30077: Agents and sessions now live in one `@dxos/compute/Agent` module: `Agent.Session` (formerly `@dxos/assistant/Chat`, same DXN), `Agent.Agent` (formerly `@dxos/assistant/Agent`) and `Agent.Service` (formerly `@dxos/compute/AgentService`), with session verbs such as `Agent.waitForCompletion(session)` replacing the session handle. Breaking: `HarnessService` is removed in favour of `Agent.currentSession` and the `AiContext` / `TrajectoryStore` current-session helpers; `AgentProcess` is renamed `SessionProcess`; `makeInitialized` and `resetChatHistory` move to `@dxos/assistant/AgentSetup`; `Agent.addTask` / `deleteTask` require `Database.Service` instead of taking a database; `Agent.linkCompanion` takes `{ session, subject }` and `CompanionChatAnnotation` is renamed `Agent.CompanionSessionAnnotation` (stored id unchanged); `Agent.isOpenTask` moves to `Task.isOpen`, beside the new `Task.formatChecklist`. `Process.current`, `Agent.Thread` and the session, agent and thread process annotations are new.
- 06e681f: Add `MachineService` (`@dxos/compute/MachineService`): one service that lists the machines a compute process can reach (the host, local sandboxes and EDGE sandboxes), creates sandboxes, and returns `Machine` handles that run commands (`exec`), spawn a `Process` with streaming stdio (`spawn`, optionally `detached` and later re-`attach`ed) and transfer files. The framework supplies each platform's host — `@dxos/compute-runtime/node-machine` under Node and `@dxos/compute-runtime/tauri-machine` in the desktop app, through a scoped `bash -c` — and plugins add machines with `Capabilities.MachineProvider`: sandboxes, and in a Composer served by the vite dev server the dev shell's route as the host and local sandboxes through the sandbox helper the dev server starts. Breaking: `ShellService` is removed (use `MachineService.host`), and `@dxos/compute-runtime/node-shell` is now `@dxos/compute-runtime/node-machine`.
- cc0397f: Pipelines: a routine marked by a new `pipeline` field on `Routine`, here backed by a script, that the assistant builds, tests against the data its feed already holds, and the user deploys. Under the routine's form, the routine article shows a pipeline's state and its last run as a horizontal chain of ObjectNavigator cards, source to sink, whose rows are the items processed out of the feed's total, each stage's in and out counts and the artifacts it created, and the outputs, with Test, Deploy, Reset, Run now and Enable in the toolbar. Run now takes the feed's next batch and moves its cursor even while the pipeline is switched off, through the new `Trigger.Manager.runPending`. `@dxos/pipeline` stages and the sink report their counts through `Stage.Reporter`, which a script run writes to the trace as `pipeline.stage` events with each stage's position in the chain, `Stage.created` lets a stage say what it made and `Pipeline.run` takes a `name` for its sink, and a trigger enabled while the dispatcher runs takes effect at once. plugin-debug adds a Follow-ups space template: an inbox and an empty task list. `ObjectNavigator.Root` takes `sideCardMode`, so cards outside the focus column can render in full.
- b382ee0: Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
  
  A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, runs any other plugin's through `COMPUTE`, and reaches the services only EDGE holds through `SERVICE_BROKER`, bound to its space; both are bindings in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.
  
  A plugin host now routes every call through its env bindings: other plugins' operations through `COMPUTE`, host services and other plugins' contracts through `SERVICE_BROKER`, and credentials through `CREDENTIALS_SERVICE`, whose request names its space. A nested call carries the caller's `InvocationContext` (`PluginProtocol.InvocationContext`); the access token service, working set and agent pass only to a call in the same space.
  
  `PluginProtocol.AgentService` replaces the flattened `AgentSession`: one method per verb. A plugin drives processes, including `spawn`, `enqueueMessage` and `setAlarm` on the session, through ProcessManager, whose targets are `{ spaceId, pid }`. `SessionControlRpcs` moves from `@dxos/agent-runtime` to `Agent` in `@dxos/compute`. `DiscordSource.DiscordHttp` is gone: a host serves Discord HTTP through `DiscordService.fetch`.
  
  Env bindings are renamed: `FUNCTIONS_AI_SERVICE` is `AI_SERVICE` for bundles and functions, a function's `ACCESS_TOKEN_SERVICE` is `CREDENTIALS_SERVICE`, and a bundle reads `REGISTRY` only, no longer `TYPE_REGISTRY`. EDGE still binds the old names for bundles built before this release, but a bundle built from this release needs an EDGE that serves the new ones, so deploy EDGE first.
  
  `Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.
- 5780381: Add `@dxos/compute/Service`: a service contract made from a shape of methods, properties and events, and a provider (`Service.provide`) that builds one contract or one plain Effect tag from the tags it requires. On EDGE a plugin's operation can call a contract that another plugin provides, through verbs of its own in the plugin protocol (`Entrypoint.callService`, the scope's `contracts`). **Breaking:** the provider replaces the layer spec, so `@dxos/compute/LayerSpec`, `Capabilities.LayerSpec` and `AppCapability.layerSpec` are removed; contribute `Service.provide(tag, { lifecycle, requires, make })` through `Capabilities.ServiceProvider` (`AppCapability.serviceProvider`) instead, one provider for each tag.
- 5080a7d: Call a service defined by a contract over HTTP with `ServiceStub`, and serve one with `ServiceEndpoint`. Results of test runs can be sent to a QA service, and Composer's new QA plugin shows which tests are broken or flaky, since which commits, how performance changes, and the recorded demos. `Board` can fit its tiles to the width it has.
- 2718cd4: Scripts and code-mode programs can resolve any service with `ServiceBroker.get(tag)`, through a broker bound to their own process. A script run answers with the script's value and fails through the error channel with `Operation.ScriptFailure`; what the script prints is written as ephemeral `script.print` trace events (`Trace.ScriptPrint`) of its process, which the caller of the run reads, for example with `Process.awaitOutputWithEvents`. `Operation.ScriptResult` and `Operation.ScriptStats` are gone, and the script-runner contract (`ScriptRunner`, its `Request`, `Runtime` and `Requirements`) lives in `@dxos/compute-runtime`. A file or image a code-mode program prints reaches the model as the file itself (a `Trace.ScriptPrint` carries it out of the script's process). Each code-mode `eval` call runs as a script process, a child of the turn's process.
  
  The Skill Manager's `search` also lists plugins that are installed but not enabled (`kind: 'plugin'`, `enabled: false`), matched on their name, description and tags. The new `askToEnablePlugin` operation never enables a plugin: it returns the `plugin-prompt` surface for the agent to put in its reply, and the user's click on that card enables it. A host without the registry plugin lists no disabled plugins.
  
  The Skill Manager can create skills. `createSkill` makes a skill in the space from a name, a description and markdown instructions, files it where the app files new skills, and enables it in the current conversation. A key that a registry or space skill already has is refused; without a key, one is derived under `user.skill.`. `updateSkill` appends to (`append`) or replaces (`instructions`) a space skill's instructions, so preferences can be recorded over time. A plugin's skill cannot be changed. `enableSkills` now binds a registry skill by reference instead of copying it into the space.
  
  The File plugin reads spreadsheets and zip archives. `file.readTable` returns a sheet of an xlsx, xls, ods, csv or tsv file as a header and typed rows: numbers stay numbers and dates become ISO strings, following the file's own formats. `file.listEntries` lists a zip archive's entries, and `file.read` and `file.readTable` take an `entry` to read a file inside one. `file.read` now shows a spreadsheet as its rows and a small archive with every entry (a large one as its listing), so a model is never handed a file type its provider rejects; a code-mode program that prints such a file gets a note in its place.
  
  The trace panel builds its graph from the newest 2,000 trace messages instead of the space's whole trace history, which it re-read on every trace write: a space with a long history stalled the page about once a second while anything ran. `getTraceMessagesAtom` and `useTraceMessages` take a `limit`, and `traceMessagesQuery` builds the bounded query.
  
  A feed-sync hint for one space pulls only that space. After a round with nothing left to pull, the syncer already queued every space for the next full poll, so each hint (including the echo of every one of its own pushes) pulled every namespace of every space: about ten pulls a second while an agent wrote traces.
  
  A feed append no longer re-runs every live query over the space's documents. Repositioned or newly indexed feed rows produced an invalidation hint with no type or object constraint, which matched every space query, so a chat streaming into its feed re-ran the whole space's queries about once a second. Such a hint is now marked `feedsOnly` and skips queries that read no feed.
  
  The trace panel unmounts when the sidebar collapses or closes, not only when another companion is selected, so a hidden panel no longer keeps a live query over the trace feed.
  
  Stopping a chat turn puts the prompt back into the prompt box only when the agent had not accepted it yet; an accepted prompt stays in the thread and the box stays empty (`ChatModel.cancel` now resolves with the `withdrawn` request, if any). A prompt waiting in the agent's queue has a "Send now" action, which stops the running turn and sends that prompt next, with the other waiting prompts behind it in their order (`ChatModel.sendNow`, and the `send-now` thread event of `@dxos/react-ui-assistant`).
  
  A code-mode program stores its writes to feed items. The sandbox worker's ECHO client had no feed service, so `Obj.update` of a feed item changed only the program's copy and `Feed.append` and `Feed.remove` failed; `WorkerSandbox`'s `echo` option now takes an optional `FeedService`, which Composer passes and the workerd sandbox limits to the space. A feed item read by a client with no feed service throws `FeedItemWriteError` on a change instead of losing it, and `db.remove` of a feed item throws the same error naming `Feed.remove(feed, [item])`.
- 41b45cf: A sheet formula calls a Script by the name set in its properties, such as `=ROUND(B2*FX($B$1,$C$1),2)`, with no deploy step: the script runs in the app, and the formula's arguments fill its input fields in order. Calls nested in other functions work, and a cell waiting on a call shows `…` instead of 0. Deploying a script from its toolbar no longer fails with `Compiler not initialized`, and the Forex templates fetch rates the browser can read.
- c9e6cdc: Skills gain `resources`, named documents read on demand. Code mode's reference docs are now the resources of a Code mode skill that every Effect-dialect turn states; there, a program finds documentation with `yield* search(words)`, a full-text query over skills, their resources, operations and types that ranks what the query names first, and reads it with `yield* read(skill, resource?)`. `EFFECT_API` is replaced by `CodeModeSkill.API`. Ref traversal follows a map of refs, and a plugin's bundled spec is linked as the `spec` resource of its skills. Code mode has `Feed` in scope, and its docs cover feeds and foreign keys. An operation whose fields are all optional is handed `{}` when invoked with no input, and a routine whose runnable is a Script runs from "Run now".

### Patch Changes

- a457f12: Pass every argument to a service called under a budget, so a model resolved with `thinking: false` or a pinned provider keeps that option.
- 1ae3f18: Past `maxTurns` (still unset by default), code mode gives the model calls without tools to write its answer, instead of ending the request on a fixed notice. The Skill Manager's `queryTypes` lists the skills that manage a type (`skills`), and the projects skill tells the model to use it, so a model creates a project with `projects-create` instead of building it by hand. A hook can now run on `failed-request`, when a turn fails with an error; plugin-agent uses it to tell a channel conversation that its request failed before it replied, instead of leaving it silent.
- 664db09: plugin-kanban and plugin-crm build an EDGE bundle, so the Sales funnel, Organization research and Inbox assistant routine templates run from a remote trigger. A Script object that a trigger or routine runs is now bounded by 10 minutes rather than the script runner's 60-second default, which ended a mail pipeline such as Draft replies before it saved its first page.
- 7690d3c: `Process.runUntilSettled` takes `waitForFutureAlarms`. A process facet's `drain` now waits only for alarms that are due, so a process idling on a timer no longer holds it; a plugin process that fails as it starts is reported FAILED instead of erroring every later call.
- Updated dependencies [05d19a3]
- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [38ced3f]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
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
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [c0626bd]
- Updated dependencies [2464771]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [52152cd]
- Updated dependencies [37c0c6c]
- Updated dependencies [b382ee0]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [02584ce]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [2a3c74c]
- Updated dependencies [545ec28]
- Updated dependencies [acb123f]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/types@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/link@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/permission@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/vendor-kbn-handlebars@0.18.0

## 0.17.0

### Minor Changes

- cb058b9: `AttentionGlyph` draws activity in four slots (fill, mark, edge, corner) from a `treatments` prop; each treatment names its slot, hue, mark, priority and whether it animates, and at most one slot animates. The navtree glyph shows the progress monitors keyed `<uri>#<suffix>` to an object (new `useObjectProgressMonitors` hook): a pulsing star while one runs, a red edge when one fails. Agent turns report themselves as trace status updates (`withTurnStatus` in `@dxos/agent-runtime`), on the chat and on a companion chat's subject (`Chat.getCompanionSubject`), so a turn shows wherever it runs; `@dxos/compute` exports the terminal status messages (`Trace.StatusComplete`, `StatusFailed`, `StatusError`, `StatusCancelled`), and `StatusError` (`Failed`) ends a run that is not a sync without calling it one. Breaking: the glyph's `presence` and `syncing` props are removed; pass `treatments`. `@dxos/ui-types` exports `Hue`, which `IconHue` aliases; `Icon` accepts the `primary` hue.
- a18cb35: Lifecycle hooks are plugin capabilities (`AppCapabilities.HookDefinition`) instead of skill fields, and `Hook.SettingsAnnotation` on a space's properties or an agent's instructions turns each plugin's hooks on or off; space settings get an Assistant panel with one toggle per plugin. Breaking: `Skill.hooks`, `Skill.Hook`, `Skill.HookSpec`, `@dxos/assistant/SkillHooks` and the `begin-request` hook event are removed.
- a843e27: Add opt-in operation permissions. `@dxos/permission` is the permission DSL and its pure evaluator, with the design document: principals (any URI), subjects, commands with prefix coverage, UCAN-style policies, permissions, requirements, content-addressed grants with attenuation, revocation, consent, and `Check.check` over a `GrantSource`; `Guard` turns a principal and its grants into a process guard. In `@dxos/compute`, an operation can declare requirements (`Operation.RequiresAnnotation`, set with `Guard.requires`), and a process can be spawned with a `Process.Guard` (`SpawnOptions.guard`) that its children, detached ones included, inherit and can only narrow. An operation that declares requirements is refused with `OperationDeniedError` unless the invoking process's guard admits it; operations that declare none are never checked. `AgentService.GetSessionOptions.guard` spawns an agent session under a guard, so the agent's tool calls are checked. Guards are not persisted and are not yet sent to EDGE.
- 80818bc: A project's repositories are one ordered list, the `Repo.RepositoriesAnnotation` on the project, read with `Repo.getRepositories` and written with `Repo.setRepositories`. The first repository is the one bare issue numbers resolve against and the one a cloud coding agent starts in. plugin-code edits the list in the overview's Software group, above plugin-claude's code folder. A cloud session checks out the project's repositories in their order, then the repositories bound to the chat, each once. Agents edit the list with plugin-code's `CodeOperation.UpdateProjectRepositories` (tool `code-update-project-repositories`), the one tool of its new Project Repositories skill (`org.dxos.skill.code.repositories`).

  The project overview puts the most-used parts first. The name and description are edited in place, with the status as a pill in the top right corner, and both line up with the section headings. `Project`'s status carries an option table (title, hue and icon), so the pill reads Active, Paused, Blocked or Ended in its colour. Then come Notes, Artifacts (six at most until Show all), Milestones (each with its tasks' progress, and a button that opens the Tasks tab filtered to that milestone) and Specs, then a Config section of folded groups, each with a summary of what it holds. The project's own Agent group holds the instructions, skills and context. Other plugins declare groups with `ProjectCapabilities.ConfigGroup`: each field is a schema plus a function from the project to a writable atom, and the overview's form renders and writes it with no UI of the plugin's own. plugin-code declares Software with the project's repositories, and plugin-claude adds the project's code folder on this device, which the desktop app can still choose with its folder picker. A config field's `order` sorts the fields of a group several plugins fill.

  plugin-tasks' task list has a milestone filter beside its sort and grouping, kept per device with the rest of the list's view state. It keeps the tasks under the milestone, sub-tasks that inherit it included, with the ancestors of each.

  react-ui-form's `FormPresentation` gains `title` and `plain`, which render a text field alone as a page's title or as body text, and `section`, which renders an array as a section of its own, its add button on the heading's row. A field override takes a `presentation` of its own in place of the form's `layout`. react-ui's Input has `title` and `plain` variants for it, and Textarea a `plain` one: no well and no inset, and a plain Textarea is as tall as its text. A form's sections leave a wider gap between each other than between their rows, and a form's array rows start on the form's edge. An array field whose label is hidden keeps the label as its list's accessible name, and a text field drawn with no label takes it as its control's. A field override also takes an `action` (`FormFieldAction`): a button at the end of a text control that sets the field's value from what its function returns.

  Breaking:

  - `Project` 0.8.0 drops `repo`, `repositories` and `session`. plugin-projects' migration moves `repo` and then `repositories` into the annotation, each repository once, and drops `session`. Migrated projects cannot be read by an older build.
  - Delegating a task no longer seeds the chat's session config from its project, since `Project.session` is gone.
  - `Project`'s schema no longer has a Repositories field. The overview shows the list, in its Software group, only while plugin-code is enabled, which enabling plugin-claude also does.
  - A generic object update no longer reaches a project's repositories. The GitHub skill points an agent at the Project Repositories skill instead.
  - `ProjectSurface.Settings` is gone. Declare a `ProjectCapabilities.ConfigGroup` instead.

- aedf119: `Spec` moves to `@dxos/compute` (`@dxos/compute/Spec`, typename `org.dxos.type.projects.spec` 0.3.0) and holds its `.mdl` text as `content`, with the dialects it uses listed in `dialects`. A project owns any number of specs: `Project` 0.7.0 replaces `spec` with `specs`. The feature map moves from plugin-projects to plugin-code: the `Feature` type and its links, the canvas and board views, feature articles, companions and levels, the software package, the feature operations, task links, the feature templates and the feature and spec migrations. A spec's features and canvas layout are annotations on it. plugin-projects keeps projects, generic spec editing, extension packages and tasks, and gains the seams plugin-code fills: `ProjectCapabilities.SpecView`, the `ProjectSurface.SpecView`, `ProjectSurface.Level` and `ProjectSurface.LevelOverview` surface roles, and the `ProjectGraph`, `ProjectHooks`, `SpecCommands` and `LegacyProject` modules.

  Breaking:

  - `SpecDocument` is removed from `@dxos/types`. plugin-code's migrations fold each spec document into its spec, moving its text and file links, then delete it.
  - `Project` 0.7.0 replaces `spec` with `specs`, and `Spec` 0.3.0 replaces `document`, `features` and `layout` with `content`, `dialects` and annotations. Migrated objects cannot be read by an older build.
  - `@dxos/plugin-projects` no longer exports `Feature`, `FeatureEmbed`, `FeatureLink`, `FeatureMap`, `FeatureMapView`, `FeatureSpec`, `LegacyFeature`, `LegacyShowcase`, `LegacySpec`, `Showcase` or `SpecText`; import them from `@dxos/plugin-code/<Name>`. `FeatureOperation` is gone: its operations are in `@dxos/plugin-code/CodeOperation`, several renamed to name the feature (`Create` is `CreateFeature`, `ImportSpec` is `ImportSpecFeatures`). `FeatureSeed` and `FeatureEditingPlugin` move from `@dxos/plugin-projects/testing` to `@dxos/plugin-code/testing`.
  - The feature operations are handled by `@dxos/plugin-code/CodeOperationHandlerSet`, not `ProjectOperationHandlerSet`; EDGE's operation-service must register it for feature operations to run there.
  - Feature operation keys move from `org.dxos.operation.projects.*` to `org.dxos.operation.code.*` (`createFeature`, `updateFeature`, `deleteFeature`, `createSpec`, `updateSpec`, `addFeatureDependency`, `removeFeatureDependency`, `linkFeatureTask`, `createShowcase`, `getFeatures`, `importSpecFeatures`, `exportSpecFeatures`, `importFeatureLinks`), so their tool names change from `projects-*` to `code-*`. Skills saved with the old keys no longer name them.
  - The project skill (`org.dxos.skill.project`) no longer declares the feature operations; the new Feature Map skill (`org.dxos.skill.code.featureMap`) does.
  - Feature types, migrations, surfaces and operations are present only while plugin-code is enabled. plugin-code is not on by default in production or on mobile, so those users lose the feature map until they enable it.
  - At the project's own level, Add spec on an empty Specs tab opens the object form instead of making a spec through a feature operation.
  - Test ids: the Specs tab's view toggle is `projectsPlugin.specView.<id>` (was `projectsPlugin.featureMap.<mode>`), and the spec's text there is `projectsPlugin.spec.document` (was `feature-map.document`).
  - The `scan-feature-links` task and the `FEATURE-LINKS` spec move to plugin-code; the spec's id is `org.dxos.plugin.code.featureLinks`.

- 8d7d5e1: A run that continues with `Operation.runAgain()` shows as one run instead of one per invocation. `Trace.Meta.runId` holds the pid of the run's first invocation, and the trigger dispatcher stamps it on every retry. The routine's run history lists the chain as one run whose status follows its latest invocation, and labels a yielded run "Continuing". The trace graph draws a continuing run as a branch with one commit per invocation, then one commit once it finishes, or once the span timeout passes without a continuation. The sync progress meter keeps one bar across every run: mail sync sizes the remaining backfill on each run (Gmail's `resultSizeEstimate`, JMAP's `calculateTotal`), the progress sink holds that total across the gap between runs, and the count is the messages each run keeps.
- 101f620: Comments on a spec work end to end: a comment notification about a spec opens its project on that spec, with Comments beside it, and the agent answering the comment can edit the spec's blocks. A form in a spec shows another person's caret only in the field that caret is in.

  A navigation target can now carry view state. `ViewState.Patch` (from `@dxos/react-ui-attention`) holds fields to merge over one aspect's value, and `ViewState.patch` builds one. `NavigationTarget`, `ResolveNavigationTargets` and `LayoutOperation.Open` carry these patches, and Open applies them before its planks open.

- 8e2f718: A spec's compliance reviews are ECHO objects: `@dxos/compute/SpecReview` holds one review of a spec, with the commit it read, its date, its reviewer and a verdict per spec item. plugin-code records them from `.review.mdl` files, through GitHub file sync or a local checkout, and with the `code-create-spec-review` operation, and shows each item's newest verdict beside the spec and on a feature's requirements. A spec lists its reviews in the `SpecReview.ReviewsAnnotation`, and a review's `date` may carry a UTC time to order two reviews of one day. A GitHub `FileMapping` can `exclude` globs within its `match`. GitHub file sync moves a file's marker and key when an import answers with another object, and re-imports a file through the mapping that now claims it, so review files a binding held as specs become reviews.
- 901c1e4: Agent chats are now stored as an append-only log of `Trajectory.Event`s. Older feeds still load because their messages, bindings, alarms and fork links are converted to events in memory. Folded state is cached in SQLite, so reopening a chat reads only the events written since; the chat and an agent on the same device share that cache. Each thread and each agent turn is a branch of the chat's feed, so an agent never writes on the branch a person owns. `Feed.walk` takes `branch: 'all'` to walk every branch in local order and resume after a local cursor, and `Feed.setBranch` puts an item on a branch before it is appended. The trajectory modules are `@dxos/compute/Trajectory`, `@dxos/compute/Reducer` and `@dxos/compute/Transcript`. A durable operation can declare `optionalServices`, which a process receives when the runtime can resolve them and runs without otherwise. New chat feeds are created with indexing off (`TrajectoryStore.makeFeed`), so their events are not indexed or text-searchable. Breaking: chat feeds no longer receive new `Message`, `AiContext.Binding`, `Alarm` or `SessionLink` records, and `SessionStore.markInFlight` is removed.

  Light threads: with the assistant's new **Parallel threads** setting on, a prompt sent while the agent works starts a thread that runs in parallel instead of waiting. The new thread starts with a transcript of every running thread and can wait for one with the `thread_wait` tool; finished threads join the conversation. The chat colours each thread's gutter; a thread a newer prompt sends to the background becomes a card in its original place, and its answer appears where it completes. Another installed agent can share the chat (**Parallel thread agents**): a prompt starting with `@<agent>` runs on that agent, in a lane of its own. The trace panel draws each thread as a lane of its own.

  Forks: an answer's toolbar offers **Fork the conversation here**, which opens a thread that sees the chat up to that answer and then only what is sent in it. A fork stays apart from the main conversation, which shows it as a marker at the answer it forks at, until a person merges it (by default as a summary of its final answer). `TrajectoryStore.forkThread`, `forkOf` and `mergeFork` do the same from code, `AgentService.SubmitPromptOptions.thread` sends a prompt into a fork, and `ThreadingOptions.policy` sets which kinds of thread join main when they complete.

### Patch Changes

- Updated dependencies [c9a38c1]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [a458aef]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [7a8b279]
- Updated dependencies [498840b]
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
- Updated dependencies [59b9d5a]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [2bba392]
- Updated dependencies [592fdad]
- Updated dependencies [ece15ab]
- Updated dependencies [6ba7a88]
- Updated dependencies [074e3e6]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [392bed0]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [d159a7d]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b159f41]
- Updated dependencies [8a66e4e]
- Updated dependencies [768db81]
- Updated dependencies [841c4f7]
- Updated dependencies [901c1e4]
- Updated dependencies [df65316]
  - @dxos/types@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/ai@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/schema@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/vendor-kbn-handlebars@0.17.0

## 0.16.0

### Patch Changes

- @dxos/echo@0.16.0
  - @dxos/link@0.16.0
  - @dxos/schema@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ai@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/protocols@0.16.0
  - @dxos/vendor-kbn-handlebars@0.16.0

## 0.15.0

### Minor Changes

- 94ec06d: A Discord back-index runs as a trigger-driven operation that extracts facts a page of messages per model request and appends them to a fact feed, with its progress kept in ECHO; an agent's brain on EDGE indexes the fact feeds registered with it.

  - `@dxos/compute` / `@dxos/compute-runtime`: `FeedSpec.batchSize` (`Trigger.specFeed(feed, { batchSize })`) delivers that many consecutive feed items per invocation as `event.items`; `event.item` stays the first. `Trigger.Manager.resetTrigger` rewinds a feed trigger to the start of its feed and fails with `TriggerNotResettableError` for any other kind. Breaking: every `Trigger.Manager` and `RemoteTriggerManager.Manager` must provide `resetTrigger`.
  - `@dxos/edge-compute` / `@dxos/edge-client`: a remote feed trigger is reset on EDGE (`EdgeHttpClient.resetTrigger`), and `EdgeHttpClient.addBrainFactFeed`, `removeBrainFactFeed` and `listBrainFactFeeds` manage a brain's fact feeds.
  - `@dxos/pipeline` / `@dxos/pipeline-rdf`: `Stage.batch` groups consecutive items (optionally weighted) and runs one effect per group. `indexFactsBatch` and `indexFactsBatchStage` extract several documents as one tagged transcript per model request and attribute each fact to its message; `FactPipeline.run(docs, { batchSize })` does the same, and without `batchSize` keeps one request per document.
  - `@dxos/crawler`: `CrawlState` is an ECHO type holding a crawl's frontier, per-target cursors, run status and the content hash of each message already extracted, and `StateStore.layerEcho(state)` keeps the crawler's state in it. Its setters mutate a draft, so a caller batches several writes in one `Obj.update`. `extractFactsStage` extracts 25 messages per request by default (`batchSize: 1` keeps one per message). Breaking: every `StateStore.Service` must provide `resetTargets` and `removeTargets`.
  - `@dxos/client` / `@dxos/protocols`: `space.internal.export({ feedIds })` writes a JSON archive holding only those feeds and their items, and `client.spaces.import(archive, { into })` merges a JSON archive into an existing space, skipping objects and feed items it already holds.
  - `@dxos/plugin-discord`: `DiscordOperation.CrawlDiscordChannels` takes `state` (a `CrawlState`) and `facts` (a fact feed) and runs at most `maxSteps` pages per invocation with the space's Discord token; it no longer keeps a session SQLite runtime. `DiscordOperation.ConfigureBackIndex` creates or updates the crawl state, fact feed and the remote timer trigger that runs it. `DiscordSource.Endpoint` points the Discord REST client at another base and fetches it directly rather than through the CORS proxy, and `DiscordChannel.kaiApplicationId` and `KAI_APPLICATION_IDS` name the EDGE-hosted Kai bot outside the plugin.
  - `@dxos/plugin-agent`: `FactFeed.FactItem` stores one extracted fact as a feed item, and `AgentOperation.AddFactFeed`, `RemoveFactFeed` and `ListFactFeeds` register fact feeds with the agent's brain on EDGE.
  - `@dxos/plugin-space`: `dx space export --feed <id>` and `dx space import --into <space>`.

### Patch Changes

- Updated dependencies [9b2a2c0]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [0420f87]
- Updated dependencies [cd70a43]
- Updated dependencies [45ab961]
- Updated dependencies [16bde33]
- Updated dependencies [ef9aea9]
- Updated dependencies [37edd53]
- Updated dependencies [7b47951]
- Updated dependencies [2b6a93a]
  - @dxos/echo@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/ai@0.15.0
  - @dxos/link@0.15.0
  - @dxos/schema@0.15.0
  - @dxos/types@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/vendor-kbn-handlebars@0.15.0

## 0.14.0

### Minor Changes

- ec6da5a: A chat can run on Claude Code on this computer or on EDGE.

  A chat names the durable process that runs it in `session.process`. Plugins contribute agent processes through `AssistantCapabilities.AgentProcess`, and `AgentService` spawns the one a chat names, falling back to the assistant's own. The Claude plugin's Claude Code process starts the agent through the new `ShellService` (`@dxos/compute/ShellService`), which runs operating-system processes and bash scripts for a compute process. Each process gets its own instance, and every child it started ends when that process ends. The Node.js implementation is `@dxos/compute-runtime/node-shell`.

  "Claude Code (cloud)", built on plugin-code's new `EdgeAgent.make`, runs a chat's turns on EDGE's coding-agent process in a sandbox container. The session keeps working with no client connected, and EDGE restarts the container and resumes the turn when the agent dies or stalls. Each turn lends the process the user's credential, so the credential never enters the container. The cloud session runs unattended by default: a permission request is denied on the spot, and the agent skips that step and carries on.

  A new **Claude Code** connector stores a Claude subscription token: open a terminal, run `claude setup-token`, and paste the token it prints. The token is kept apart from the Anthropic API key. Claude Code on this computer receives it as `CLAUDE_CODE_OAUTH_TOKEN`, and the cloud harness lends it in preference to the API key.

  A project lists the GitHub repositories its cloud sessions work on (`Project.repositories`), set in the project's header next to its name. The sandbox checks out the project's `repo` and each listed repository before the agent starts. Each turn lends the space's GitHub token to EDGE, resolving it through EDGE when EDGE holds it, and EDGE proxies the sandbox's git calls with it, so the token never enters the container either. The project folder setting applies only to Claude Code on this computer.

  The Code plugin's coding-agent permission setting gains `bypassPermissions`, which never asks and runs everything.

- a1e64db: A chat hosted on EDGE now shows its working indicators, phases and streamed reply for the whole turn, instead of reading idle while the agent works. `AgentProcess` takes a `resident` option that keeps the process for the next prompt rather than spawning a new one per turn, and `subscribeEphemeral` takes `{ replay }`. Breaking: plugin-assistant's `AiChatProcessor` is now `ChatModel` (`useChatProcessor` → `useChatModel`, `getProcessorState` → `getChatModelState`, and the `processor` prop of `Chat.Root`/`ChatPrompt` → `chatModel`).
- 28bb45b: Operations now run as processes through `Process.Manager`, and durable operations are declared in two stages: `Operation.makeDurable({ ... })` (which accepts an optional `name`) followed by `Operation.withDurableHandler(...)`. Breaking: spawn a durable operation with `Process.spawn(durable, input)` and read its result with `Process.awaitOutput`, wrap a plain operation with `OperationProcess.make(op)` from `@dxos/compute-runtime` (which replaces `DurableOperation.fromOperation` and finds its handler in the process context), and reattach with the new `Process.Manager.attach`; `invokeFiber`/`attachFiber`/`OperationFiber` are removed. `Process.Handle` is merged into `Process.Process` (`parentId` → `parentPid`, `Process.Handle.Any` → `Process.Any`); processes are built only by the runtime, so fixtures use `makeTestProcess` from `@dxos/compute-runtime/testing`. `Trigger.Monitor`/`Trigger.TriggerMonitorService` are renamed `Trigger.Manager`/`Trigger.ManagerService`, and compute-runtime's `TriggerMonitor` module is now `TriggerManager`.

### Patch Changes

- 5324de6: Switching a routine's action between Instructions and an operation no longer carries one kind's trigger inputs into the other: a stray `input: {}` (or an operation's `connection`) failed every run until EDGE switched the trigger off. Switching a broken trigger back on now repairs it. Pressing Sync on an account whose sync routine is switched off now shows a toast that links to the routines panel, instead of retrying EDGE's 409 refusal for about 30 seconds. The trigger manager refuses a disabled trigger with a typed `TriggerDisabledError`, and EDGE force-runs no longer retry a 409 that is not about the trigger being switched off.
- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
  - @dxos/echo@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/ai@0.14.0
  - @dxos/link@0.14.0
  - @dxos/schema@0.14.0
  - @dxos/types@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/vendor-kbn-handlebars@0.14.0

## 0.13.0

### Minor Changes

- bbe9f18: Agents gain a brain: each member talks to an agent in their own private chat, the agent records facts from every turn in an RDF fact store and watches them against the goals people set, and a matching fact wakes the requester's chat with an update, relayed as a synthetic system note. The brain runs in memory locally and as a SQLite Durable Object on EDGE. Fact extraction now works with Anthropic structured output, and `@dxos/compute` adds `Process.EnvironmentService`, and `Process.currentEnvironment`.
- 68dc875: Process definitions are now durable operations: `Process.make` → `Operation.makeDurable`, `Process.Process` → `Operation.Durable`, `Process.Callbacks` → `Operation.DurableHandler`, `Process.ProcessContext` → `Operation.DurableContext`, and `BaseServices`/`ChildEvent` move to `Operation`. `Process.fromOperation` moves to `@dxos/compute-runtime` as `DurableOperation.fromOperation`. The `Process` name now means a running process: `Process.Info` → `Process.Process`.
- 246ee3c: Add `@dxos/plugin-agent`, an agent that talks to people through any channel, remembers them as ECHO objects, reads every conversation turn into facts, relays messages, and keeps one-time and ongoing ("keep me posted") watches whose updates it writes from the conversation's context. Every subpath of the package is a namespace: `AgentState` and `AgentKnowledge` (each with a `Root` container), one per skill (`ConversationSkill`, `GoalsSkill`, `InterviewSkill`, `ModesSkill`, `NoteTakerSkill`, `RelaySkill`), and one per type and operation set.

  `@dxos/plugin-thread` channel backends can now open direct conversations (`openDirect`), post into threads (`threads.send`), run a connection (`connection.start`/`stop`/`status`), and return a send receipt. New operations `sendToChannel`, `openDirect`, `connectChannel`, `disconnectChannel` and `getChannelStatus` dispatch to them, and the handlers are published as the `ThreadOperationHandlerSet` subpath. The Discord and Slack plugins implement these backends.

  An agent prompt can name its sender: `AgentProcess` accepts `{ prompt, sender?, properties? }` as well as a bare prompt (`AgentInput`, `makeInputMessage`), `AgentService.Session.submitPrompt` and the assistant's request and session take a `sender`, and the model sees a named sender as `[From: <name>]`. `useChatProcessor` and `AiChatProcessor` take a `sender`, and `ChatThread` takes a `userHue`.

  `Agent.loadChat` no longer picks a chat bridged from an external conversation as the agent's primary chat, and finds chats with a child-of filter so it also works on EDGE. `Agent.makeInitialized` accepts a skill ref, and `Skill.makeRef` binds a database skill as-is and any other by registry URI.

  The `ProfileOf` relation moves from `@dxos/plugin-crm` to `@dxos/types` with its typename unchanged, so existing profiles still resolve. `EdgeHttpClient.request` makes an authenticated call to any EDGE route. `pipeline-rdf` exports `DEFAULT_MODEL`. `FormInlineAnnotation` now survives the JSON-schema round trip. A plugin that declares two modules with the same id now fails when it is constructed instead of silently dropping one.

- 596728d: `Process.Manager` (`Process.ManagerService`) replaces `Process.Monitor`: it keeps the process-tree reads and trace stream that span local and remote runtimes, and adds `spawn` and `handles` verbs that take a `Process.Location`, so a caller no longer holds the local and remote managers separately. `Process.isTerminal` and `Process.isExited` replace hand-written checks of terminal process states.

  Breaking: `Process.Monitor`, `Process.MonitorFilter` and `Process.ProcessMonitorService` are removed (use `Process.Manager`, `Process.Filter`, `Process.ManagerService`); `ProcessManager.Handle`, `Status`, `SpawnOptions` and `ListOptions` move to `Process`; `ProcessMonitor.layer` is now `UnifiedProcessManager.layer`; the local manager exposes `processTreeAtom` and `subscribeToTraceMessages` directly instead of `monitor`; the `Capabilities.ProcessMonitor` capability is now `Capabilities.ProcessManager`; and `AgentService.layer` requires `Process.ManagerService` instead of both process managers.

- dde8f43: Add `SqlService`: operations and processes declare it and call `SqlService.database({ name })` for an Effect `SqlClient`, including `withTransaction`. Locally it runs on the client services host, which rejects statements that touch SQLite internals, host tables or another database's tables, and connection-level commands such as `PRAGMA` and `ATTACH`.

### Patch Changes

- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [c6922ce]
- Updated dependencies [1ef899b]
- Updated dependencies [1b2e9f3]
- Updated dependencies [5a27d5c]
- Updated dependencies [32f32a0]
- Updated dependencies [dc16fdd]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [2e96a73]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [c7cc480]
- Updated dependencies [161f994]
- Updated dependencies [3e73e53]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [7715216]
- Updated dependencies [1737cad]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [4f8e566]
- Updated dependencies [fcbb5c4]
- Updated dependencies [a449958]
  - @dxos/echo@0.13.0
  - @dxos/ai@0.13.0
  - @dxos/types@0.13.0
  - @dxos/link@0.13.0
  - @dxos/schema@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/vendor-kbn-handlebars@0.13.0

## 0.12.0

### Minor Changes

- 4ececc6: Projects and chat sessions can be archived. An archived object leaves the navigation tree but stays
  listed in the space's Database section, where its card shows an "Archived" badge and an Unarchive
  action. Types opt in with `ArchivableAnnotation`; the archive state is `ArchivedAnnotation` in the
  object's meta. `Filter.annotation(annotation)` matches entities carrying any meta annotation, and
  `Filter.annotation(annotation, value)` those whose scalar value is equal, in memory and in SQL.
- b8762ef: Chat context binding is now contributed through the `SubjectContext` capability: a chat opened against an object binds whatever every applicable provider derives from it, rather than a hardcoded set of cases. Project chats are ordinary companion chats — `ProjectOperation.CreateChat` is removed, and a project's instructions and skills reach its chat through a contributed provider. Adds `Skill.resolveAnnotatedSkills`, which resolves a type's declared skills across the registry and the space with a space copy (a fork) winning.
- a3d45c4: Hide objects from the collection tree when their type is not available in the build, and hide the plugin-registry button in builds without the registry. `Skill`, `Agent` and `Sequence` icons now share the amber hue of `Session`, `Project` and `Routine`, and a curated build no longer offers creating the unfinished `Agent` and `Sequence` types (`AssistantPluginOptions.experimentalTypes`).
- b63506b: `SessionConfig` (`@dxos/ai`) describes how an AI session runs — for now its model. **Breaking:** `Chat.model` (a ref whose URI was the model DXN) is replaced by `Chat.session: SessionConfig`, and `AgentService.Conversation.model` by `Conversation.session`; a model stored on an existing chat is not carried over, so that chat starts on the default once. `Project.session` sets the default for the sessions a project starts: a chat it creates, or one it delegates tasks to, is seeded from it (`Chat.seedSession`), and a model later picked in the chat stays the chat's own.

  `Tree` takes `indentGuides`, a vertical line down each open branch's children under the branch's chevron; a windowed tree draws it as per-row segments. The task list always shows them. **Changed geometry:** every tree indents each level by one block (`TREE_BLOCK`, 1.5rem — the icon plus a compact `IconButton`'s padding), which is also the width of the chevron column and the icon cell, so a child's chevron is centred under its parent's icon (previously an 8px step). A windowed tree now animates disclosure: opened rows fade in, and a close conceals the children before the branch collapses. A branch's count badge centres its number.

  The debug console's `report` command sends the title as the issue body when `--body` is omitted. `SystemIconButton.Clipboard` keeps a visible label through a copy, so a chip naming what it copies no longer changes size. A task's mnemonic chip renders in the monospace face, and a file card fits its image inside the card by default. Registry plugin cards carry a shadow, and the neutral surface (neutral tags, callouts, badges) is lighter in light mode.

- 26e31c1: The Gantt speaks its own vocabulary — groups, lanes, segments and markers — and no longer knows what it is charting; `sessionTimelineToGantt` maps a session timeline onto it, mapping a process to a band, a task to a lane, and a delegation to the node it opened out of. `GanttLane`'s three references are now distinct (`groupId` is which band, `parentId` is what it nests under, `openedFrom` is what caused it), where one overloaded `parentId` previously carried all three and made a task hierarchy and a process tree mutually exclusive. A lane owns `segments` rather than one interval, so work in bursts draws as several bars with the idle gaps left empty.

  `axis: 'event'` measures the axis in events rather than duration — one fixed step each, so a burst and a lull read alike and an event already drawn never moves, which is what makes a live chart watchable. It is now the default. `animate` slides an arriving event out of the one before it and grows its lane's bar to meet it, and the chart follows the live edge with an eased drift while the reader is at it.

  `Trace.DelegationCompleted` records that a delegated sub-agent reported back — the counterpart of `DelegationSpawned`, and the only durable evidence the return happened, since a child's own trace ends with its operation. The timeline turns it into `returnedTo`, and the chart draws it as `closedInto`.

  Breaking for `@dxos/react-ui-trace`: `GanttLane` drops `kind`, `taskId`, `start`/`end`, `tokens` and `toolCalls` (use `segments` and the opaque `meta`), `GanttMarker.kind` is an uninterpreted string, `Gantt.Root` takes `groups`, and `Gantt.Chart` forwards its ref to a `ScrollArea` rather than the `svg`.

- 8c20ee2: The session gantt now separates a run's events by task.

  Both tools that move a task's status — the planning tool's `update-tasks` and `plugin-tasks`' `UpdateTask` — write a new `task.statusChanged` trace event. Nothing else in a trace says which task an agent was working on, so `buildSessionTimeline` reads those events to cut a session into one segment per task: the task lane gets a span of its own, nodes where it started and finished, and every marker inside the segment is attributed to it rather than piling onto the session bar.

  Only tasks on the session's own checklist take part in the cut, and a task that is only ever closed — delegation marks everything it hands over `started` before the agent's first turn — is cut from the previous boundary, but only on the transition out of `started`: a task merely dismissed claims nothing, and a second close (`review` → `done`) mints no segment overlapping the task then active. A delegated task is drawn as the child session that worked it, so its segment is dropped rather than moved onto a bar whose span does not contain those markers.

  The project's pipeline chart also draws its own lane names and per-lane totals: a ledger row is several lines tall and a chart row is one, so nothing lined up between them.

- 608a172: The client services stack is built from `LayerSpec`s aggregated by a `LayerStack`, instead of a hand-written chain of `provideMerge` calls.

  Each part of the stack is its own top-level spec declaring the tags it requires and the tags it provides, so build order — and which specs are built at all — follows from the graph. `clientServiceSpecs` is the list of them with the option-driven choices applied, and `makeClientServicesStack` is what every embedder builds: the worker runtime, `LocalClientServices` and the test `ServiceContext`. They reach services through `resolve(tag)` rather than a context of everything.

  `LayerSpec` takes an `eager` flag, and `LayerStack` builds those specs when a slice initializes rather than waiting for one of their tags to be requested. Specs are resolved lazily by tag, so a spec whose point is a side effect — registering an rpc service, subscribing to lifecycle events, attaching a replicator — provides nothing anyone asks for and would never run. `eager: true` builds it (with whatever provides its requirements) as soon as the slice's own requirements are in place, once per slice. `LayerStack.init` builds those specs without asking for a tag, which is how an embedder starts a stack whose point is its side effects.

  `LayerStack.layer` declares the ambient services as tags rather than taking an opaque `Context`, so the returned layer requires exactly those tags and a missing one is a compile error instead of a silently pruned spec. `LayerStack` still accepts ambient `services` directly: a context available to every slice as if a lower-affinity one provided it, which is the only way into the lowest slice.

  `LayerStack` also disposes a slice's batch runtimes newest first rather than concurrently: a batch materialized later may hold services from an earlier one, and Effect orders finalizers only within a single runtime.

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

- 78523d2: Model-facing tool names now derive from an operation's DXN key, never from `meta.name`.

  `Operation.toolName(op)` is the single derivation — strip the constant `org.dxos.function.` prefix, kebab-case each camelCase segment, join with `-`, so `org.dxos.function.markdown.create` becomes `markdown-create` and `org.dxos.function.project.artifactAdd` becomes `project-artifact-add`. Keys outside that prefix keep every segment. `Operation.toolNameFromKey` does the same for a persisted record's key.

  Both the tool runtime and `Skill.toolDefinitions` use it, so a skill's `tools` array and the names the model calls are one identifier space; the lookup that previously bridged the two is gone. This makes `meta.name` pure display copy — rewording it no longer renames a tool — and removes the live collisions where `create` was claimed by plugin-markdown, plugin-script and plugin-sheet, `open` by plugin-markdown and plugin-transcription, and `update` by plugin-markdown and plugin-script. `createToolkit` now asserts tool-name uniqueness across an assembled session toolkit.

  The derivation is not injective: kebab-casing makes `webSearch` and `web-search` converge, and
  hyphenated segments are live (`plugin-crm`, `web-search`). Two keys claiming one name is an authoring
  error, caught by `Operation.findToolNameCollisions` where the app registers every operation, and by the
  tool resolver, which fails rather than picking the first match.

  Breaking for anything that hardcodes a tool name: skill instruction texts should interpolate `Operation.toolName(Op)` rather than spell the name out, and recorded model-conversation fixtures that captured the old names must be regenerated.

- f112c37: New `@dxos/react-ui-trace`: the `Timeline` commit graph and `Gantt` (moved from `@dxos/react-ui-components`), the `ProcessTree`, a presentational `TracePanel`, and the pure builders behind them — `buildExecutionGraph` (span tree → commits) and `buildSessionTimeline` (sessions, tasks and sub-agents on a time axis, now over a `Session` input rather than a `Chat`). The agent trace events (`AgentRequestBegin/End`, `CompleteBlock`, `PartialBlock`, `DelegationSpawned`, `RequestPhase`, `McpServerError`) move from `@dxos/assistant` to `@dxos/compute` `Trace`, and `Process.isHarnessHost` identifies a conversation's agent process by its annotation, so the package depends on the compute layer only. `@dxos/react-ui-components` no longer depends on `@dxos/assistant`; the message-based `useExecutionGraph` hook is gone (its two consumers inline it). `@dxos/plugin-assistant` keeps the app-bound `TracePanel` container and `useSessionTimeline`, whose lanes now carry `sessionId` instead of `chatId`.

  TracePanel: processes are multi-selectable (click selects one, meta-click toggles; selection kept in view state) and the trace narrows to the selected processes and their children; each trace line shows a `HH:mm:ss` timestamp. `Tree` gains a `multiple` selection mode where a plain click selects a row alone and a meta-click toggles it (`onSelect` reports `meta`), and `createStaticTreeModel` an `isCurrent` seed. `Accordion.Root` gains `rounded`.

- 4a10672: New `useOperationHandler(operation, map?)` hook: suspensefully resolves an operation's handler as an effect fn (`(input) => Effect<Output>`), or — with `map` — as a callback-args binding (`(...args) => Effect<Output>`). The component suspends while the handler's module lazy-loads; a miss throws `NoHandlerError`. Resolution goes through the new `Capabilities.OperationHandlers` singleton — the merged reactive handler set the process manager already builds for the operation invoker, now also contributed as a capability. `OperationHandlerSet.reactive` memoizes `getHandlerFor` promises per key (invalidated when contributions change) so React's `use` can resume suspended renders, and `OperationHandlerSet.findHandler(set, definition)` is the definition-typed promise counterpart of `getHandler`.

  `useSpaceCallback` now passes the returned callback's arguments through to `fn`, so gesture handlers can build effects from per-call inputs. BREAKING: the optimistic-overlay layer is removed entirely — `useOptimisticOperation`, `OptimisticBinding`, `useOptimisticQuery`, and the `@dxos/app-framework/Optimistic` module. Local-first sync writes need no overlay; a query view is a memoized `Atom.make` over `query.atom` read with `useAtomValue`.

  New `Ref.peek()` / `Database.peek(ref)` — the target when already materialized: the pinned target or a side-effect-free working-set lookup; never throws, never triggers loading. `Ref.target` is deprecated in its favor (it loads and registers a resolution callback as side effects, and can throw). Compose `Database.peek(ref) ?? (yield* Database.load(ref))` for a sync-when-materialized read with an async fallback — an effect built only from materialized refs runs under `Effect.runSync`. `Database.load` itself is unchanged — its async resolution also settles a just-added object into its own document, which flows like branching depend on. `TaskSet.resolveParentTask` uses that composition, and its cycle check walks the candidate's `parentTask` ancestor chain (equivalent to the old subtree collection, and it sees cross-set descendants) instead of querying.

  BREAKING: `TaskOperation.MoveTask`'s input requires a `taskSet` ref alongside the task and its handler needs no services. With loaded refs the whole operation completes without an async boundary — a drop runs it with `Effect.runSync` so the write lands in the gesture frame, with no optimistic overlay — while unloaded refs (e.g. an agent caller) load asynchronously through the same path.

### Patch Changes

- 5180720: A failed lazy operation handler load is no longer memoized, so retrying the operation re-imports the module. Previously `OperationHandlerSet.lazy` cached the rejected dynamic-import promise, so once a chunk fetch failed — e.g. a stale asset hash after a redeploy — every later invocation of that operation rejected instantly without re-fetching, and only a page reload recovered.
- 7c426d4: Present operations that yield via `Operation.runAgain()` (`RunAgainError`) as a distinct "incomplete" state in the trace graph and routine run list, rather than a hard error, since the run will be re-invoked. The `operation.end` trace event now carries the failing error's `errorCode` so consumers can distinguish a run-again yield from a genuine failure.
- 256f286: Projects gain a lifecycle `status` field (`active | paused | blocked | ended`), surfaced through the MCP-projected verbs, and plugin-projects ships a project-management skill for external agents — including the `/codeProject setup` flow that binds a repo to an existing space. The skill's key segment is `codeProject` because the segment doubles as the projected MCP prompt name and plain `project` belongs to assistant-toolkit's own skill.

  `toEffectSchema` recognizes ECHO's reference sentinel before the generic `type: 'object'` branch, so a reference node widened with structural keywords (as a wire boundary may do for schema-unaware consumers) decodes as a reference instead of a plain struct. Serialization is unchanged — persisted schemas stay byte-identical to previous releases.

  Worker (`workerd`) bundles no longer pull in React. Wrangler resolves `workerd, worker, browser` and never `node`, so a `#capabilities` map offering only `node` and `default` handed workers the browser barrel and its React surfaces. Every plugin with a headless entry now resolves a server-safe barrel under a `workerd` condition, and the `check-module-structure` guards trace with `workerd,worker` — the conditions a worker actually resolves — so a reintroduced leak fails the check instead of passing against a build that is never shipped.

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
- Updated dependencies [f3f55a8]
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
- Updated dependencies [dcf911b]
- Updated dependencies [b63506b]
- Updated dependencies [b83b831]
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
- Updated dependencies [915db6a]
- Updated dependencies [3e02201]
- Updated dependencies [6c25ed3]
- Updated dependencies [2e4c299]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [782a442]
- Updated dependencies [b02fe16]
- Updated dependencies [7b49616]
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
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [8ca2ac7]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
- Updated dependencies [3ea0b0f]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bcfe4c5]
- Updated dependencies [6328de3]
- Updated dependencies [12b6618]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [ca34a80]
- Updated dependencies [9f2557b]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [63e500b]
- Updated dependencies [cd4da46]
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
- Updated dependencies [eb95cd7]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [17ed864]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [9e91762]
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
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [bda45ac]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [6a1ec57]
- Updated dependencies [d8e9de1]
- Updated dependencies [72b2984]
- Updated dependencies [693d1b4]
- Updated dependencies [32584c9]
- Updated dependencies [32353e6]
- Updated dependencies [3ea8217]
- Updated dependencies [559acfa]
- Updated dependencies [1862edc]
- Updated dependencies [8bf4620]
- Updated dependencies [97efbaa]
- Updated dependencies [5d816a6]
- Updated dependencies [85e6347]
- Updated dependencies [578b543]
- Updated dependencies [40b50c2]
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
  - @dxos/ai@0.12.0
  - @dxos/schema@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/link@0.12.0
  - @dxos/types@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/log@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/invariant@0.12.0
  - @dxos/vendor-kbn-handlebars@0.12.0

## 0.11.1

### Patch Changes

- @dxos/ai@0.11.1
- @dxos/echo@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/protocols@0.11.1
- @dxos/schema@0.11.1
- @dxos/types@0.11.1
- @dxos/vendor-kbn-handlebars@0.11.1

## 0.11.0

### Minor Changes

- a19443b: Add a `direct` trigger kind that is invoked on demand rather than scheduled by the dispatcher, along with its spec/event constructors and an `isManuallyInvokable` helper.
- 5e7839e: Mailbox sync progress can now be cancelled from the sync meter: for an edge-executed sync trigger the cancel control stops the current run and its continuation chain, while the trigger's schedule stays enabled and re-syncs on its next tick. `@dxos/compute` now exports the `Cancellation` service the runtimes provide (`Cancellation.Service`) and operations observe (`Cancellation.signal`).

  Breaking:
  - `@dxos/app-toolkit`: `ProgressTraceSinkOptions.terminateProcess` is renamed to `cancelProcess` and takes a `CancelTarget` (pid, space, runtime, trigger) instead of a pid, so a cancel can be routed to the runtime that owns the run.
  - `@dxos/compute-runtime`: `SwarmRemoteTraceMonitorOptions.subscribe` yields `SwarmTraceBroadcast` (`{ payload, tags }`) instead of a bare payload — the envelope tags carry the ref-typed trace meta dropped by the wire codec.

- 6067460: `McpToolAnnotation` opts an operation into MCP projection: a name, model-facing description, safety class (`read`/`write`/`destructive`), and aspect, applied at the definition site with `Operation.mcpTool({ … })` and read back with `Operation.getMcpTool`. The annotation rides through `Operation.serialize` into the persisted record, so a remote projector (edge mcp-space-service) discovers tools from the operation registry instead of a hand-maintained table. Projected operations must be remotely invocable — refs in, JSON snapshots out, serializable schemas, worker-safe handlers.
- f7d7735: Add `Project` (`@dxos/compute`), the successor to `Topic`, holding owned instructions, routine references, and an artifacts collection; the `Routine` schema moves into `@dxos/compute` alongside it. `Instructions` gains a structured `commands` field, surfaced as sentinel-command autocomplete in the assistant chat prompt. The existing `@dxos/types` GH/Linear-style `Project` (name, description, image) is renamed to `ExternalProject` to free the typename for the new concept. `dx-input` now owns its full input chrome (padding, focus shift, a single-band ring/border treatment) so markdown-backed fields match plain inputs.
- 7b270f2: Subscription triggers now report a real mutation type on `SubscriptionEvent.type` — `'created' | 'updated' | 'deleted'` (previously the placeholder `'unknown'`; the field is now a narrowed literal). Subscription semantics (create/update/delete) apply uniformly to both the space database and feed items — build a feed-scoped subscription with `Trigger.specSubscription(Query.select(...).from(Scope.feed(...)))`. Change detection is content-signature based (feed-backed objects are unversioned), and deletes are detected uniformly via queryable tombstones (`deleted: 'include'` + `Obj.isDeleted`) for both sources — a feed removal now leaves a body-preserving tombstone in the index.
- 37c17cc: Project model unification, phase 1 (breaking, no data migration — nothing deployed). Two forms of work: markdown checklists (`Outline`) are the cheap, fluid form; ECHO `Task` objects in a `TaskSet` are the durable, assignable form; promotion links the two. `ExternalProject` becomes `TaskSet` (`org.dxos.type.taskSet@0.2.0`); containment is the ECHO parent edge (`TaskSet → Task → sub-Task`), replacing the `Task.project` ref. `Task` 0.2.0 renames `assigned: Ref<Person>` to `assignee: Actor` (human by Person ref/email/name, agent by DID) and adds `failed`/`cancelled` statuses. `Outline` moves into `@dxos/types` (0.2.0) with checklist markdown helpers and the task-promotion helpers. `Project` 0.3.0 adds `goals`, `outline`, and `taskSet`. The `Plan` type is REMOVED: a conversation's working set is its outline (`Chat.outline`; project chats write the project's outline) plus promoted Tasks; the planning skill edits checklist markdown, and delegation promotes to a durable agent-assigned Task the supervisor reconciles over.
- 08a3eea: Plumb ephemeral trace events through the swarm (DX-1125).

  Adds tag-based broadcast pub/sub over the existing swarm messaging layer (spec 1): a message may carry `tags` instead of a single `recipient`, and a subscriber registers a tag set and receives any broadcast whose tags intersect (logical OR). New wire fields (`signal.Message.tags`, `signal.SubscribeMessagesRequest`, `messenger.Message.tags`, `SwarmRequest.SUBSCRIBE`/`subscribe_tags`) and a dedicated `onBroadcast` channel keep broadcasts off the point-to-point path.

  On top of that (spec 2), remote runtimes broadcast their ephemeral trace messages so clients can watch live progress: `Trace.messageToTags`/`Filter`/`matchesFilter`/`encodeTraceMessage`, a `SwarmTraceSink` producer, `Process.Monitor.subscribeToTraceMessages(filter)`, a `RemoteTraceMonitor` swarm source merged into the aggregate monitor, and a plugin-client consumer that projects remote `status.update` events into the progress registry.

### Patch Changes

- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [9da013f]
- Updated dependencies [46ec569]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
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
- Updated dependencies [6d2afe0]
- Updated dependencies [f6a01e3]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [c727a43]
- Updated dependencies [12fd785]
- Updated dependencies [5f08a6a]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [3761762]
- Updated dependencies [bdf9f68]
- Updated dependencies [c727a43]
- Updated dependencies [4bb7e3b]
- Updated dependencies [686fac1]
- Updated dependencies [96109be]
- Updated dependencies [37c17cc]
- Updated dependencies [f0ec728]
- Updated dependencies [08a3eea]
- Updated dependencies [a49131a]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/schema@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/types@0.11.0
  - @dxos/log@0.11.0
  - @dxos/ai@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/vendor-kbn-handlebars@0.11.0
