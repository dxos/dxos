# @dxos/agent-runtime

## 0.18.0

### Minor Changes

- c6f2ccb: The agent loop is now `Harness` in `@dxos/assistant`: the queue, turns, tool calls, request hooks, delegation and
  wakes of one conversation, stepped by its host through `submit`, `run`, `childExited`, `stop` and `close`.
  `SessionProcess` binds it to the process API, and a session's turns come from a `TurnProducer`.
  
  Two opt-in extensions build on it: steps the agent keeps for a conversation, and a supervisor turn that plans each
  prompt into steps and hands over with `start_work`, so the same turn then does them. Experimental assistant settings turn them on, and a chat lists its steps
  above the prompt.
  
  Breaking: `Delegation`, `DelegationStrategy`, `TurnProducer`, `TurnRequest`, `MakeTurnProducer`,
  `MakeTurnProducerOptions`, `makeAiSessionTurnProducer`, `ThreadingOptions`, `Tenant`, `tenantOf`, `LaneRunner`,
  `runLanes` and `DEFAULT_THREAD_LIMIT` moved from `@dxos/agent-runtime` to `@dxos/assistant`. Import them from
  `@dxos/assistant`.
- ac5df84: An operation that runs in a plugin bundle on EDGE gets the full `Agent.Service` from the EDGE process that hosts its session (`PluginProtocol.InvocationScope.agent`), and the bundle runs no process of its own. There, `Agent.running` answers an atom fixed at the time of the call rather than a live one, since a live atom would hold an RPC open past the invocation. `Agent.open` there takes no `provider`, `systemPrompt` or `location` and dies if given them, since EDGE opens a session's process as the session was created. `Agent.conversationService` is removed. The `ProcessProtocol` decoders are now `ProcessProtocolCodec` in `@dxos/compute-runtime/remote-process`, and `@dxos/agent-runtime` exports `prepareSessionDelegation` and `prepareAgentDelegation`.
  
  `Database.absorbWorkingSet` now waits until the documents a refresh delivered are integrated (`RepoProxy.integrated`), so a caller resolves the objects a nested call created instead of falling back to a lagging index.
