# @dxos/agent-code-mode

## 0.18.0

### Minor Changes

- 1f59605: Code mode now defaults to the Effect dialect, whose much smaller prompt has the model look up operations, types and skill instructions on demand, and a program can call the operations of a skill it enabled in the same `eval`, on EDGE too; pass `dialect: PlainDialect` to keep the plain dialect. On EDGE, operations invoked for a conversation (such as enabling a skill) work again, and the sheet skill is exported as `@dxos/plugin-sheet/SheetSkill`.
- f3b7b73: Code mode runs the Effect dialect, with its real ECHO bindings, in a Cloudflare Worker Loader isolate, and MCP's `runScript` runs that dialect too.
  
  - `WorkerSandboxWorkerd` is a `WorkerSandbox` spawner for a Worker Loader isolate, as `WorkerSandboxBrowser` is for a Web Worker: a deployment bundles `@dxos/agent-code-mode/workerd-worker-entry` and hands it to `WorkerSandboxWorkerd.spawn`. The isolate's ECHO services are limited to its own space (`WorkerHandle.limit`). `WorkerSandbox.Options` gains `refresh` and `workingSet` for services that, like EDGE's, can neither report nor wait for heads, and its `echo` is passed the space it serves.
  - `Operation.hiddenInCodeMode` (`HiddenInCodeModeAnnotation`, read with `isHiddenInCodeMode`) hides an operation from the dialects that hold the database (`Dialect.database`: the Effect dialect, and MCP scripts) while the plain dialect and tool callers still see it; plugin-space and plugin-markdown hide the operations the database API does entirely. `EFFECT_API` exports the Effect dialect's API reference.
  - MCP `runScript` scripts are written against the DXOS API (`Database.query(Filter.type(...)).run`, `Obj.update`, `Database.add`, `print`, `DOCS`) on the space `spaceId` names. `yield* Operation.invoke(yield* Database.resolve(key), input)` runs an operation as `invokeOperation` does, through the skill gate with the script's `skillTokens`.
  
  Breaking for `@dxos/mcp-server`: `invoke(key, input?, { spaceId }?)` and runScript's other verbs are gone; an operation's failure fails the program rather than being a `ToolFailure`; `spaceId` is required. `ScriptOptions` takes a code mode `Sandbox` or a `runner` (`Operation.ScriptRunner`) that the request is handed to. `inProcessScriptSandbox`, `isolateScriptSandbox`, `scriptIsolateModule`, `SCRIPT_EFFECT_MODULE`, `scriptRunner`, `scriptDispatch`, `scriptCallOutcome`, `ScriptCall` and `ScriptOutcome` are removed.