- 1aaee09: Channels and thread chats support replies, editing and deleting your own messages, emoji reactions to other people's, `@` mentions that alert people through their inbox, `+` object links, `/` commands, shortcodes for every emoji and starting a call, and a meeting can be created without a calendar event. Mentioning `@Kai` in a channel or thread chat gets a reply from the assistant, which works in a sub-thread of the chat's feed (`AppCapabilities.ChatAgentRunner`), shows the step it is at and can be stopped from the message's toolbar, as it now also does in comment threads (`PendingReply` in `@dxos/app-toolkit`). Its replies link the objects it created, and comments draw such links as chips. A new comment's input takes focus also when another companion tab was showing. It can create and edit objects from there but not delete them: `Process.Authority.withhold` refuses a process, and whatever it spawns, the operations of a mutation class. A chat's messages fade out under its top edge (`MessageList.Fade`; `ScrollContainer.Fade` takes `visible` from a host that scrolls its own viewport), and an SVG drawing spans its whole card. A call that cannot be joined now shows why, and the call button is disabled for an identity with no DXOS account. The assistant, chats and comments share one input (`ChatComposer` in `@dxos/react-ui-chat`) and one message list, and the assistant links objects with `+` instead of `@`. Breaking: `Message.Textbox`, `Message.Group` and the `editable` and `currentId` props are removed from `@dxos/react-ui-thread`; pass `onMessageUpdate`, `onMessageDelete` and `onMessageReply` to `Thread.Root` to offer editing, deleting and replying.
- b382ee0: Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
  
  A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, runs any other plugin's through `COMPUTE`, and reaches the services only EDGE holds through `SERVICE_BROKER`, bound to its space; both are bindings in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.
  
  A plugin host now routes every call through its env bindings: other plugins' operations through `COMPUTE`, host services and other plugins' contracts through `SERVICE_BROKER`, and credentials through `CREDENTIALS_SERVICE`, whose request names its space. A nested call carries the caller's `InvocationContext` (`PluginProtocol.InvocationContext`); the access token service, working set and agent pass only to a call in the same space.
  
  `PluginProtocol.AgentService` replaces the flattened `AgentSession`: one method per verb. A plugin drives processes, including `spawn`, `enqueueMessage` and `setAlarm` on the session, through ProcessManager, whose targets are `{ spaceId, pid }`. `SessionControlRpcs` moves from `@dxos/agent-runtime` to `Agent` in `@dxos/compute`. `DiscordSource.DiscordHttp` is gone: a host serves Discord HTTP through `DiscordService.fetch`.
  
  Env bindings are renamed: `FUNCTIONS_AI_SERVICE` is `AI_SERVICE` for bundles and functions, a function's `ACCESS_TOKEN_SERVICE` is `CREDENTIALS_SERVICE`, and a bundle reads `REGISTRY` only, no longer `TYPE_REGISTRY`. EDGE still binds the old names for bundles built before this release, but a bundle built from this release needs an EDGE that serves the new ones, so deploy EDGE first.
  
  `Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.
- 794c28c: `Agent.delegate` hands work to another session: a new one that starts on the caller's model, skills and context (or a named existing one), with the delegated task on its checklist and the session as the task's delegate; the delegation skill exposes it as the `delegateToSession` tool. In the chat, main now reads as one thread with no gutter, a thread working out of view is a single row pinned after the transcript instead of a card, and a subagent's waiting task and a tool run's stats no longer add rows or space to the main thread. `ChatModel` is now an interface implemented by `LiveChatModel` (formerly the `ChatModel` class) and `ReplayChatModel`, which renders a fixed list of trajectory events. The task-set section takes `filter` and `editor` options to hide its toolbar and its add-task editor, and `ScriptedScene.withoutDelays` plays a scripted scene with every delay removed.

### Patch Changes

- 1ae3f18: Past `maxTurns` (still unset by default), code mode gives the model calls without tools to write its answer, instead of ending the request on a fixed notice. The Skill Manager's `queryTypes` lists the skills that manage a type (`skills`), and the projects skill tells the model to use it, so a model creates a project with `projects-create` instead of building it by hand. A hook can now run on `failed-request`, when a turn fails with an error; plugin-agent uses it to tell a channel conversation that its request failed before it replied, instead of leaving it silent.
- 0849479: plugin-discord's `sendMessage`, `sendDirectMessage` and `addReaction` operations take `agent` as optional: left out, they act as the agent that is running, read from `Agent.Service`, and fail asking for `agent` when no agent is running. They now declare `Agent.Service`, so EDGE runs them in the caller's conversation.
  
  `Agent.currentAgent` from agent-runtime's `AgentService` falls back to the agent the current session runs as when the process carries no `AgentAnnotation`, as EDGE's bundle host already answers. EDGE's operation-service stamps a conversation's process with its session alone, so before this the running agent read as none there.
  
  Breaking: a host that resolves declared services before the handler runs (the app's `OperationInvoker`, the process manager) now refuses these operations when it has no `Agent.Service`, even when the call names `agent`. Such a host must provide `Agent.Service`, for example by loading plugin-assistant; plugin-discord does not depend on it, so Composer with the Assistant plugin turned off cannot run these operations.
- Updated dependencies [7f6439e]
- Updated dependencies [0bb1251]
- Updated dependencies [ac46f00]
- Updated dependencies [e5add47]
- Updated dependencies [dc29bd4]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [bc5e2ab]
- Updated dependencies [c6f2ccb]
- Updated dependencies [70fd4dc]
- Updated dependencies [38ced3f]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [4a8493f]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [ab30077]
- Updated dependencies [56b78ea]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [815ea48]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [97e4a7d]
- Updated dependencies [1f7cddc]
- Updated dependencies [6f5a3c5]
- Updated dependencies [be7d2db]
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [c0626bd]
- Updated dependencies [2464771]
- Updated dependencies [664db09]
- Updated dependencies [06e681f]
- Updated dependencies [98f93bc]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [52152cd]
- Updated dependencies [37c0c6c]
- Updated dependencies [cc0397f]
- Updated dependencies [b382ee0]
- Updated dependencies [5780381]
- Updated dependencies [7690d3c]
- Updated dependencies [2d3ebe9]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [5080a7d]
- Updated dependencies [6dc833e]
- Updated dependencies [807392a]
- Updated dependencies [52a4d2f]
- Updated dependencies [2718cd4]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [30c7296]
- Updated dependencies [41b45cf]
- Updated dependencies [c9e6cdc]
- Updated dependencies [b04e6e8]
- Updated dependencies [2a3c74c]
- Updated dependencies [28259c8]
- Updated dependencies [545ec28]
- Updated dependencies [acb123f]
- Updated dependencies [2752812]
- Updated dependencies [65b8f0d]
- Updated dependencies [1b4efd0]
  - @dxos/compute@0.18.0
  - @dxos/assistant@0.18.0
  - @dxos/compute-runtime@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/types@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/link@0.18.0
  - @dxos/mcp-client@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- cb058b9: `AttentionGlyph` draws activity in four slots (fill, mark, edge, corner) from a `treatments` prop; each treatment names its slot, hue, mark, priority and whether it animates, and at most one slot animates. The navtree glyph shows the progress monitors keyed `<uri>#<suffix>` to an object (new `useObjectProgressMonitors` hook): a pulsing star while one runs, a red edge when one fails. Agent turns report themselves as trace status updates (`withTurnStatus` in `@dxos/agent-runtime`), on the chat and on a companion chat's subject (`Chat.getCompanionSubject`), so a turn shows wherever it runs; `@dxos/compute` exports the terminal status messages (`Trace.StatusComplete`, `StatusFailed`, `StatusError`, `StatusCancelled`), and `StatusError` (`Failed`) ends a run that is not a sync without calling it one. Breaking: the glyph's `presence` and `syncing` props are removed; pass `treatments`. `@dxos/ui-types` exports `Hue`, which `IconHue` aliases; `Icon` accepts the `primary` hue.

### Patch Changes

- Updated dependencies [5d280a1]
- Updated dependencies [3f250b7]
- Updated dependencies [fc5e071]
- Updated dependencies [c9a38c1]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [cb058b9]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [d105c19]
- Updated dependencies [7a8b279]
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
- Updated dependencies [f175a2d]
- Updated dependencies [de25be8]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [8d7d5e1]
- Updated dependencies [d159a7d]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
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
  - @dxos/compute@0.17.0
  - @dxos/echo-client@0.17.0
  - @dxos/compute-runtime@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/link@0.17.0
  - @dxos/util@0.17.0
  - @dxos/schema@0.17.0
  - @dxos/mcp-client@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/log@0.17.0

## 0.16.0

### Patch Changes

- @dxos/echo-client@0.16.0
  - @dxos/assistant@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/compute-runtime@0.16.0
  - @dxos/link@0.16.0
  - @dxos/schema@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ai@0.16.0
  - @dxos/mcp-client@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0

## 0.15.0

### Patch Changes

- b7504c9: A chat switched to another agent before its first message now runs that message on the chosen agent; previously the agent process started when the chat opened kept answering on the default assistant until a later turn.
- Updated dependencies [5490cbc]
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
- Updated dependencies [b82150a]
- Updated dependencies [cd70a43]
- Updated dependencies [45ab961]
- Updated dependencies [16bde33]
- Updated dependencies [5e3e00c]
- Updated dependencies [37edd53]
- Updated dependencies [7b47951]
- Updated dependencies [e398906]
- Updated dependencies [2b6a93a]
  - @dxos/compute-runtime@0.15.0
  - @dxos/assistant@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/echo-client@0.15.0
  - @dxos/ai@0.15.0
  - @dxos/link@0.15.0
  - @dxos/schema@0.15.0
  - @dxos/types@0.15.0
  - @dxos/mcp-client@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/util@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [f0fc12a]
- Updated dependencies [0715304]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [ed52cb7]
- Updated dependencies [6847fe2]
- Updated dependencies [35217f4]
- Updated dependencies [3e98467]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [5324de6]
  - @dxos/assistant@0.14.0
  - @dxos/compute-runtime@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/echo-client@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/ai@0.14.0
  - @dxos/link@0.14.0
  - @dxos/schema@0.14.0
  - @dxos/types@0.14.0
  - @dxos/mcp-client@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Minor Changes