- b3a4549: `dx eval` and the MCP server's `runScript` now run a program the way a Composer agent's `eval` call runs: as a script process spawned through the host's process manager, and in the CLI on a worker thread with its own ECHO client, so a program that outruns its timeout is stopped. `dx eval` also reaches the operations and skills of the plugins enabled in the profile, not only the CLI's built-in set, and binds the service broker to the space it opens, so a program reaches space-scoped services that read the space's credentials. Breaking: `evaluate` needs `Process.ManagerService` in its `runtime`, and `McpServer`'s `script: { sandbox }` option also takes `processes`. `WorkerSandbox.echoServices` builds the worker's services from a client's rpc surface. A script that ran and failed is logged at info level instead of error, since the failure is the program's answer.
  
  Services can now be discovered through the `ServiceBroker`. A contract may declare `metadata`, a record of schemas like its methods and properties, and several providers can then serve it at once, each declared with `Service.provide(contract, { id, metadata, … })`. `ServiceBroker.query(contract, filter?)` returns every provider the broker reaches, in its own host and over rpc, as a list of `Service.Instance`: each carries the provider's typed metadata and, yielded, gives its client. The filter is an ECHO `Filter` over the metadata, so it is data a broker can forward. `ServiceBroker.get(contract)` picks the first provider when there are several. Code that holds no contract uses `ServiceBroker.list`, and `ServiceBroker.query(key, filter?)`, whose instances call each method by name with plain JSON. `ServiceInfo` gains `contract` and `metadata`. plugin-finance uses it: `GetPriceHistory` now asks the `PriceSource` services whose metadata names the instrument's asset class, and plugin-yahoo provides one instead of handling the operation.
  
  Catalogs too large to list are `ServiceRegistry`s, which plugins contribute through `Capabilities.ServiceRegistry` (`AppCapability.serviceRegistry`). Every broker now has `search({ text, key, filter, limit })`, answering `{ services, errors }`: the app's broker asks its own services and every contributed registry in parallel, reports a registry that fails instead of failing the search, and resolves a registry's listing under the caller's space, so `ServiceBroker.query(key)` finds and calls a listing a search returned. `ServiceBroker.fromRegistries` builds such a broker. The new plugin-apis-guru, plugin-modelcontextprotocol and plugin-apify cover the APIs.guru directory, the official MCP registry and the Apify Store, which bills runs to the Apify token stored in the space. Code mode's worker sandbox reaches `list`, `search`, `query` and the found services through the process's broker.
  
  plugin-studio adds a second discoverable contract, `VideoGenerator`, whose metadata states a price per second, and two operations on it: `listVideoGenerators` lists the generators the broker reaches, cheapest first, and `generateClip` makes one clip with a generator whose listed price fits a budget, reporting what is left. The new plugin-cloudflare-ai provides the contract once per text-to-video model in Cloudflare's AI catalog, billed to the account connected through plugin-cloudflare.
  
  Spend on services is recorded and capped as an aspect, without changing any type. Every call a process makes through its broker to a priced service writes a `Trace.ServiceCall` to the space's trace, billed to the tool call that made it and to the operations that call started; a provider can state what a call cost with `Budget.reportCost`, as plugin-apify does from the run's usage. `Budget` reads spend from those records and a cap from the `org.dxos.annotation.budget` annotation on any object, such as a chat or a task. The new plugin-budget shows both through three new surface roles that hosts render where they have room: `AppSurface.PromptAspect` (a budget strip by the prompt), `AppSurface.ItemAspect` (spend on a task row) and `AppSurface.ToolCallAspect` (the cost of a tool row, and the total in a run's header). plugin-registry adds a Services page to space settings that shows the space's registries and searches them.
- c9e6cdc: Skills gain `resources`, named documents read on demand. Code mode's reference docs are now the resources of a Code mode skill that every Effect-dialect turn states; there, a program finds documentation with `yield* search(words)`, a full-text query over skills, their resources, operations and types that ranks what the query names first, and reads it with `yield* read(skill, resource?)`. `EFFECT_API` is replaced by `CodeModeSkill.API`. Ref traversal follows a map of refs, and a plugin's bundled spec is linked as the `spec` resource of its skills. Code mode has `Feed` in scope, and its docs cover feeds and foreign keys. An operation whose fields are all optional is handed `{}` when invoked with no input, and a routine whose runnable is a Script runs from "Run now".

### Patch Changes

- b1e0afd: Code mode shows `console.log`, `info`, `warn`, `error`, `debug` and `dir` output to the model, in the same output as `print`, in every sandbox, and an `eval` that printed and returned nothing now says it ran instead of returning `null` or an empty result. The plain dialect's `describe()` also takes an object's id or an operation's output, such as `{ object }`, and describes the stored object it names.
- 1ae3f18: Past `maxTurns` (still unset by default), code mode gives the model calls without tools to write its answer, instead of ending the request on a fixed notice. The Skill Manager's `queryTypes` lists the skills that manage a type (`skills`), and the projects skill tells the model to use it, so a model creates a project with `projects-create` instead of building it by hand. A hook can now run on `failed-request`, when a turn fails with an error; plugin-agent uses it to tell a channel conversation that its request failed before it replied, instead of leaving it silent.
- 79f5961: On EDGE, `search` now sees which skills the conversation has enabled: it declares `Agent.Service` and `Process.ManagerService`, which a host gives an operation only when it declares them. A Discord channel's chat, which binds the Discord skill, therefore finds `discord.sendDirectMessage` as enabled. A search hit for an operation hidden in code mode (`Operation.hiddenInCodeMode`, such as `space.updateObject`) is marked, and the Effect dialect's `search` leaves it out, since `Database.resolve` cannot find it there. The Discord skill's description says to link an object by `space.getObjectLink`'s Composer URL, since an `echo://` reference does not open in Discord.
- 0748726: A portfolio summary lists the positions of every account, with stored lots or not, and states `invested`, `cash` and each holding's value in base currency; `MergePortfolio` and `MergeInstruments` fold a portfolio or a duplicate instrument into another, and an instrument is found by symbol when no key matches. The portfolio chart no longer dips when only the sending broker recorded an in-kind transfer. `file.read` takes `offset` and `length` and reports the range served and the total. `convertToPipeline` turns a routine that runs a script into a pipeline, the Pipeline skill carries the script format, and a pipeline test returns its stage counts. A Bitcoin account can hold an extended public key (xpub, ypub, zpub), whose used addresses the sync derives, and adding an existing Bitcoin or Ethereum account schedules its daily sync. `removeObjects` reports the children removed with a parent, and code mode can read an object an operation has just removed.
- Updated dependencies [7f6439e]
- Updated dependencies [0bb1251]
- Updated dependencies [dc29bd4]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [bc5e2ab]
- Updated dependencies [c6f2ccb]
- Updated dependencies [70fd4dc]
- Updated dependencies [38ced3f]
- Updated dependencies [ac5df84]
- Updated dependencies [4a8493f]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [ab30077]
- Updated dependencies [56b78ea]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [0849479]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [97e4a7d]
- Updated dependencies [79f5961]
- Updated dependencies [1f7cddc]
- Updated dependencies [6f5a3c5]
- Updated dependencies [be7d2db]
- Updated dependencies [6fe828e]
- Updated dependencies [2464771]
- Updated dependencies [664db09]
- Updated dependencies [06e681f]
- Updated dependencies [98f93bc]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
- Updated dependencies [5780381]
- Updated dependencies [6dc833e]
- Updated dependencies [52a4d2f]
- Updated dependencies [2718cd4]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [794c28c]
- Updated dependencies [41b45cf]
- Updated dependencies [c9e6cdc]
- Updated dependencies [cbb3406]
- Updated dependencies [2a3c74c]
- Updated dependencies [1b4efd0]
  - @dxos/compute@0.18.0
  - @dxos/assistant@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/compute-runtime@0.18.0
  - @dxos/agent-runtime@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/assistant-toolkit@0.18.0
  - @dxos/types@0.18.0
  - @dxos/client-protocol@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- 2ffc301: Leaner agent turn prompts. A turn keeps the system prompt it started with: a skill, operation or object bound or unbound mid-turn is announced in a notice instead, in `AiSession` and in code mode, so the prompt cache holds across the turn. Skill definitions are named (`<skill name="…">`). Turns before the last five are compacted: their tool results, reasoning and stats are dropped, and each tool call is kept as a note of its input. The stats block records prompt-cache reads and writes (`cacheReadTokens`, `cacheWriteTokens`). `Dialect` gains `operations`. `queryObjects` names every result by `dxn`, `typename` and `label`, and `includeContent` adds the object's fields beside them.
- da83bee: Code mode's prompt now states one skill, the Skill Manager, in place of the conversation's skills, operations and types, and the model finds them from code through its operations. The Skill Manager gains `queryOperations` (searches the operations of the skills an agent can use, and gives one's input on lookup) and `queryTypes` (searches the registered types, and gives their fields), and `querySkills` now returns light rows saying whether each skill is enabled here and whether an agent may enable it, with a skill's instructions and operations on lookup by key. Tool calling still lists every skill, its operations as tools and the types. Type and input descriptions move to `@dxos/assistant/Describe` so both share them.
- 665d1af: Code mode states the skills enabled in the conversation, with their instructions and their operations' inputs, beside the Skill Manager's lookups; other skills, operations and types are still looked up from code. An enabled skill's rules apply to every request it touches, and a channel agent that had to look up how to reply did not. `SkillManagerSkill.makeForCodeMode()` now carries only the lookups (`querySkills`, `queryOperations`, `queryTypes`, `enableSkills`): its MCP connection operations reach a conversation only through a bound Skill Manager, as under tool calling.
- 64c7c6a: `WorkerdSandbox` calls its host over Workers RPC instead of `fetch`: the isolate has no network, and its calls come back into the invocation that started it, so it runs inside a Durable Object. The `outbound` and `register` options and `registerHost` are gone; `make` takes only the `loader`. The isolate now has the whole plain dialect: `describe`, `relations`, `children` and `referrers` run on the host, a printed object prints as the live object, and `ref(obj)` crosses as a marker the host turns into a reference in `make`, `update` and operation inputs. An evaluation's host closes when it ends, so an abandoned isolate cannot write; an `update` the code does not await is applied before the evaluation returns; and an object an operation returns can be passed back like a query's. The package is now public, so EDGE can install it.

### Patch Changes

- c9a38c1: Code mode records which operations each `eval` ran on its result (`ToolResult.invocations`: their keys, not their outputs), and `ensureReplySent` counts a channel send among them as the reply, so a reply sent from code is no longer followed by a reminder. Code mode's types section names a tagged union of more than four variants by its tags, and says to print an existing value to see a variant's fields.
- Updated dependencies [5d280a1]
- Updated dependencies [3f250b7]
- Updated dependencies [fc5e071]
- Updated dependencies [c9a38c1]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [cb058b9]
- Updated dependencies [f142d06]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [d105c19]
- Updated dependencies [665d1af]
- Updated dependencies [7a8b279]
- Updated dependencies [498840b]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [7f9b8bc]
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
- Updated dependencies [66304b6]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [1054c31]
- Updated dependencies [3aef671]
- Updated dependencies [f10c1dc]
- Updated dependencies [59b9d5a]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [853af68]
- Updated dependencies [2bba392]
- Updated dependencies [592fdad]
- Updated dependencies [a18cb35]
- Updated dependencies [6ba7a88]
- Updated dependencies [074e3e6]
- Updated dependencies [3eefd80]
- Updated dependencies [0d3e4cf]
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
- Updated dependencies [de25be8]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [8d7d5e1]
- Updated dependencies [d159a7d]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [3d06043]
- Updated dependencies [b159f41]
- Updated dependencies [101f620]
- Updated dependencies [8a66e4e]
- Updated dependencies [8e2f718]
- Updated dependencies [768db81]
- Updated dependencies [841c4f7]
- Updated dependencies [901c1e4]
- Updated dependencies [df65316]
  - @dxos/assistant@0.17.0
  - @dxos/types@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/ai@0.17.0
  - @dxos/agent-runtime@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/assistant-toolkit@0.17.0
  - @dxos/echo-client@0.17.0
  - @dxos/compute-runtime@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/client-protocol@0.17.0
  - @dxos/util@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/log@0.17.0

## 0.16.0

### Patch Changes

- @dxos/echo-client@0.16.0
  - @dxos/assistant@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/agent-runtime@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/client-protocol@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ai@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [b7504c9]
- Updated dependencies [6488905]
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
- Updated dependencies [cd70a43]
- Updated dependencies [16bde33]
- Updated dependencies [37edd53]
- Updated dependencies [7b47951]
- Updated dependencies [2b6a93a]
  - @dxos/agent-runtime@0.15.0
  - @dxos/assistant@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/echo-client@0.15.0
  - @dxos/ai@0.15.0
  - @dxos/client-protocol@0.15.0
  - @dxos/types@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/util@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [f0fc12a]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [ed52cb7]
- Updated dependencies [6847fe2]
- Updated dependencies [3e98467]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [5324de6]
  - @dxos/assistant@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/echo-client@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/agent-runtime@0.14.0
  - @dxos/ai@0.14.0
  - @dxos/client-protocol@0.14.0
  - @dxos/types@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [bbe9f18]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [c6922ce]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [94b63cd]
- Updated dependencies [1b2e9f3]
- Updated dependencies [5a27d5c]
- Updated dependencies [32f32a0]
- Updated dependencies [dc16fdd]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [68dc875]
- Updated dependencies [2e96a73]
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
- Updated dependencies [fcbb5c4]
- Updated dependencies [a449958]
  - @dxos/compute@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/ai@0.13.0
  - @dxos/util@0.13.0
  - @dxos/agent-runtime@0.13.0
  - @dxos/types@0.13.0
  - @dxos/assistant@0.13.0
  - @dxos/echo-client@0.13.0
  - @dxos/client-protocol@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/keys@0.13.0

## 0.12.0

### Minor Changes

- 2e4b170: New package `@dxos/agent-code-mode`: a `TurnProducer` that runs an agent's turns in "code mode". The model carries exactly one tool, `eval`, and reaches the workspace by writing code rather than by calling a tool per action. Operations bound by the conversation's skills are not projected as tools at all — each is a function the code calls — so a task spanning several of them costs one turn instead of one turn each. Only what the code prints goes back into the model's context, as plain text — or, when a program prints nothing at all, the value it produced. A program that throws fails the tool call with everything it printed followed by the error, which reaches the model as a failed tool result rather than a failed turn, so it can correct its own code.

  Two pieces are injected. `Sandbox` decides where the code runs: `Sandbox.inProcess` evaluates via `new AsyncFunction` here and now, which is NOT a security boundary — the code is compiled in the host realm and can reach host globals, and the timeout abandons a running evaluation rather than stopping it. `WorkerSandbox` runs the same code on a worker thread instead, which is what makes a timeout enforceable: the host TERMINATES the thread, so an evaluation that outran its budget stops — including a synchronous loop, which no in-process timeout can interrupt at all. The worker reaches the workspace over the boundary the client already speaks rather than a private protocol of its own: the host serves `ClientServices` on the worker's port, and the worker is an ordinary `EchoClient` connected to it, so the dialect's bindings are built THERE and the model's code sees live objects, real queries and the ordinary `Obj.update`. Added alongside those services, because that boundary has no service for them, are the turn's output, invoking a skill's operation (whose handler stays on the host with the conversation) and reporting the result. The one thing that cannot cross is the type registry — a registered type is a runtime class — so the worker rebuilds each one from its JSON schema, the way this codebase already ships schemas to a remote runtime. A worker bounds time and isolates crashes; it is still not a security boundary, since it shares the host's permissions. Install it with `WorkerSandbox.layer({ echo })` or `CodeModeOptions.sandbox`, passing the host services and the space to open, plus `spawn` for a runtime whose worker is not `node:worker_threads`. `Dialect` decides what the model writes: `PlainDialect` is a small async facade (`await query(...)`, `update(obj, mutator)`, `await ops['dxn:…'](input)`); `EffectDialect` is the repo's own ECHO API as an `Effect.gen` body (`yield* Database.query(Filter.type(types['...'])).run`), which reads like committed code but pins the sandbox to this process.

  Opt in with `makeCodeModeTurnProducer({ dialect })` as `AgentProcessOptions.makeTurnProducer` (or `AgentService.Options.makeTurnProducer`); `@dxos/agent-runtime` itself is unchanged — its queue, alarms, redelivery, delegation and hydration are untouched, and the default `AiSession` producer still applies when no producer is set.

### Patch Changes

- Updated dependencies [a92ea18]
- Updated dependencies [375de88]
- Updated dependencies [9477170]
- Updated dependencies [0c6c186]
- Updated dependencies [4025ffe]
- Updated dependencies [2cad6c0]
- Updated dependencies [af1c007]
- Updated dependencies [12461e1]
- Updated dependencies [cd205fb]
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
- Updated dependencies [d2be597]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [c95def4]
- Updated dependencies [b83d607]
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [ab734ba]
- Updated dependencies [f48689d]
- Updated dependencies [f82c78f]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [5df602e]
- Updated dependencies [63fc847]
- Updated dependencies [212361b]
- Updated dependencies [0fe00c5]
- Updated dependencies [7560ca7]
- Updated dependencies [b8762ef]
- Updated dependencies [f3f55a8]
- Updated dependencies [b2d5bb2]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [577b434]
- Updated dependencies [7d04444]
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
- Updated dependencies [915db6a]
- Updated dependencies [3e02201]
- Updated dependencies [6c25ed3]
- Updated dependencies [2e4c299]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [b02fe16]
- Updated dependencies [7b49616]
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
- Updated dependencies [8ca2ac7]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [608a172]
- Updated dependencies [5180720]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [9477170]
- Updated dependencies [bcfe4c5]
- Updated dependencies [12b6618]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [9d2466a]
- Updated dependencies [ca34a80]
- Updated dependencies [9f2557b]
- Updated dependencies [47d48cd]
- Updated dependencies [a283607]
- Updated dependencies [40ecd44]
- Updated dependencies [24fcadc]
- Updated dependencies [1160094]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [2bb84d8]
- Updated dependencies [63e500b]
- Updated dependencies [7c426d4]
- Updated dependencies [cd4da46]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [2a41efd]
- Updated dependencies [142ba02]
- Updated dependencies [e1ee9dd]
- Updated dependencies [f3c02b3]
- Updated dependencies [256f286]
- Updated dependencies [61becad]
- Updated dependencies [ddc01c6]
- Updated dependencies [690dcaa]
- Updated dependencies [092f3be]
- Updated dependencies [74f9b30]
- Updated dependencies [5b504b4]
- Updated dependencies [a53cabb]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [2513a52]
- Updated dependencies [5a00dcb]
- Updated dependencies [17ed864]
- Updated dependencies [f81a4f0]
- Updated dependencies [6668dba]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [4f55909]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9ffccd5]
- Updated dependencies [9a3f01e]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [bda45ac]
- Updated dependencies [63629c5]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [6a1ec57]
- Updated dependencies [a357f0c]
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
- Updated dependencies [e8088ea]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [578b543]
- Updated dependencies [78523d2]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [85bdad2]
- Updated dependencies [e426625]
- Updated dependencies [3d23fd7]
- Updated dependencies [077cd58]
- Updated dependencies [4a10672]
- Updated dependencies [ee180f6]
- Updated dependencies [c209b42]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/assistant@0.12.0
  - @dxos/agent-runtime@0.12.0
  - @dxos/ai@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/client-protocol@0.12.0
  - @dxos/echo-client@0.12.0
  - @dxos/types@0.12.0
  - @dxos/util@0.12.0
  - @dxos/log@0.12.0
  - @dxos/keys@0.12.0