- 3e73e53: Chats can run on a coding agent other than Composer's own. `SessionConfig` gains `harness` (which agent runs the chat) and `host` (the device that runs it). Plugins register agents through `AssistantCapabilities.Agent`, and the agent service picks the turn engine per chat from it. `MakeTurnProducerOptions` now includes the `chat`.

  `plugin-code` adds the desktop app's agent helper and an ACP turn engine. It streams the agent's transcript into the chat, keeps the agent's session warm between turns and resumes it after a restart. `plugin-claude` uses it to offer Claude Code on the user's machine.

  An agent's permission requests arrive as a `request` content block (`ContentBlock.Request`). The chat renders it as a card, and the answer goes back through `AssistantOperation.RespondToRequest`.

  `ProjectOperation.DelegateTaskToChat` takes an optional `harness`. Without one, it uses the new `defaultAgent` assistant setting while that agent is available, and Composer otherwise. A task's menu lists an "Assign to" entry per registered agent and disables those that cannot run on this device. To support this, `ObjectAction` gains `group` and `unavailable`.

  A project overview has a settings slot, `ProjectView.Settings`, where other plugins add settings. `plugin-code` uses it for the project's repository folder on this device, and a delegated chat works in its own git worktree of that folder.

  A coding agent gets Composer's operations as the `composer` MCP server, scoped to its chat's space. The page serves the same surface as `dx mcp serve`, and the agent helper relays the agent's requests to it.

  `CodeAgent.make` takes `sessionMeta`, agent-specific ACP session options built from the Composer tools on offer. Claude Code uses it to call Composer's read-only tools without asking each time. The Claude plugin now depends on the Code plugin, which runs the agent helper.

- 246ee3c: Add `@dxos/plugin-agent`, an agent that talks to people through any channel, remembers them as ECHO objects, reads every conversation turn into facts, relays messages, and keeps one-time and ongoing ("keep me posted") watches whose updates it writes from the conversation's context. Every subpath of the package is a namespace: `AgentState` and `AgentKnowledge` (each with a `Root` container), one per skill (`ConversationSkill`, `GoalsSkill`, `InterviewSkill`, `ModesSkill`, `NoteTakerSkill`, `RelaySkill`), and one per type and operation set.

  `@dxos/plugin-thread` channel backends can now open direct conversations (`openDirect`), post into threads (`threads.send`), run a connection (`connection.start`/`stop`/`status`), and return a send receipt. New operations `sendToChannel`, `openDirect`, `connectChannel`, `disconnectChannel` and `getChannelStatus` dispatch to them, and the handlers are published as the `ThreadOperationHandlerSet` subpath. The Discord and Slack plugins implement these backends.

  An agent prompt can name its sender: `AgentProcess` accepts `{ prompt, sender?, properties? }` as well as a bare prompt (`AgentInput`, `makeInputMessage`), `AgentService.Session.submitPrompt` and the assistant's request and session take a `sender`, and the model sees a named sender as `[From: <name>]`. `useChatProcessor` and `AiChatProcessor` take a `sender`, and `ChatThread` takes a `userHue`.

  `Agent.loadChat` no longer picks a chat bridged from an external conversation as the agent's primary chat, and finds chats with a child-of filter so it also works on EDGE. `Agent.makeInitialized` accepts a skill ref, and `Skill.makeRef` binds a database skill as-is and any other by registry URI.

  The `ProfileOf` relation moves from `@dxos/plugin-crm` to `@dxos/types` with its typename unchanged, so existing profiles still resolve. `EdgeHttpClient.request` makes an authenticated call to any EDGE route. `pipeline-rdf` exports `DEFAULT_MODEL`. `FormInlineAnnotation` now survives the JSON-schema round trip. A plugin that declares two modules with the same id now fails when it is constructed instead of silently dropping one.

### Patch Changes

- 94b63cd: `@dxos/plugin-code/AcpAgent` and `@dxos/plugin-code/ComposerMcp` export the ACP turn engine and Composer's MCP surface, so a host other than the desktop app can run Claude Code with Composer's tools. Operations run under `AssistantTestLayer` can now use `Hypergraph.Service`, as they can in the app.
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
- Updated dependencies [0ee5ecf]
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
  - @dxos/types@0.13.0
  - @dxos/assistant@0.13.0
  - @dxos/compute-runtime@0.13.0
  - @dxos/echo-client@0.13.0
  - @dxos/link@0.13.0
  - @dxos/schema@0.13.0
  - @dxos/mcp-client@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/keys@0.13.0

## 0.12.0

### Minor Changes

- cd205fb: Add a `TurnProducer` seam to the agent process so an alternative engine can produce conversation turns: `AgentServiceOptions.makeTurnProducer` injects the producer (defaulting to the built-in `AiSession`), and the new `AssistantCapabilities.AgentTurnProducer` capability lets a plugin contribute one.
- 6a1ec57: Add `Task.attachments`, files a task owns, with `Task.addAttachment`/`Task.removeAttachment` recording each change in the task's history, and the `tasks.addAttachment`/`tasks.removeAttachment` operations. Where plugin-file is installed, files dropped or pasted onto a task's article are stored and attached, with a placeholder card while each uploads and "Remove attachment" in the card's menu.

  `CardMasonry` (plugin-space) is now exported from `@dxos/plugin-space/components`, and `AppSurface.CardMasonryData` gains `size: 'compact'` (cards at three quarters, so a companion fits two columns), `inline` (in the host's flow rather than its own scroller), `pending` placeholder cards, and `CardMenu`, through which a host adds items to each card's menu. The `cardMasonry` surface now activates when requested on its own. A task's attachments and artifacts render through it.

  Image file cards fill the card; agent assignees use a robot glyph; tags centre their content.

  A task delegated to a chat is marked failed when the chat's model request fails, rather than staying started: `DelegationStrategy` gains an optional `onTurnFailed` hook, called when a turn fails (not when it is interrupted), and the supervisor fails the tasks the conversation holds, recording the error in the task's history. Delegating to a chat now names the chat as the assignee's `subject`, so the supervisor no longer mistakes the task for an orphaned sub-agent's; an agent standing for a non-session object reads as "Agent" rather than an id.

  A role-gated surface module (`AppCapability.surface` with `roles`) now logs an error when it loads if one of its surfaces binds a role it did not declare — the omission that left the `cardMasonry` surface unrendered wherever it was requested on its own.

### Patch Changes

- 9477170: Fixed "Process not hydrated" when an agent session was resolved from a persisted process that was not live. `AgentService.getSession` rediscovers such a process as a dormant, read-only handle and now adopts the live handle that `Handle.hydrate` returns instead of the dormant view, so the first prompt is delivered rather than dying.

  `ProcessManager`'s dormant handles also support `terminate()` now: discarding a stale process (for example one whose immutable spawn annotations no longer match the request) deletes its record and those of its dormant descendants without booting it first.

- b83d607: Chats that have not picked a model now default to Claude Sonnet 5 instead of the first catalog entry (Opus 5). Space-home starter prompts skip the model until a space has five recent objects, and reuse cached prompts while the set of recent objects is unchanged (up to a week), regenerating at most hourly otherwise.
- ab734ba: A skill authored in a space can now be bound to a chat. Such a skill has no registry key, and the
  context binder dropped every keyless skill on the way in, so the picker's toggle did nothing at all:
  the row never ticked and the conversation never saw the skill.

  Keyless skills are now carried through the binder, and the picker addresses a skill by its object
  rather than re-looking it up by registry key — which is what silently no-oped. A space copy of a
  registry skill also now shadows the registry entry in the picker (it carries the user's edits, the
  same precedence `Skill.resolveAnnotatedSkills` already applies), and toggling it off clears either
  form from the conversation.

  `AgentService.createSession` likewise binds a skill that is already in a database as-is and
  references any other skill by its registry URI, instead of cloning it into the space through the
  deprecated `Skill.upsert` — which threw outright on a space-authored skill and would have
  substituted the pristine registry copy for a fork. Such a URI resolves through the database's own
  registry, so the assistant test layer now seeds a skill there as well as into `Registry.Service`.

- b63506b: `SessionConfig` (`@dxos/ai`) describes how an AI session runs — for now its model. **Breaking:** `Chat.model` (a ref whose URI was the model DXN) is replaced by `Chat.session: SessionConfig`, and `AgentService.Conversation.model` by `Conversation.session`; a model stored on an existing chat is not carried over, so that chat starts on the default once. `Project.session` sets the default for the sessions a project starts: a chat it creates, or one it delegates tasks to, is seeded from it (`Chat.seedSession`), and a model later picked in the chat stays the chat's own.

  `Tree` takes `indentGuides`, a vertical line down each open branch's children under the branch's chevron; a windowed tree draws it as per-row segments. The task list always shows them. **Changed geometry:** every tree indents each level by one block (`TREE_BLOCK`, 1.5rem — the icon plus a compact `IconButton`'s padding), which is also the width of the chevron column and the icon cell, so a child's chevron is centred under its parent's icon (previously an 8px step). A windowed tree now animates disclosure: opened rows fade in, and a close conceals the children before the branch collapses. A branch's count badge centres its number.

  The debug console's `report` command sends the title as the issue body when `--body` is omitted. `SystemIconButton.Clipboard` keeps a visible label through a copy, so a chip naming what it copies no longer changes size. A task's mnemonic chip renders in the monospace face, and a file card fits its image inside the card by default. Registry plugin cards carry a shadow, and the neutral surface (neutral tags, callouts, badges) is lighter in light mode.

- Updated dependencies [a92ea18]
- Updated dependencies [375de88]
- Updated dependencies [9477170]
- Updated dependencies [0c6c186]
- Updated dependencies [4025ffe]
- Updated dependencies [2cad6c0]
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
- Updated dependencies [d2be597]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [c95def4]
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [592b00e]
- Updated dependencies [ab734ba]
- Updated dependencies [f48689d]
- Updated dependencies [f82c78f]
- Updated dependencies [066b35d]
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
- Updated dependencies [7575cb6]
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
- Updated dependencies [261c821]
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
- Updated dependencies [84622b1]
- Updated dependencies [e5c13e4]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [967b130]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [5cf307d]
- Updated dependencies [6139557]
- Updated dependencies [8ca2ac7]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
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
- Updated dependencies [9477170]
- Updated dependencies [bcfe4c5]
- Updated dependencies [6328de3]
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
- Updated dependencies [02fe893]
- Updated dependencies [cd4da46]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [2a41efd]
- Updated dependencies [72b7606]
- Updated dependencies [a09e18e]
- Updated dependencies [142ba02]
- Updated dependencies [e1ee9dd]
- Updated dependencies [8610d9d]
- Updated dependencies [fc8c80c]
- Updated dependencies [f3c02b3]
- Updated dependencies [256f286]
- Updated dependencies [61becad]
- Updated dependencies [ddc01c6]
- Updated dependencies [690dcaa]
- Updated dependencies [14c2fab]
- Updated dependencies [89f2811]
- Updated dependencies [092f3be]
- Updated dependencies [74f9b30]
- Updated dependencies [5b504b4]
- Updated dependencies [eb95cd7]
- Updated dependencies [a53cabb]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [16e0588]
- Updated dependencies [2513a52]
- Updated dependencies [5a00dcb]
- Updated dependencies [17ed864]
- Updated dependencies [f81a4f0]
- Updated dependencies [6668dba]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [4f55909]
- Updated dependencies [f4c2702]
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
- Updated dependencies [e64e2b5]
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
  - @dxos/compute-runtime@0.12.0
  - @dxos/ai@0.12.0
  - @dxos/schema@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/link@0.12.0
  - @dxos/echo-client@0.12.0
  - @dxos/types@0.12.0
  - @dxos/util@0.12.0
  - @dxos/log@0.12.0
  - @dxos/mcp-client@0.12.0
  - @dxos/keys@0.12.0

## 0.11.1

### Patch Changes

- @dxos/ai@0.11.1
- @dxos/compute@0.11.1
- @dxos/compute-runtime@0.11.1
- @dxos/echo@0.11.1
- @dxos/echo-client@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/schema@0.11.1
- @dxos/types@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [9da013f]
- Updated dependencies [46ec569]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [1a9bca1]
- Updated dependencies [bf013a1]
- Updated dependencies [a83d98a]
- Updated dependencies [a19443b]
- Updated dependencies [3f1fc67]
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
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [6067460]
- Updated dependencies [12fd785]
- Updated dependencies [f7d7735]
- Updated dependencies [5f08a6a]
- Updated dependencies [3761762]
- Updated dependencies [bf055c8]
- Updated dependencies [bdf9f68]
- Updated dependencies [4bb7e3b]
- Updated dependencies [7b270f2]
- Updated dependencies [686fac1]
- Updated dependencies [96109be]
- Updated dependencies [37c17cc]
- Updated dependencies [f0ec728]
- Updated dependencies [08a3eea]
- Updated dependencies [a49131a]
- Updated dependencies [4f24c4e]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/schema@0.11.0
  - @dxos/compute-runtime@0.11.0
  - @dxos/echo-client@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/types@0.11.0
  - @dxos/log@0.11.0
  - @dxos/ai@0.11.0
  - @dxos/assistant@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/errors@0.11.0
