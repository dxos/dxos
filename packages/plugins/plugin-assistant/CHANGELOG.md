# @dxos/plugin-assistant

## 0.18.0

### Minor Changes

- e5add47: `Agent.sendEvent({ content, target })` is the one way to give an agent work. The target is a session, a new session, or an object the event is about; for an object, an injectable `EventRouter` picks the session that works on it, and the service starts one when there is none. The trace panel gains a Sessions section that lists every agent session in the space with the objects it is associated with, drawn with `SessionList` from `@dxos/react-ui-trace`.
  
  Breaking: `sendEvent` replaces `Agent.submitPrompt` and `Agent.enqueueMessage`. `Agent.getContext`, `addContext` and `waitForThread` are removed; read and bind context with `AiContext`. `Agent.delegate` takes the calling session first, and `Agent.delegateCurrent` delegates for the current one. `currentSession`, `currentAgent`, `currentThread`, `setAlarm`, `listSessions`, `listAgents` and `spawn` are no longer members of `Agent.Service` but functions that require `Process.ManagerService` and `Database.Service`. `AgentService.layer` drops `serviceBroker` and takes `onStart`, `router`, `createSession`, `prepareSession` and `sessionOptions`.
- 05d19a3: The navtree shows a still amber star on a chat, or on a companion chat's subject, when its agent replied while nobody had it open, and opening the chat clears the star for everyone in the space. `FeedReadAnnotation` stores the newest `Feed.Cursor` a view has shown, `feedUnreadAtom` and `Agent.unreadAtom` compare it with the feed's newest item on any branch, and `Feed.compareCursors` orders two cursors by append order.
- b49ed40: The chat toolbar has a Copy transcript action that copies the whole conversation as markdown, each message's text under its author.
- bc5e2ab: Composer, functions and agents on EDGE reach every EDGE model — Claude, DeepSeek, Gemini and the open-weight models on Workers AI — through EDGE's provider-neutral AI protocol (`/ai/v1/generate`) instead of a provider SDK per model family. A key you add for Anthropic or DeepSeek is still sent with requests for that developer's models. Neither `@dxos/compute-runtime` nor the script runtime EDGE serves carries a provider SDK any more; functions need an EDGE whose ai-service binding serves the protocol (`generate`).
- d1b9c7b: A failed agent request shows as an error at the end of the chat thread, with a Retry button that continues the agent, instead of a toast that disappears. Gemini models served over the AI protocol keep their tool-call signatures, so a turn no longer fails after its first tool call.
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
- 70fd4dc: Agents can delegate work to another agent: `Agent.delegate({ target: { kind: 'agent', agent: Obj.getURI(receiver) } })` and the delegation skill's delegate-to-agent hand a request to that agent's session, which runs on its own permissions; an ambiguous agent name is refused.
  
  Processes now carry an `authority` (a principal and the grants it holds) instead of a guard: `Process.Guard`, `SpawnOptions.guard` and `@dxos/permission`'s `Guard` module are removed. Every call a process makes is held to its own authority and those it inherited, checked by compute-runtime's `Verifier`. Authorities persist with the process. `Process.Manager.grant` adds grants to a live process and to the copies its children inherited; the manager a process sees grants only to processes held to its own authorities, never to itself. Operations declare what they need with `Operation.requires`.
  
  A consentable call an authority refuses is put to a `Consent` service, and a one-time consent covers only the requirement it was asked about. In a chat, "Allow for this chat" grants the permission to the session. Plugins give a chat's agent its authority with `AssistantCapabilities.SessionAuthority`. The chat shows a refused call as denied rather than failed, and offers Try again on a failed request. These permission APIs are experimental. `@dxos/permission` is now published.
- 1aaee09: Channels and thread chats support replies, editing and deleting your own messages, emoji reactions to other people's, `@` mentions that alert people through their inbox, `+` object links, `/` commands, shortcodes for every emoji and starting a call, and a meeting can be created without a calendar event. Mentioning `@Kai` in a channel or thread chat gets a reply from the assistant, which works in a sub-thread of the chat's feed (`AppCapabilities.ChatAgentRunner`), shows the step it is at and can be stopped from the message's toolbar, as it now also does in comment threads (`PendingReply` in `@dxos/app-toolkit`). Its replies link the objects it created, and comments draw such links as chips. A new comment's input takes focus also when another companion tab was showing. It can create and edit objects from there but not delete them: `Process.Authority.withhold` refuses a process, and whatever it spawns, the operations of a mutation class. A chat's messages fade out under its top edge (`MessageList.Fade`; `ScrollContainer.Fade` takes `visible` from a host that scrolls its own viewport), and an SVG drawing spans its whole card. A call that cannot be joined now shows why, and the call button is disabled for an identity with no DXOS account. The assistant, chats and comments share one input (`ChatComposer` in `@dxos/react-ui-chat`) and one message list, and the assistant links objects with `+` instead of `@`. Breaking: `Message.Textbox`, `Message.Group` and the `editable` and `currentId` props are removed from `@dxos/react-ui-thread`; pass `onMessageUpdate`, `onMessageDelete` and `onMessageReply` to `Thread.Root` to offer editing, deleting and replying.
- 72a12c0: `ChatPlane` columns are full height, bordered and capped at 40rem, and a column's prompt renders inside it while the column is selected, so only that column gives up height to its prompt. `ChatPlane.Root` takes `align='start'` to rest the selection, or a group of columns that fits, at the start of the strip; a centered plane always centers the selected column. The left and right arrow keys step between columns from inside a thread. `ThemePlugin` takes `followDocument`, which makes it follow the page's `dark` class instead of the OS, so a host such as storybook can own the theme. A task list rendered `flush` drops the well around its title field, and `Chat.Suggestions` truncates a chip longer than the composer.
- b2afa8e: Code mode is off by default again. The `disableCodeMode` setting is replaced by `codeMode`, an opt-in ("Code mode (experimental)" in the assistant settings). A saved `disableCodeMode` is ignored; a `codeMode: true` saved before code mode became the default turns it on.
- a5df320: Concurrent requests in a chat can message, take over and stop each other, show as separate blocks, and queue without a limit; steps and the supervisor also work in code mode. Forms have a directory field (`DirectoryAnnotation`) whose button opens the folder dialog that the app provides.
- de35d11: Devtools has an Agent › Sessions page: a tree of the space's agents, sessions and threads, and beside it the selected thread's conversation in the verbose view with its details, state, token usage, context window and raw events. It only reads. Another plugin can show the same panel through the `AssistantSurface.SessionInspector` role. A `ChatThread` without `onEvent` no longer offers to send or remove a queued prompt, and shows the buttons of requests, choices, suggestions and errors disabled. A devtools page of the active space asks for a space to be opened, instead of staying blank, while the plugin registry or settings are on screen.
- 815ea48: `dx session prompt` sends a prompt or an event to a chat of an open Composer app (`DX_HOST`), waits until its agent has finished, and prints the answer.
- 37c0c6c: Outlines show objects, views and an agent's answers in their rows. A link to a task is a pill with the task's current status, and a link to a view lists the view's live results below it. A view's card and properties are now its editor, where the card showed raw JSON. An item assigned to the assistant with "Assign to Kai" in the row menu is answered in place through the outline's companion chat, with further items nested under it when the answer has several parts. The row menu gains "Toggle checkbox" and "Convert to view", and editor menus show keyboard shortcuts through `EditorMenuItem.keyBinding`. Updating an outline's checkbox by title no longer drops its indentation. Tab nests a row that has no text yet. An inline tag in an indented editor line is no longer clipped.
  
  For plugin authors: `@dxos/ui-editor` adds `liveItems`, `itemRequests`, `requestItem` and `createObjectLinkWatcher`, and `AssistantOperation.RunPromptInChat` takes a `context` that the chat shows folded above the prompt.
- 794c28c: `Agent.delegate` hands work to another session: a new one that starts on the caller's model, skills and context (or a named existing one), with the delegated task on its checklist and the session as the task's delegate; the delegation skill exposes it as the `delegateToSession` tool. In the chat, main now reads as one thread with no gutter, a thread working out of view is a single row pinned after the transcript instead of a card, and a subagent's waiting task and a tool run's stats no longer add rows or space to the main thread. `ChatModel` is now an interface implemented by `LiveChatModel` (formerly the `ChatModel` class) and `ReplayChatModel`, which renders a fixed list of trajectory events. The task-set section takes `filter` and `editor` options to hide its toolbar and its add-task editor, and `ScriptedScene.withoutDelays` plays a scripted scene with every delay removed.
- 30c7296: An agent's goals are now steps: light tasks of one session, each part of another step, of one of the session's tasks, or of the session itself. A chat shows its tasks and steps as one tree above the prompt, with the time spent on each, which counts up while the item is worked on and stops when it is finished. `TaskList` takes `steps`, `timings` and an `anchor`, and has a `time` column; `Task.statusChangedAt` says when a task took its status.
  
  Breaking: `Goals` in `@dxos/assistant` is `Steps`, its tools are `step_add`, `step_update` and `step_list`, and `Goals.extension(feed, db)` is `Steps.extension({ chat, feed, db })`. `ExtensionOptions.goals` and the assistant's `goals` setting are `steps`, so a person who had turned goals on turns steps on once. `Chat.Goals` is gone: the tasks above `Chat.Prompt` include the steps. Goals already in a conversation are read as steps.
- 6c0eb0a: The trace panel's process list files processes under the objects they work for, named and drawn as in the sidebar: agent, session, process for a chat's agent, and mailbox, routine, script for a triggered run. Agents show their session's name again instead of "Agent". `ProcessTree` and `TracePanel` take a `describe` prop in place of `resolveLabel`, and a process fired by a trigger names it in `Process.TriggerAnnotation`.

### Patch Changes

- 0064379: Gemini models are selectable as EDGE models, served through Vertex AI by the new `GeminiResolver`; the chat-completions adapter keeps a tool call's provider `extra_content` (Gemini's thought signature) and sends it back on the next turn, and `ContentBlock.ToolCall` stores it as `providerMetadata`.
- 3cc0e57: A chat's task list shows finished tasks and steps first, then those in progress, the others and those not started, and hides a finished one after ten minutes. `TaskList.Root` takes an optional `arrange` to put the rows of its tree in a host's own order.
- 74ad7dc: Add a Context window section with a stacked composition bar and token breakdown legend to the chat prompt's context drawer.
- b0a1ad4: In the chat's Context window graphic, Tools counts only tool definitions, tool calls and results count as Messages, and what the provider counted beyond the estimates shows as Other. The breakdown covers the request of the open thread alone.
- c0626bd: Gemini models can write up to 64,000 tokens, thinking included, where a turn that needed much thought used to end without a reply, and a chat goes on after a tool call that carries no signature. A task list that was hidden draws its rows when shown again, and a double-click into a document on a board puts the caret at the pointer. Pull request walkthroughs are written by Gemini 4 Carbon. A parallel thread is titled by what was asked, without the notes the system adds and with a link shown as its label.
- bd603b7: A new OpenAlex plugin shows the OpenAlex catalog of research in a space: while a space holds an OpenAlex connection, added in the space's Connections settings, institutions, authors and works are among its objects, as organizations, people and publications. `@dxos/echo-orm` gains `Projection` and `ProjectionMount`, which project a mount's rows as ECHO objects and attach them to a space's database. The explorer opens on the schema, whose type boxes show a count, zoom on a click and open the column browser at their type; cards in the browser take a star, and a toolbar select picks the types the schema lists: those with objects, the user-facing ones, or all. The canvas gains a `fitNodes` navigation command. A publication that names a PDF opens on it, drawn by the preview of `@dxos/plugin-file`, which is now exported as `@dxos/plugin-file/Preview`. The plugin gives the assistant an OpenAlex skill, which tells it to find publications, authors and institutions in the catalog with the space's object query. A new plugin, `@dxos/plugin-orm`, mounts a source that another plugin describes into each space that holds its connection, and builds the skill that explains a mounted source; the OpenAlex plugin depends on it. A mount can map a relation: `Mount.TypeMapping` takes `relations`, each a relation type whose target ids are a column of the row, and a query that follows the relation from either end is served by the source. The OpenAlex mount maps every last-known institution of an author as an `Employer` relation, which the column browser follows.
  
  A numbered list that an answer spreads over several text blocks, as an answer with citations does, reads as one list in the chat thread. The thread shows the text messages of one answer as a single row, so the list is not cut by a row's toolbar.
  
  A ref field shows a ref it holds whose target is not among its candidates, from the ref's own target once loaded; before, a read-only card left such refs out, and an edit dropped them.
  
  A read-only (`static`) form row sets its label directly on its value: the label row is no longer as tall as a control and its text has no block padding.
  
  A read-only form card leaves out the field its label is read from, which its header already shows.
  
  A mount can mark a field `detail`, which a query for a list leaves out, so objects from a query may be partial. `Projection.complete`, `ProjectionMount`'s `complete` and the capability `OrmCapabilities.Complete` read the whole row of one object and set the left-out fields on it in place. A publication has an optional `abstract`, read this way when its article opens; the `inverted-index` codec reads the text from the word positions OpenAlex holds.
- e7a9b24: Every chat and meeting agent can now look up and enable other skills, such as the one that draws diagrams. Before, an agent in a meeting only had the skills it started with. You can still turn the Skill Manager off for a conversation.
- cbb3406: The Architecture sample space has four more documents (HALO, MESH, Plugins and Agents), so its text covers identity and recovery, peer-to-peer sync, plugin activation and agents as well as the Composer, DXOS and EDGE overviews. A routine's run now writes its prompt as a synthetic block, so the chat draws it as context and not as a message the reader typed. A call participant whose camera is off now shows their identity avatar in the tile. The assistant sends its model requests to `runtime.services.ai.server` when the config sets it, and to the EDGE entrypoint otherwise.
- 0d17353: Title parallel chat threads from the agent's latest status message once one arrives, falling back to the opening request until then.
- b04e6e8: A parallel thread's title shows a link as its label also when the link has a title or brackets in its label, and an agent that lists the threads no longer sees another agent's words as the title of a request without text.
- 8d2c135: A virtualized list re-measures a row that resizes without a commit of its own, such as a card whose surface fills in late, before the frame paints. A list pinned to its end no longer jumps a row after it loads.
  
  Selecting another column in a `ChatPlane` eases the strip straight to it. It no longer jumps the other way first.
- 5a19b61: Reopening a long assistant chat shows its last answer in well under half the time: the thread appears before the session finishes opening and stays ready for five minutes after the chat closes, and tool payloads are no longer parsed as markdown.
- Updated dependencies [6182ac4]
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
- Updated dependencies [95565bc]
- Updated dependencies [bc5e2ab]
- Updated dependencies [d1b9c7b]
- Updated dependencies [c6f2ccb]
- Updated dependencies [70fd4dc]
- Updated dependencies [8352d6b]
- Updated dependencies [38ced3f]
- Updated dependencies [2658095]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [4a8493f]
- Updated dependencies [d6ea4ea]
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [72a12c0]
- Updated dependencies [5b12b57]
- Updated dependencies [3cc0e57]
- Updated dependencies [62415d8]
- Updated dependencies [a5df320]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [00c2c92]
- Updated dependencies [a5df320]
- Updated dependencies [89a0c8f]
- Updated dependencies [ab30077]
- Updated dependencies [56b78ea]
- Updated dependencies [29e7b76]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [e7a9b24]
- Updated dependencies [2c1a2eb]
- Updated dependencies [52a5292]
- Updated dependencies [ee536b6]
- Updated dependencies [96ee92a]
- Updated dependencies [de35d11]
- Updated dependencies [ed258ce]
- Updated dependencies [04cf4bc]
- Updated dependencies [b8f0a40]
- Updated dependencies [0849479]
- Updated dependencies [38f956b]
- Updated dependencies [908e4a3]
- Updated dependencies [0665bc9]
- Updated dependencies [815ea48]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [97e4a7d]
- Updated dependencies [3f25f94]
- Updated dependencies [79f5961]
- Updated dependencies [1f7cddc]
- Updated dependencies [77f7838]
- Updated dependencies [6f5a3c5]
- Updated dependencies [695e9c0]
- Updated dependencies [be7d2db]
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [174b0e2]
- Updated dependencies [a7af8ed]
- Updated dependencies [c0626bd]
- Updated dependencies [73b5fbd]
- Updated dependencies [2464771]
- Updated dependencies [7fdf7bc]
- Updated dependencies [664db09]
- Updated dependencies [4690e8b]
- Updated dependencies [0471a3a]
- Updated dependencies [06e681f]
- Updated dependencies [98f93bc]
- Updated dependencies [7e2aa6f]
- Updated dependencies [a457f12]
- Updated dependencies [48c6e00]
- Updated dependencies [2c50285]
- Updated dependencies [5dab0a2]
- Updated dependencies [d57c4d2]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [64206bc]
- Updated dependencies [94efc6d]
- Updated dependencies [52152cd]
- Updated dependencies [37c0c6c]
- Updated dependencies [b5c2622]
- Updated dependencies [cc0397f]
- Updated dependencies [b70d657]
- Updated dependencies [4331354]
- Updated dependencies [b382ee0]
- Updated dependencies [caaaca2]
- Updated dependencies [8c5fbc4]
- Updated dependencies [352c3fc]
- Updated dependencies [bd603b7]
- Updated dependencies [5780381]
- Updated dependencies [b04f8c0]
- Updated dependencies [b930857]
- Updated dependencies [7690d3c]
- Updated dependencies [2d3ebe9]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [5080a7d]
- Updated dependencies [02584ce]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
- Updated dependencies [52312c9]
- Updated dependencies [cc0397f]
- Updated dependencies [7e7aa44]
- Updated dependencies [3094061]
- Updated dependencies [6dc833e]
- Updated dependencies [807392a]
- Updated dependencies [e446686]
- Updated dependencies [d3c40db]
- Updated dependencies [52a4d2f]
- Updated dependencies [2718cd4]
- Updated dependencies [4e894d8]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [794c28c]
- Updated dependencies [30c7296]
- Updated dependencies [41b45cf]
- Updated dependencies [b11bcdc]
- Updated dependencies [d4c68e0]
- Updated dependencies [c9e6cdc]
- Updated dependencies [ad06e1e]
- Updated dependencies [32f7615]
- Updated dependencies [676fd45]
- Updated dependencies [49790f7]
- Updated dependencies [cbb3406]
- Updated dependencies [ac46f00]
- Updated dependencies [0d57954]
- Updated dependencies [04121a9]
- Updated dependencies [fa9d751]
- Updated dependencies [4643b62]
- Updated dependencies [b04e6e8]
- Updated dependencies [cc0397f]
- Updated dependencies [6c0eb0a]
- Updated dependencies [5a43453]
- Updated dependencies [2a3c74c]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [28259c8]
- Updated dependencies [545ec28]
- Updated dependencies [5a19b61]
- Updated dependencies [acb123f]
- Updated dependencies [2752812]
- Updated dependencies [65b8f0d]
- Updated dependencies [1b4efd0]
  - @dxos/app-toolkit@0.18.0
  - @dxos/compute@0.18.0
  - @dxos/assistant@0.18.0
  - @dxos/compute-runtime@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/app-framework@0.18.0
  - @dxos/react-ui-assistant@0.18.0
  - @dxos/agent-runtime@0.18.0
  - @dxos/plugin-file@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/assistant-toolkit@0.18.0
  - @dxos/client@0.18.0
  - @dxos/react-ui-menu@0.18.0
  - @dxos/types@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-feed@0.18.0
  - @dxos/plugin-document@0.18.0
  - @dxos/react-ui-task@0.18.0
  - @dxos/react-ui-components@0.18.0
  - @dxos/react-ui-form@0.18.0
  - @dxos/plugin-client@0.18.0
  - @dxos/plugin-connector@0.18.0
  - @dxos/devtools@0.18.0
  - @dxos/react-ui-experimental@0.18.0
  - @dxos/plugin-routine@0.18.0
  - @dxos/react-ui-editor@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/react-ui-trace@0.18.0
  - @dxos/react-ui-dnd@0.18.0
  - @dxos/plugin-transcription@0.18.0
  - @dxos/plugin-deck@0.18.0
  - @dxos/observability@0.18.0
  - @dxos/link@0.18.0
  - @dxos/plugin-tasks@0.18.0
  - @dxos/plugin-space@0.18.0
  - @dxos/react-ui-mosaic@0.18.0
  - @dxos/app-graph@0.18.0
  - @dxos/plugin-registry@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/react-ui-transcription@0.18.0
  - @dxos/async@0.18.0
  - @dxos/plugin-attention@0.18.0
  - @dxos/plugin-graph@0.18.0
  - @dxos/plugin-observability@0.18.0
  - @dxos/plugin-search@0.18.0
  - @dxos/plugin-status-bar@0.18.0
  - @dxos/conductor@0.18.0
  - @dxos/echo-react@0.18.0
  - @dxos/react-client@0.18.0
  - @dxos/mcp-client@0.18.0
  - @dxos/edge-client@0.18.0
  - @dxos/config@0.18.0
  - @dxos/react-ui-chat@0.18.0
  - @dxos/react-ui-attention@0.18.0
  - @dxos/react-ui-syntax-highlighter@0.18.0
  - @dxos/halo-react@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/graph@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/permission@0.18.0
  - @dxos/react-list@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/ui@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- f351e2b: The agent picker offers what an agent that chooses its own model lets a chat choose: its model, effort and permission mode, kept on the chat's session as `agentModel`, `agentEffort` and `agentMode`. An agent declares them as `choices` on its `AssistantCapabilities.Agent` registration. Claude Code, on this computer and on EDGE, offers Opus, Sonnet and Haiku, effort from Low to Max, and its four permission modes.
- c8d6d86: `Mosaic.Stack` takes `keepDragged` to keep the dragged tile mounted, and `Mosaic.Tile` takes `nativeDragPreview` to turn off the browser's drag image, so a tile that holds state can stay on its axis during a drag, and `reorderOnEnter` to give way to a forward drag as soon as the pointer enters it. A tile also stays registered as a drag source while its container scrolls, so a drop during an autoscroll now reaches it. Fixed-height markdown rows are available to the chat editor. In `TaskList`, an unset priority draws the high bars in a neutral tone and an unset estimate draws a dot.

  `ThreadCard` shows a chat's thread (lane) as a card. A lane row now renders through the `AssistantSurface.ThreadCard` role, so a plugin can replace the card, and `Chat.Chat` objects have a card surface. `Chat.Event` adds `focus-prompt`, which puts the cursor in the prompt.

- 4d5f4e3: The chat thread can show the estimated tokens each block consumes in a gutter beside it. `ChatThread.Root` takes `showTokens`, and the assistant's new `showTokens` setting ("Show token counts", off by default) turns it on.
- 7b23f9f: Code mode is now the default turn engine for Composer agents. The `codeMode` setting is replaced by `disableCodeMode`, an opt-out ("Disable code mode" in the assistant settings); a saved `codeMode` value is ignored.
- dd40958: Fact stores gain `FactStoreApi.rows(sparql)` for open-ended SPARQL SELECTs (`rows` and `select` refuse updates), a file-backed `FactStoreLive.layerFile`, and `FactStoreHttp` to serve a store over HTTP to pages on this machine; `generateSparql` writes full SPARQL from a question, newly minted predicates are named as written (`changed`, not `chang`), and `asked` / `has text` join the seed vocabulary. Discord crawls name each user by one `https://discord.com/users/<id>` IRI labelled from Discord, record detected questions as facts, take per-channel lookback settings, and retry channels that failed before; Brain's Query Facts and Summarize Subject find entities by name or by any absolute IRI and skip superseded or retracted facts. `Chat.Suggestions` shows premade prompts above the composer, and the entity browser, entity card and TriG snippet move from `@dxos/plugin-agent` to `@dxos/react-ui-rdf`.

  Breaking: every `FactStoreApi` implementation must add `rows`, and `@dxos/plugin-agent/AgentKnowledge` no longer exports the moved components.

- a18cb35: Lifecycle hooks are plugin capabilities (`AppCapabilities.HookDefinition`) instead of skill fields, and `Hook.SettingsAnnotation` on a space's properties or an agent's instructions turns each plugin's hooks on or off; space settings get an Assistant panel with one toggle per plugin. Breaking: `Skill.hooks`, `Skill.Hook`, `Skill.HookSpec`, `@dxos/assistant/SkillHooks` and the `begin-request` hook event are removed.
- c5d4212: Inbox triage moves into `@dxos/plugin-inbox` as `InboxOperation.TriageMailbox`, offered as **Triage inbox** in the mailbox menu, so labelling, priority and task extraction no longer need a separate plugin. Triage now extracts tasks from messages whose contacts or summaries were already extracted on sync; only a recorded task marks a message as done. `@dxos/plugin-assistant` serves Cloudflare's keyless models (Clef, Clef Flash and jev on Workers AI, the default decision model, and Clairic) through EDGE by default, so a signed-in user can triage without enabling the TypeSafe plugin, whose settings still take precedence when it is enabled.
- f55e992: GitHub and Linear connections now give the assistant their MCP server's tools, acting as whoever the connection signs in as, and any other MCP server can be added as a Custom MCP Server connection. Each chat can turn a connection's MCP server off, and the agent can add one with the Skill Manager. The Browser and DXOS Introspect servers are built in: plugins contribute them (`AppCapabilities.McpServer`), they live in the registry rather than a space, and each chat turns them on as its skills need them. A chat in code mode calls its connections' MCP tools from its code, and Claude Code gets the chat's connections too, with each credential kept in Composer.

  Breaking:

  - `Connection.accessToken` is optional, so code reading it must handle a connection with no credential (`Connection.getAccessToken` asserts one).
  - `Skill.mcpServers` is removed: a skill carries instructions and tools, and its servers come from connections.
  - An MCP server's tools are offered to the agent as `mcp__<connection>__<tool>` (for example `mcp__weather__get_weather`), as other MCP hosts name them; instructions that name a tool by its bare name should name the prefixed one.
  - The `McpServer` ECHO type (`@dxos/compute/McpServer`) is removed without a migration. Servers stored that way are no longer connected; add them again as Custom MCP Server connections.

- d159a7d: `ScriptedScene` (from `@dxos/ai/testing`) writes a scripted model as the conversations it plays: `user`, `system`, `tool` and `assistant` turns, plus a `generated` escape hatch for a hand-written turn generator. Patterns are strings, RegExps or template strings whose placeholders (`objectId`, `threadId`, `capture`) capture values from prompts and tool results and write them into later turns; a mismatch reports the conversation, the turn, the pattern as written and the full text it was tested against. `ScriptedLanguageModel.resolver` serves each script as a model of its own, `org.dxos.model.scripted.<name>`, beside the real models.

  `ChatPlane` is exported as `@dxos/plugin-assistant/ChatPlane`, and `ChatPlane.Cell` takes a `title`. While every column fits in the viewport, the plane centers them as a group rather than the selected column, so selecting one no longer pushes another off screen. A chat model given a subagent's thread shows that thread alone, so each subagent can be rendered in a column of its own. `Chat.Suggestions` offers premade prompts as chips above the composer. `AssistantCapabilities.ModelPreset` lets a plugin offer models beyond the built-in catalog in the chat's model picker.

- 901c1e4: Agent chats are now stored as an append-only log of `Trajectory.Event`s. Older feeds still load because their messages, bindings, alarms and fork links are converted to events in memory. Folded state is cached in SQLite, so reopening a chat reads only the events written since; the chat and an agent on the same device share that cache. Each thread and each agent turn is a branch of the chat's feed, so an agent never writes on the branch a person owns. `Feed.walk` takes `branch: 'all'` to walk every branch in local order and resume after a local cursor, and `Feed.setBranch` puts an item on a branch before it is appended. The trajectory modules are `@dxos/compute/Trajectory`, `@dxos/compute/Reducer` and `@dxos/compute/Transcript`. A durable operation can declare `optionalServices`, which a process receives when the runtime can resolve them and runs without otherwise. New chat feeds are created with indexing off (`TrajectoryStore.makeFeed`), so their events are not indexed or text-searchable. Breaking: chat feeds no longer receive new `Message`, `AiContext.Binding`, `Alarm` or `SessionLink` records, and `SessionStore.markInFlight` is removed.

  Light threads: with the assistant's new **Parallel threads** setting on, a prompt sent while the agent works starts a thread that runs in parallel instead of waiting. The new thread starts with a transcript of every running thread and can wait for one with the `thread_wait` tool; finished threads join the conversation. The chat colours each thread's gutter; a thread a newer prompt sends to the background becomes a card in its original place, and its answer appears where it completes. Another installed agent can share the chat (**Parallel thread agents**): a prompt starting with `@<agent>` runs on that agent, in a lane of its own. The trace panel draws each thread as a lane of its own.

  Forks: an answer's toolbar offers **Fork the conversation here**, which opens a thread that sees the chat up to that answer and then only what is sent in it. A fork stays apart from the main conversation, which shows it as a marker at the answer it forks at, until a person merges it (by default as a summary of its final answer). `TrajectoryStore.forkThread`, `forkOf` and `mergeFork` do the same from code, `AgentService.SubmitPromptOptions.thread` sends a prompt into a fork, and `ThreadingOptions.policy` sets which kinds of thread join main when they complete.

### Patch Changes

- f8b8bee: The assistant's `createChat`, `bindChatContext`, `runPromptInNewChat` and `generateHomeSuggestions` operations now run on hosts that contribute no atom registry, such as EDGE.
- df16fba: Popups (menus, selects, comboboxes, popovers) no longer draw a focus ring; the highlighted item shows where focus is. In the chat prompt, the placeholder is shortened to "/ for skills, @ for content", "Add an object" is renamed "Add object", and switching between the tasks and context drawers closes the open drawer before the other opens. The search and add-to-collection dialogs keep their input's inner padding. The prompt's command completions render as a react-ui-list Listbox in a popover above the editor, at most 8 rows tall, whose arrow keys stop at the first and last command instead of wrapping; Escape closes it and leaves focus in the editor. An editor no longer moves focus to its host on an Escape CodeMirror already acted on.

  A polyline locked while its vertices are being edited loses its vertex handles, Delete no longer removes a vertex from it, and a vertex drag the lock lands in the middle of neither previews nor commits a change.

- 9d1d6f0: An assistant chat that anyone besides the reader has written in shows an avatar beside every prompt, and names the prompts the reader did not write. `ChatThread.Root` takes `userDid` and `getAuthor` for this, and a prompt's row keeps its author's DID while it is on its way to the agent.
- f142d06: The chat prompt is redesigned. One picker chooses the agent, where it runs (this device or EDGE) and the model. Skills load as `/` commands, and `@` mentions an object, which joins the chat's context when the message is sent. A "+" menu adds files, objects, commands and MCP servers; "Add an object…" opens the search dialog as a picker (`SearchOperation.SelectObject`). The chat's tasks and its context are two drawers above the prompt, and other plugins can add sections to the context drawer (`ChatSurface.ChatDetails`).

  The `@` menus in the chat and in the markdown editor now run a full-text search once typing pauses, through `ObjectCombobox.useSearch` in `@dxos/app-toolkit`; the markdown `@` menu now matches body text as well as names. `searchQuery`, `searchFilter`, `byRelevance` and `useListedTypeUris` moved to `ObjectCombobox` from plugin-search, which no longer exports `buildSearchQuery`, `buildSearchFilter` or `useSearchableTypeUris`.

  Replies no longer stop rendering when the thread's view is switched while they stream.

- 711e08a: A permission card shows its answer as soon as you click it, instead of keeping its buttons until the chat is reopened. A message changed in place now re-renders its row in the message list.
- 034e231: Kanban cards render in card views that request only `cardContent`: the kanban, map, assistant and devtools surface modules now declare every role their surfaces bind. `MediaPlayer` embeds drop the `allow-presentation` sandbox flag on engines that don't support it, so WebKit no longer logs an error per embed. The "large number of dispose callbacks" warning reports six stack frames, enough to reach the code past a helper such as `Event.on`.
- 2176f79: A follower now lands where the leader is scrolled in any article inside a `ScrollArea`, with no follow code in its plugin, and an article comes back where you left it when its plank remounts. Plugins can opt a viewport out with `follow={false}` on `ScrollArea.Viewport`, follow only some fields of a `ViewState` aspect with `follow: { policy: 'write', fields }`, and mark a section with `HomeSection.Root`'s `anchor` so a follower at another width keeps it at the top.
- 7d807f6: **Triage inbox** and a message's magic-wand extractions (such as **Summary**) now show their progress in the mailbox's status bar under the email list, like sync and Analyze, and the bar clears when the run completes, fails or is cancelled.

  Answering a permission request that nothing is waiting on any more now shows an error in the chat instead of doing nothing.

  A reply the agent sends from a mailbox with no connected account now stays under the email as an unsent draft, and the error tells the agent it was saved but not sent.

- 85ec7e0: Chats run on Claude Code (or any agent of its own) are now named automatically: a chat delegated several tasks is named from their titles, and a chat whose first prompt from Composer is queued behind a running turn is named from that prompt.
- 80c25fe: The transcription microphone shows in every chat prompt again, just before Send: the Space Home prompt, the assistant companion before its first message, an agent's chat, and stored chats. Each prompt reads the buttons other plugins add to it from a hidden prompt node under the node that hosts it, which `AppNode.makePrompt`, `AppNode.getPromptId` and `AppNode.PROMPT_TYPE` describe; contributors file app-graph actions on it with the `prompt` disposition. Every surface that hosts a chat article now passes its graph node as `nodeId`, which is where the prompt finds its host. `ObjectAction` is deprecated in favour of app-graph actions on the subject's node.
- 9c5af4a: The task create/edit pane has one layout instead of two. Every property control sits on the list column it edits, so it lines up with that value in the rows above, and `showDescription` decides whether the pane is one line or two — the `inline` prop is gone, since that is what it used to select. A property the list gives no column keeps its control in a trailing group. Controls on a column track are icon-only, named by their tooltip, and the status control now reads its translated label where the tag it replaces showed the raw enum value.
- 10b3963: The chat prompt's task list adds a task in one line again: `TaskList.Editor`'s `inline` lays the create row on the list's own columns, each field the rows' own glyph under the column it edits. An empty estimate shows a ruler rather than the asterisk an empty priority shows. `TaskList.Root` takes the title line's cells as an ordered `columns` list (default `DEFAULT_COLUMNS`), which the rows and an inline create row share; the chat puts status ahead of the title and priority and estimate after it. The project list's create row keeps its stacked layout. Form fields with the `tag` presentation, and the project overview's status, render as react-ui's `Tag` in its new `outline` variant, which draws the hue as a ring and text on no fill.

  Breaking: `TaskList.Root`'s `showAssignees` is removed (leave `assignee` out of `columns`), `Button`'s `pill` is removed, `Select.Trigger`'s `pill` becomes `tag`, which renders the trigger as a `Tag`, and the `pill` form presentation becomes `tag`.

- Updated dependencies [d65fd2a]
- Updated dependencies [5d280a1]
- Updated dependencies [3f250b7]
- Updated dependencies [fc5e071]
- Updated dependencies [c9a38c1]
- Updated dependencies [b6d1c9c]
- Updated dependencies [6f6547f]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [9cb96c7]
- Updated dependencies [caa28b3]
- Updated dependencies [812ae94]
- Updated dependencies [cb058b9]
- Updated dependencies [73ed632]
- Updated dependencies [710da43]
- Updated dependencies [d338edb]
- Updated dependencies [82fbad7]
- Updated dependencies [cab57d0]
- Updated dependencies [df16fba]
- Updated dependencies [e8029c3]
- Updated dependencies [9d1d6f0]
- Updated dependencies [c8d6d86]
- Updated dependencies [f142d06]
- Updated dependencies [4d5f4e3]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [1ac444f]
- Updated dependencies [782ee41]
- Updated dependencies [d7dc2fc]
- Updated dependencies [d105c19]
- Updated dependencies [665d1af]
- Updated dependencies [cfc5c42]
- Updated dependencies [7a8b279]
- Updated dependencies [b97d8ea]
- Updated dependencies [b0113a1]
- Updated dependencies [711e08a]
- Updated dependencies [e343467]
- Updated dependencies [04d5fb1]
- Updated dependencies [af82eb1]
- Updated dependencies [4514d15]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [498840b]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [cd6c578]
- Updated dependencies [6a37f4b]
- Updated dependencies [7f9b8bc]
- Updated dependencies [d45bf58]
- Updated dependencies [f82b258]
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
- Updated dependencies [0737c44]
- Updated dependencies [a245692]
- Updated dependencies [66304b6]
- Updated dependencies [9d30049]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [1054c31]
- Updated dependencies [f37ae92]
- Updated dependencies [416201f]
- Updated dependencies [3aef671]
- Updated dependencies [f10c1dc]
- Updated dependencies [13bc40d]
- Updated dependencies [59b9d5a]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [853af68]
- Updated dependencies [2176f79]
- Updated dependencies [2bba392]
- Updated dependencies [38ebf5e]
- Updated dependencies [9d66bcd]
- Updated dependencies [22f759a]
- Updated dependencies [592fdad]
- Updated dependencies [49df146]
- Updated dependencies [a18cb35]
- Updated dependencies [b15e5c3]
- Updated dependencies [9471682]
- Updated dependencies [6ba7a88]
- Updated dependencies [074e3e6]
- Updated dependencies [3eefd80]
- Updated dependencies [1a1012b]
- Updated dependencies [92ef425]
- Updated dependencies [17a9e75]
- Updated dependencies [2f4eb26]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [09d8716]
- Updated dependencies [a843e27]
- Updated dependencies [27b3290]
- Updated dependencies [45e1c93]
- Updated dependencies [0a4580c]
- Updated dependencies [1d30e41]
- Updated dependencies [03ee407]
- Updated dependencies [6fd1079]
- Updated dependencies [2d585c2]
- Updated dependencies [0166448]
- Updated dependencies [392bed0]
- Updated dependencies [cbde301]
- Updated dependencies [34643a3]
- Updated dependencies [f86f10e]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [8554a26]
- Updated dependencies [80c25fe]
- Updated dependencies [20a14b9]
- Updated dependencies [5970ed3]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [1a06754]
- Updated dependencies [aa1cde1]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [f071de2]
- Updated dependencies [f175a2d]
- Updated dependencies [a9793bf]
- Updated dependencies [9c5af4a]
- Updated dependencies [de25be8]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [7da5d17]
- Updated dependencies [8d7d5e1]
- Updated dependencies [d159a7d]
- Updated dependencies [4510d8c]
- Updated dependencies [4be51c3]
- Updated dependencies [f299590]
- Updated dependencies [ca2a4a8]
- Updated dependencies [fba77f7]
- Updated dependencies [02254b0]
- Updated dependencies [85131cc]
- Updated dependencies [bf1dc0c]
- Updated dependencies [4514d15]
- Updated dependencies [3d06043]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [6cd526c]
- Updated dependencies [b159f41]
- Updated dependencies [97de470]
- Updated dependencies [3b37cd1]
- Updated dependencies [bdb73fb]
- Updated dependencies [39f6b21]
- Updated dependencies [a8e68c5]
- Updated dependencies [9f2cacf]
- Updated dependencies [9864a15]
- Updated dependencies [101f620]
- Updated dependencies [8a66e4e]
- Updated dependencies [8e2f718]
- Updated dependencies [d00cc85]
- Updated dependencies [0a14251]
- Updated dependencies [768db81]
- Updated dependencies [841c4f7]
- Updated dependencies [9c5af4a]
- Updated dependencies [10b3963]
- Updated dependencies [7cb73a6]
- Updated dependencies [6d6edb0]
- Updated dependencies [408dbf3]
- Updated dependencies [e7ca5d7]
- Updated dependencies [e1d537b]
- Updated dependencies [1a0fff1]
- Updated dependencies [901c1e4]
- Updated dependencies [c1c6cf4]
- Updated dependencies [6f27147]
- Updated dependencies [e67aa80]
- Updated dependencies [e50d1e5]
- Updated dependencies [1e5a5b7]
- Updated dependencies [df65316]
- Updated dependencies [fe3aaf6]
- Updated dependencies [74e4c5f]
  - @dxos/edge-client@0.17.0
  - @dxos/assistant@0.17.0
  - @dxos/types@0.17.0
  - @dxos/plugin-markdown@0.17.0
  - @dxos/app-toolkit@0.17.0
  - @dxos/devtools@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/ai@0.17.0
  - @dxos/plugin-space@0.17.0
  - @dxos/app-graph@0.17.0
  - @dxos/plugin-deck@0.17.0
  - @dxos/react-ui-attention@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/agent-runtime@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/app-framework@0.17.0
  - @dxos/client@0.17.0
  - @dxos/react-ui-transcription@0.17.0
  - @dxos/react-ui-chat@0.17.0
  - @dxos/react-ui-editor@0.17.0
  - @dxos/plugin-search@0.17.0
  - @dxos/react-ui-form@0.17.0
  - @dxos/react-ui-assistant@0.17.0
  - @dxos/react-ui-mosaic@0.17.0
  - @dxos/assistant-toolkit@0.17.0
  - @dxos/react-ui-feed@0.17.0
  - @dxos/plugin-client@0.17.0
  - @dxos/plugin-routine@0.17.0
  - @dxos/observability@0.17.0
  - @dxos/plugin-registry@0.17.0
  - @dxos/echo-client@0.17.0
  - @dxos/compute-runtime@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/halo-react@0.17.0
  - @dxos/link@0.17.0
  - @dxos/plugin-file@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/util@0.17.0
  - @dxos/plugin-tasks@0.17.0
  - @dxos/plugin-transcription@0.17.0
  - @dxos/react-ui-experimental@0.17.0
  - @dxos/react-client@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/plugin-connector@0.17.0
  - @dxos/react-ui-task@0.17.0
  - @dxos/async@0.17.0
  - @dxos/conductor@0.17.0
  - @dxos/react-ui-trace@0.17.0
  - @dxos/plugin-attention@0.17.0
  - @dxos/plugin-graph@0.17.0
  - @dxos/plugin-observability@0.17.0
  - @dxos/plugin-status-bar@0.17.0
  - @dxos/echo-react@0.17.0
  - @dxos/schema@0.17.0
  - @dxos/mcp-client@0.17.0
  - @dxos/react-ui-components@0.17.0
  - @dxos/react-ui-dnd@0.17.0
  - @dxos/ui@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/config@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/graph@0.17.0
  - @dxos/log@0.17.0
  - @dxos/react-hooks@0.17.0
  - @dxos/react-list@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/plugin-deck@0.16.0
  - @dxos/echo-client@0.16.0
  - @dxos/devtools@0.16.0
  - @dxos/assistant@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/plugin-space@0.16.0
  - @dxos/client@0.16.0
  - @dxos/react-client@0.16.0
  - @dxos/assistant-toolkit@0.16.0
  - @dxos/plugin-attention@0.16.0
  - @dxos/plugin-client@0.16.0
  - @dxos/plugin-connector@0.16.0
  - @dxos/plugin-markdown@0.16.0
  - @dxos/plugin-observability@0.16.0
  - @dxos/plugin-registry@0.16.0
  - @dxos/plugin-routine@0.16.0
  - @dxos/plugin-status-bar@0.16.0
  - @dxos/plugin-tasks@0.16.0
  - @dxos/plugin-transcription@0.16.0
  - @dxos/app-framework@0.16.0
  - @dxos/app-graph@0.16.0
  - @dxos/app-toolkit@0.16.0
  - @dxos/react-ui-assistant@0.16.0
  - @dxos/react-ui-attention@0.16.0
  - @dxos/react-ui-chat@0.16.0
  - @dxos/react-ui-components@0.16.0
  - @dxos/react-ui-experimental@0.16.0
  - @dxos/react-ui-feed@0.16.0
  - @dxos/react-ui-form@0.16.0
  - @dxos/react-ui-list@0.16.0
  - @dxos/react-ui-menu@0.16.0
  - @dxos/react-ui-search@0.16.0
  - @dxos/react-ui-task@0.16.0
  - @dxos/react-ui-trace@0.16.0
  - @dxos/react-ui-transcription@0.16.0
  - @dxos/agent-runtime@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/compute-runtime@0.16.0
  - @dxos/conductor@0.16.0
  - @dxos/link@0.16.0
  - @dxos/echo-react@0.16.0
  - @dxos/schema@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ui-editor@0.16.0
  - @dxos/observability@0.16.0
  - @dxos/ai@0.16.0
  - @dxos/plugin-graph@0.16.0
  - @dxos/config@0.16.0
  - @dxos/mcp-client@0.16.0
  - @dxos/halo-react@0.16.0
  - @dxos/async@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/graph@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/edge-client@0.16.0
  - @dxos/react-hooks@0.16.0
  - @dxos/react-list@0.16.0
  - @dxos/ui@0.16.0
  - @dxos/ui-theme@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [3b03db7]
- Updated dependencies [5490cbc]
- Updated dependencies [b7504c9]
- Updated dependencies [6488905]
- Updated dependencies [3d151fc]
- Updated dependencies [008b18c]
- Updated dependencies [ab27b41]
- Updated dependencies [9b2a2c0]
- Updated dependencies [1f72729]
- Updated dependencies [1eaa8b4]
- Updated dependencies [019891d]
- Updated dependencies [5bbc891]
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
- Updated dependencies [b82150a]
- Updated dependencies [0420f87]
- Updated dependencies [cd70a43]
- Updated dependencies [0d81167]
- Updated dependencies [45ab961]
- Updated dependencies [71fc002]
- Updated dependencies [1e9c017]
- Updated dependencies [1b33a84]
- Updated dependencies [16bde33]
- Updated dependencies [417247b]
- Updated dependencies [1bc475e]
- Updated dependencies [5e3e00c]
- Updated dependencies [d250ed2]
- Updated dependencies [ad4c7cf]
- Updated dependencies [55bdf55]
- Updated dependencies [ed1039a]
- Updated dependencies [9b9a4ca]
- Updated dependencies [b7fe13f]
- Updated dependencies [afba7ce]
- Updated dependencies [37edd53]
- Updated dependencies [098a536]
- Updated dependencies [6a02061]
- Updated dependencies [1bddc93]
- Updated dependencies [25af912]
- Updated dependencies [7b47951]
- Updated dependencies [8190cc5]
- Updated dependencies [f1e7396]
- Updated dependencies [e398906]
- Updated dependencies [60ef4ec]
- Updated dependencies [2b6a93a]
- Updated dependencies [743604d]
  - @dxos/ui-editor@0.15.0
  - @dxos/compute-runtime@0.15.0
  - @dxos/agent-runtime@0.15.0
  - @dxos/assistant@0.15.0
  - @dxos/plugin-space@0.15.0
  - @dxos/react-ui@0.15.0
  - @dxos/plugin-registry@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/plugin-deck@0.15.0
  - @dxos/devtools@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/echo-client@0.15.0
  - @dxos/edge-client@0.15.0
  - @dxos/app-framework@0.15.0
  - @dxos/plugin-routine@0.15.0
  - @dxos/ai@0.15.0
  - @dxos/observability@0.15.0
  - @dxos/plugin-client@0.15.0
  - @dxos/react-ui-components@0.15.0
  - @dxos/link@0.15.0
  - @dxos/async@0.15.0
  - @dxos/plugin-markdown@0.15.0
  - @dxos/app-toolkit@0.15.0
  - @dxos/echo-react@0.15.0
  - @dxos/client@0.15.0
  - @dxos/react-ui-task@0.15.0
  - @dxos/plugin-attention@0.15.0
  - @dxos/plugin-tasks@0.15.0
  - @dxos/plugin-transcription@0.15.0
  - @dxos/react-ui-assistant@0.15.0
  - @dxos/react-ui-chat@0.15.0
  - @dxos/react-ui-feed@0.15.0
  - @dxos/react-ui-form@0.15.0
  - @dxos/react-ui-trace@0.15.0
  - @dxos/react-ui-transcription@0.15.0
  - @dxos/assistant-toolkit@0.15.0
  - @dxos/conductor@0.15.0
  - @dxos/plugin-connector@0.15.0
  - @dxos/plugin-observability@0.15.0
  - @dxos/plugin-status-bar@0.15.0
  - @dxos/app-graph@0.15.0
  - @dxos/react-client@0.15.0
  - @dxos/react-ui-attention@0.15.0
  - @dxos/react-ui-experimental@0.15.0
  - @dxos/react-ui-list@0.15.0
  - @dxos/react-ui-menu@0.15.0
  - @dxos/react-ui-search@0.15.0
  - @dxos/schema@0.15.0
  - @dxos/types@0.15.0
  - @dxos/plugin-graph@0.15.0
  - @dxos/config@0.15.0
  - @dxos/mcp-client@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/graph@0.15.0
  - @dxos/react-hooks@0.15.0
  - @dxos/halo-react@0.15.0
  - @dxos/util@0.15.0
  - @dxos/react-list@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/ui@0.15.0
  - @dxos/ui-theme@0.15.0
  - @dxos/ui-types@0.15.0

## 0.14.0

### Minor Changes

- 0e28f43: Add an Agent tab to the chat options, so a new chat can run on any registered agent (such as Claude Code on this computer or in the cloud) without delegating a task, and show which agent a chat runs on beside the options.
- a1e64db: A chat hosted on EDGE now shows its working indicators, phases and streamed reply for the whole turn, instead of reading idle while the agent works. `AgentProcess` takes a `resident` option that keeps the process for the next prompt rather than spawning a new one per turn, and `subscribeEphemeral` takes `{ replay }`. Breaking: plugin-assistant's `AiChatProcessor` is now `ChatModel` (`useChatProcessor` → `useChatModel`, `getProcessorState` → `getChatModelState`, and the `processor` prop of `Chat.Root`/`ChatPrompt` → `chatModel`).

### Patch Changes

- 3e98467: The space Home assistant prompt no longer adds a feed to the space on every visit: its chat is an in-memory draft until the user sends, when the chat, its feed and its bindings are written together. `AiContext.Binder` now opens over a feed that is not stored yet, holding bindings in memory until `flush()` writes them once the feed is stored, and `unbind` removes an object from the bound set immediately whichever URI form the ref uses.
- Updated dependencies [f0fc12a]
- Updated dependencies [1fe9218]
- Updated dependencies [0715304]
- Updated dependencies [085dcb1]
- Updated dependencies [b0e4b60]
- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1759426]
- Updated dependencies [1eed6b1]
- Updated dependencies [ed52cb7]
- Updated dependencies [6847fe2]
- Updated dependencies [35217f4]
- Updated dependencies [716c951]
- Updated dependencies [385f3ce]
- Updated dependencies [3e98467]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [2112757]
- Updated dependencies [27b542c]
- Updated dependencies [4820c02]
- Updated dependencies [1d3eea3]
- Updated dependencies [e0cd29c]
- Updated dependencies [5e1acd0]
- Updated dependencies [5324de6]
- Updated dependencies [b07f49f]
  - @dxos/assistant@0.14.0
  - @dxos/observability@0.14.0
  - @dxos/app-framework@0.14.0
  - @dxos/compute-runtime@0.14.0
  - @dxos/plugin-routine@0.14.0
  - @dxos/plugin-markdown@0.14.0
  - @dxos/react-ui-form@0.14.0
  - @dxos/react-ui@0.14.0
  - @dxos/react-ui-list@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/react-ui-assistant@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/echo-client@0.14.0
  - @dxos/devtools@0.14.0
  - @dxos/plugin-space@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/plugin-registry@0.14.0
  - @dxos/plugin-connector@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/agent-runtime@0.14.0
  - @dxos/assistant-toolkit@0.14.0
  - @dxos/conductor@0.14.0
  - @dxos/plugin-transcription@0.14.0
  - @dxos/plugin-observability@0.14.0
  - @dxos/plugin-attention@0.14.0
  - @dxos/plugin-client@0.14.0
  - @dxos/plugin-deck@0.14.0
  - @dxos/plugin-graph@0.14.0
  - @dxos/plugin-status-bar@0.14.0
  - @dxos/plugin-tasks@0.14.0
  - @dxos/app-toolkit@0.14.0
  - @dxos/client@0.14.0
  - @dxos/react-ui-trace@0.14.0
  - @dxos/react-ui-experimental@0.14.0
  - @dxos/app-graph@0.14.0
  - @dxos/react-client@0.14.0
  - @dxos/react-ui-attention@0.14.0
  - @dxos/react-ui-chat@0.14.0
  - @dxos/react-ui-components@0.14.0
  - @dxos/react-ui-feed@0.14.0
  - @dxos/react-ui-menu@0.14.0
  - @dxos/react-ui-search@0.14.0
  - @dxos/react-ui-task@0.14.0
  - @dxos/react-ui-transcription@0.14.0
  - @dxos/ai@0.14.0
  - @dxos/link@0.14.0
  - @dxos/echo-react@0.14.0
  - @dxos/schema@0.14.0
  - @dxos/types@0.14.0
  - @dxos/ui-editor@0.14.0
  - @dxos/graph@0.14.0
  - @dxos/mcp-client@0.14.0
  - @dxos/edge-client@0.14.0
  - @dxos/config@0.14.0
  - @dxos/ui@0.14.0
  - @dxos/halo-react@0.14.0
  - @dxos/async@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/react-hooks@0.14.0
  - @dxos/react-list@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Minor Changes

- cef0fed: A submitted chat prompt shows in the thread at once, before it is persisted, and carries messenger-style delivery ticks (sent, delivered, read) until the agent takes it up; a prompt that fails to send is marked so in place and can be removed. Queued prompts now render in the thread itself, so `Chat.Queue` and `ChatQueueList` are removed. `AiChatProcessor` gains `send`, `removePrompt`, an `outbox` atom and a `thread` atom that projects the feed, the streaming turn and the outbox into one list of rows; `AiChatProcessorState` exposes `thread` in place of `messages`.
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

- 596728d: `Process.Manager` (`Process.ManagerService`) replaces `Process.Monitor`: it keeps the process-tree reads and trace stream that span local and remote runtimes, and adds `spawn` and `handles` verbs that take a `Process.Location`, so a caller no longer holds the local and remote managers separately. `Process.isTerminal` and `Process.isExited` replace hand-written checks of terminal process states.

  Breaking: `Process.Monitor`, `Process.MonitorFilter` and `Process.ProcessMonitorService` are removed (use `Process.Manager`, `Process.Filter`, `Process.ManagerService`); `ProcessManager.Handle`, `Status`, `SpawnOptions` and `ListOptions` move to `Process`; `ProcessMonitor.layer` is now `UnifiedProcessManager.layer`; the local manager exposes `processTreeAtom` and `subscribeToTraceMessages` directly instead of `monitor`; the `Capabilities.ProcessMonitor` capability is now `Capabilities.ProcessManager`; and `AgentService.layer` requires `Process.ManagerService` instead of both process managers.

### Patch Changes

- cb1e218: Cut the wait between submitting a chat prompt and the model request by 22–39% and between agent turns by 40–48%, and add `markWork`, `dxos:`-prefixed User Timing marks that a perf harness joins across realms over CDP and DevTools shows on its Timings track, with `ai.request` / `ai.response` marked around every `@dxos/ai` model call.
- 0347f09: Plugin state no longer shares a localStorage key with plugin settings, so changing a setting no longer wipes state on the next reload, and saving state no longer wipes settings. Assistant keeps each object's current chat, Maps keeps the globe/map choice and API keys, and the telemetry toggle stays off after an opt-out. State moves to `<plugin id>.state`; the old values are not migrated.
- Updated dependencies [ecd099a]
- Updated dependencies [bbe9f18]
- Updated dependencies [d2a6aad]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [44b7b80]
- Updated dependencies [bb2b672]
- Updated dependencies [c6922ce]
- Updated dependencies [cef0fed]
- Updated dependencies [cb1e218]
- Updated dependencies [4b50966]
- Updated dependencies [1ef899b]
- Updated dependencies [cbba318]
- Updated dependencies [94b63cd]
- Updated dependencies [1b2e9f3]
- Updated dependencies [5a27d5c]
- Updated dependencies [32f32a0]
- Updated dependencies [dc16fdd]
- Updated dependencies [66727e3]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [9833b46]
- Updated dependencies [5e95c71]
- Updated dependencies [5e1f127]
- Updated dependencies [68dc875]
- Updated dependencies [2e96a73]
- Updated dependencies [fe08304]
- Updated dependencies [ab1bddf]
- Updated dependencies [ec9f207]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [eb14798]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [69a4a85]
- Updated dependencies [c7cc480]
- Updated dependencies [7d222fc]
- Updated dependencies [8980a93]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [ff92c50]
- Updated dependencies [3e73e53]
- Updated dependencies [7a177b9]
- Updated dependencies [9ab98cd]
- Updated dependencies [8fc641a]
- Updated dependencies [38e2ddb]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [0ee5ecf]
- Updated dependencies [596728d]
- Updated dependencies [64f1a7a]
- Updated dependencies [7715216]
- Updated dependencies [1b37aa8]
- Updated dependencies [1737cad]
- Updated dependencies [321c99f]
- Updated dependencies [3d05b7f]
- Updated dependencies [a999417]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [6ea9d4d]
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [fcbb5c4]
- Updated dependencies [a449958]
- Updated dependencies [49731e1]
- Updated dependencies [8412f8b]
  - @dxos/react-ui-menu@0.13.0
  - @dxos/compute@0.13.0
  - @dxos/react-ui@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/react-ui-form@0.13.0
  - @dxos/ai@0.13.0
  - @dxos/react-ui-assistant@0.13.0
  - @dxos/util@0.13.0
  - @dxos/react-ui-feed@0.13.0
  - @dxos/agent-runtime@0.13.0
  - @dxos/types@0.13.0
  - @dxos/plugin-space@0.13.0
  - @dxos/plugin-markdown@0.13.0
  - @dxos/plugin-deck@0.13.0
  - @dxos/devtools@0.13.0
  - @dxos/edge-client@0.13.0
  - @dxos/ui-editor@0.13.0
  - @dxos/app-toolkit@0.13.0
  - @dxos/client@0.13.0
  - @dxos/plugin-client@0.13.0
  - @dxos/plugin-tasks@0.13.0
  - @dxos/app-framework@0.13.0
  - @dxos/assistant@0.13.0
  - @dxos/compute-runtime@0.13.0
  - @dxos/react-ui-attention@0.13.0
  - @dxos/echo-client@0.13.0
  - @dxos/plugin-routine@0.13.0
  - @dxos/plugin-transcription@0.13.0
  - @dxos/react-ui-task@0.13.0
  - @dxos/react-ui-trace@0.13.0
  - @dxos/assistant-toolkit@0.13.0
  - @dxos/conductor@0.13.0
  - @dxos/plugin-attention@0.13.0
  - @dxos/plugin-connector@0.13.0
  - @dxos/plugin-graph@0.13.0
  - @dxos/plugin-registry@0.13.0
  - @dxos/plugin-status-bar@0.13.0
  - @dxos/app-graph@0.13.0
  - @dxos/react-client@0.13.0
  - @dxos/react-ui-chat@0.13.0
  - @dxos/react-ui-components@0.13.0
  - @dxos/react-ui-experimental@0.13.0
  - @dxos/react-ui-list@0.13.0
  - @dxos/react-ui-search@0.13.0
  - @dxos/react-ui-transcription@0.13.0
  - @dxos/link@0.13.0
  - @dxos/echo-react@0.13.0
  - @dxos/schema@0.13.0
  - @dxos/mcp-client@0.13.0
  - @dxos/async@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/graph@0.13.0
  - @dxos/log@0.13.0
  - @dxos/config@0.13.0
  - @dxos/react-hooks@0.13.0
  - @dxos/react-list@0.13.0
  - @dxos/halo-react@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/ui@0.13.0
  - @dxos/ui-theme@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Minor Changes

- 375de88: The chat activity line now stays up for as long as the agent has something to report, instead of vanishing at the first streamed token — an agentic turn streams a little and then calls tools for a long time, where a cleared line reads as a finished request.

  `@dxos/assistant` adds three stages to `RequestPhase`: `sleeping`, which the agent emits when a turn ends with only a pending alarm keeping the process resident (without it the line keeps naming the stage that turn ended in); `calling-tool`, emitted before each tool call with the tool's name in `detail`, and `generating`, which the client derives from the arriving blocks — a trace write from inside the streaming pipeline adds a yield between parsing a block and submitting it, which is observable in what that turn's tools then see.

  `@dxos/plugin-assistant` moves `AiChatProcessor.activity` to `generating` on each streamed block rather than clearing it, and keeps it set until the turn settles, is cancelled, or fails. `Chat.Activity` renders the tool name as part of the sentence ("Calling tool search"), and — once a turn has settled or the agent reports `sleeping` — counts down to the self-wake ("Waking up in 25 seconds") from the chat's earliest pending alarm, ignoring a wake time already in the past. Any other running phase supersedes that line.

- 2cad6c0: The chat now says what a request is doing while the reader waits for the first token, instead of showing an unexplained pause.

  `@dxos/assistant` adds an ephemeral `RequestPhase` trace event (`assistant.requestPhase`) carrying the setup stage a turn has reached — `preparing`, `loading-history`, `summarizing`, `connecting-mcp`, `building-toolkit`, `encoding-prompt`, `contacting-provider` — plus a 1-based `attempt` so a request the provider makes us re-issue reads as a retry rather than a stall, and a free-form `detail` (the MCP server count, today). Emit one with `emitRequestPhase(phase, opts)`; it rides the existing ephemeral trace channel alongside `PartialBlock`, so it never reaches the durable feed. The `connecting-mcp` phase is skipped entirely when there are no servers, so a no-op stage never misreports where the wait is.

  `@dxos/plugin-assistant` exposes the latest phase on `AiChatProcessor.activity` and renders it as `Chat.Activity`, a line between the thread and the composer. It clears as soon as content streams in — the reply is the better progress report — and on the request settling, being cancelled, or failing. Mounted in the chat article, the chat dialog, and the assistant story chat.

- cd205fb: Add a `TurnProducer` seam to the agent process so an alternative engine can produce conversation turns: `AgentServiceOptions.makeTurnProducer` injects the producer (defaulting to the built-in `AiSession`), and the new `AssistantCapabilities.AgentTurnProducer` capability lets a plugin contribute one.
- b7d66c8: The `Chat` schema is no longer re-exported from the `@dxos/plugin-assistant/Assistant` namespace; import it from `@dxos/assistant-toolkit` instead. Plugin and UI packages also widen their `@dxos/react-ui` and `@dxos/ui-theme` peer-dependency ranges from an exact workspace pin to `workspace:^`, so consumers are no longer forced onto a single matching version.
- 09c1f56: Code mode for agent turns is now opt-in through the assistant's `codeMode` setting, off by default. The host supplies the engine through the new `codeModeTurnProducer` plugin option. A process picks its turn engine when it spawns, so toggling the setting affects agents started afterwards. A contributed `AgentTurnProducer` still takes precedence.

  Tool calls whose input or result is a record of long or multi-line strings, such as a code-mode `eval`'s `code` and `output`, now render as text rather than truncated single-line JSON.

- b8762ef: Chat context binding is now contributed through the `SubjectContext` capability: a chat opened against an object binds whatever every applicable provider derives from it, rather than a hardcoded set of cases. Project chats are ordinary companion chats — `ProjectOperation.CreateChat` is removed, and a project's instructions and skills reach its chat through a contributed provider. Adds `Skill.resolveAnnotatedSkills`, which resolves a type's declared skills across the registry and the space with a space copy (a fork) winning.
- f3f55a8: `Chat` holds its tasks directly: `taskSet: Ref<TaskSet>` is replaced by `tasks: Ref<Task>[]`. The type version goes `0.1.0` → `0.2.0` to mark the breaking field change; there is no data migration. The chat's `tasks` array is the membership-and-order record, exactly the shape `TaskSet.tasks` has, and `SetParent` on the field makes every task a child of the conversation that produced it.

  What this removes: the lazy task-set dance. `Chat.ensureTaskSet` / `ensureTaskSetSync` / `peekTaskSetRef` are gone, and with them the create-then-link race a conversation's first recorded task used to run. `Chat.addTask` / `Chat.deleteTask` are the shared write primitives (mirroring `TaskSet.addTask` / `deleteTask`), and `Chat.resolveTasks` is the non-Effect twin of `Chat.loadTasks`. `Chat.TaskList` reads `chat.tasks` directly, which closes its parent-walk TODO.

  Behaviour change: a project chat's checklist is now its own rather than the owning project's `TaskSet`, so a project's chats no longer share one ledger and delegated tasks no longer appear in the project's task list. `Project.taskSet` is unchanged and remains the project's durable ledger, written by the project verbs.

  **`@dxos/types` — the derived task views move from `TaskSet` to `Task`.** They always took a plain `readonly Task[]` and never touched a `TaskSet`; they lived in that module only because a task set used to be the sole container. With `Chat` as a second container the misplacement forced consumers to import a type they do not use, so `refEntityId`, `dedupeById`, `parentTaskId`, `orderTasks`, `rootTasks`, `subTasks`, `isTaskReady`, `effectiveMilestoneId(s)`, `tasksForMilestone`, `backlogTasks`, `milestoneProgress`, `collectSubtree` and `Progress` are now `Task.*`, joined by a new `Task.subtree` (every task transitively under one within a list — the synchronous counterpart of `collectSubtree`, cycle-safe, and what a delete has to sweep out of a membership array). `TaskSet` keeps what takes a task set: the schema, `make`, `instanceOf`, `addTask`, `deleteTask`, `resolveTasks`, `resolveMilestones`, and the membership and ordering helpers (`findTaskSet`, `addTaskToSet`, `removeTasksFromSet`, `reorder`, `resolveParentTask`, `applyParentTask`, …).

  Call sites update mechanically (`TaskSet.rootTasks` → `Task.rootTasks`, `TaskSet.refEntityId` → `Task.refEntityId`, and so on). `react-ui-task` and `plugin-tasks` follow the rename; `assistant-toolkit` and `plugin-assistant` now reference `TaskSet` nowhere at all.

- 4521dec: Every new chat now carries the planning skill, so a conversation can read and update the durable task checklist it already holds rather than answering task questions from nothing. `SetSessionCredentials` and `RevokeSessionCredentials` are replaced by a single `UpdateSessionCredentials` operation whose `refresh` mode re-reads every credential a running session already holds, so a rotated OAuth token no longer needs the session restarted — the two removed operations were also invisible to the model, since a `Schema.NonEmptyArray` input serialized to a JSON-schema keyword the tool resolver could not project. In the thread, a system-generated turn renders in its own framed panel again instead of as the model's own prose, and status and reasoning blocks fold into the tool run they narrate — including a run that never reaches a call — so a turn spent only narrating reads as one row rather than a widget per block.
- 88e3ebd: Add DeepSeek as a model provider served through EDGE.

  `Model.all` gains `deepseek-v4-flash` and `deepseek-v4-pro` under the edge provider. Because the
  edge provider now fronts more than one upstream, each resolver claims its own models by the
  developer authority in the id (`Model.developer`), so `AnthropicResolver` and the new
  `DeepSeekResolver` never serve each other's entries and the catalog entry needs no extra marker.

  DeepSeek speaks the OpenAI-compatible chat-completions dialect, so it reuses
  `ChatCompletionsAdapter` — which now understands `reasoning_content`, can request streamed usage
  via `stream_options.include_usage`, and accepts per-model request-body fields
  (`RequestOptions.body`) so the resolver can send DeepSeek's `thinking` parameter. V4 serves thinking
  and non-thinking mode from one model name, and thinking is on by default, so an explicit opt-out is
  sent when `thinking: false` is requested.

  Streamed responses now emit the `finish` part exactly once, after the source drains, carrying the
  last usage reported. Previously an OpenAI-format stream emitted a second, usage-less `finish` for
  the `data: [DONE]` sentinel that follows the `finish_reason` chunk, and usage arriving in a trailing
  `choices: []` chunk (as OpenAI itself reports it) was dropped.

  `EdgeHttpClient.anthropicAiRequest` is now `aiRequest(service, request)`, routing to
  `/ai/generate/<service>`; `EdgeAiHttpClient.layer` takes the service it should target. That request
  now uses `redirect: 'error'`, since its headers carry the EDGE credential and any BYOK key.

  `plugin-deepseek`'s `RunHarness` tool description named `deepseek-chat`, discontinued on
  2026-07-24; it now names the V4 ids. That string is read by a model choosing a value, so the stale
  example would have produced an id the provider rejects.

- 7d000b9: Added `Filter.hasParent(boolean)` for selecting objects by parent presence (indexed, reactive to `Obj.setParent`). Breaking: the `Chat.CompanionTo` relation is removed — companion and agent chats are now linked to their subject by the ECHO parent edge (`Obj.setParent`), and the standalone-chats query selects unparented chats directly.

  Companion chats are linked via `Chat.CompanionChatAnnotation` (refs stored on the subject object) plus the parent edge — `Chat.linkCompanion`; `Obj.setParent` now warns when the parent holds no ref to the child (to become an invariant). The `Err` module is renamed to `Error` (`@dxos/echo/Error`).

- 8c20ee2: The session gantt now separates a run's events by task.

  Both tools that move a task's status — the planning tool's `update-tasks` and `plugin-tasks`' `UpdateTask` — write a new `task.statusChanged` trace event. Nothing else in a trace says which task an agent was working on, so `buildSessionTimeline` reads those events to cut a session into one segment per task: the task lane gets a span of its own, nodes where it started and finished, and every marker inside the segment is attributed to it rather than piling onto the session bar.

  Only tasks on the session's own checklist take part in the cut, and a task that is only ever closed — delegation marks everything it hands over `started` before the agent's first turn — is cut from the previous boundary, but only on the transition out of `started`: a task merely dismissed claims nothing, and a second close (`review` → `done`) mints no segment overlapping the task then active. A delegated task is drawn as the child session that worked it, so its segment is dropped rather than moved onto a bar whose span does not contain those markers.

  The project's pipeline chart also draws its own lane names and per-lane totals: a ledger row is several lines tall and a chart row is one, so nothing lined up between them.

- 983fe1d: Removed the Agent Wizard skill. `AgentWizardSkill`, `AgentWizardHandlers` and `AgentWizardOperations` are gone from `@dxos/assistant-toolkit`, and the skill is no longer contributed or bound into new chats by `@dxos/plugin-assistant`.

  Its wizard-only tools (`org.dxos.operation.assistantToolkit.createAgent`, `org.dxos.operation.assistantToolkit.getAgentRules`) are removed with it — agent creation is now a UI action. `SyncAutomation` (`org.dxos.operation.assistantToolkit.syncTriggers`) is unchanged and keeps its key, but now lives in the agent skill: reach it via `AgentSkillOperations.SyncAutomation` and register `AgentSkillHandlers`.

- 3ea8217: Questions an agent asks about a task now live in the task's history instead of in a separate
  `Question` object, which is removed. `Task.HistoryEntry` is a union keyed on `event` — `created`,
  `updated`, `question` and `answer`. Question and answer entries carry an `id`, so an answer names the question
  it answers by `questionId`; a change entry's `id` is optional, so history logged before ids still loads. `Task.ask`, `Task.answer`, `Task.getQuestions` and
  `Task.getPendingQuestions` read and write the exchange.

  `TaskList` renders each task's questions under its title (`showQuestions`, on by default) and answers
  them through `onQuestionAnswer`; the new `TaskQuestion` component draws one question. `AnswerQuestion`
  now takes the task and the question entry's id.

  `TaskOperation.AskQuestion` files a question on a task by its ref and blocks the task, with no chat
  needed, and the project skill lists it, so MCP clients get it as `tasks-ask-question` along with
  instructions on asking and reading the answer back. `TaskOperation.AnswerQuestion` records an
  answer; the task set view answers through it.

### Patch Changes

- 4025ffe: Agent process state now lives in the session feed: queued prompts are Messages carrying a queued annotation, alarms are a new `Alarm` feed record (several may be pending at once), and both are managed with regular feed CRUD. A queue entry is marked consumed only after the turn it drove, so an interrupted turn is redelivered rather than lost. `SessionLoader` is renamed `SessionStore` and gains the read/write surface (`loadState`, `loadPending`, `enqueueMessage`, `ack`, `setAlarm`, `cancelAlarm`). The chat UI surfaces both: queued prompts stack above the composer and are cancellable, the next alarm shows in the status pill, and submitting during a running turn queues behind it instead of being dropped. Breaking: `SessionLoader` no longer exists, and the set-alarm operation no longer replaces the previous alarm.
- a1a22ee: Fix EDGE-configured hosts silently never using their edge client for invitation admission and agent creation, resync stale profile fields when an identity changes elsewhere, subscribe to previously-unwatched ECHO fields across several article surfaces, and replace several hand-rolled list/wrapper divs with the shared Listbox/Flex/Grid primitives.

  **Breaking:** several published namespace exports were renamed for consistency with the
  `import-as-namespace` convention (the `Foo`-prefix on a member of a `Foo` namespace was redundant).
  Pre-1.0, these ride a minor rather than a major:

  - `@dxos/assistant-toolkit`: `Memory` (was a namespace wrapping a `Memory` class; the root export is
    now the class itself)
  - `@dxos/compute`: `Trace.TraceWriter` → `Trace.Writer`
  - `@dxos/compute-runtime`: `ProcessManager.ProcessManagerImpl` → `ProcessManager.Impl`,
    `ProcessHandle.ProcessHandleImpl` → `ProcessHandle.Impl`
  - `@dxos/ai`: `ScriptedLanguageModel.scriptedLanguageModelLayer` → `ScriptedLanguageModel.layer`
  - `@dxos/sql-sqlite`: `OpfsWorker.OpfsWorkerConfig` → `OpfsWorker.Config`

  Consumers pinning these packages (e.g. `dxos/edge` via `pkg.pr.new`) need to update to the new names.

- 8363f12: Fix AI chat requests failing with `AiModelNotAvailableError`: the edge, local and bundled-sidecar model resolvers activated after the AI service had already snapshotted its resolver list. Ollama is now sent tool call arguments as an object, so the turn following a tool call is no longer rejected with HTTP 400. A model the configured provider does not serve is named in the chat's failure toast rather than reported as an unexpected error, and `@dxos/react-ui`'s translations are registered at startup so its primitives no longer render raw keys.
- cd6f37f: Chat now re-attaches to an agent that is still working when the view is remounted (e.g. navigating to another page mid-turn), so the running indicator and streamed output are no longer lost.
- 4a1f77e: A chat plank or companion now renders its toolbar and prompt straight away, before its chat is provisioned or its assistant session has opened. The prompt accepts text right away and holds it until the chat is ready; the context and options controls start disabled and enable once the session opens.
- a1075de: Assistant chat UI fixes. The outline rail lists one tick per prompt again — tool results travel back as user-role messages carrying a synthetic text block, so filtering on the role alone added a tick per tool call, titled from raw `<result>` markup, and cut each turn's range short at its first tool call. The thread gains a floating scroll-to-bottom button, which `useFollow` supports by publishing `atEnd` as state and `MessageList.Viewport` by taking an `overlay` slot. Suggestion chips are capped by the column they render in rather than the viewport, and are spaced by their own padding rather than a separator character that wrapped onto the next row. The chat options Skills and Objects lists sit flush to the popover edge, via ScrollArea knobs `SearchList.Viewport` now forwards. XML-tag widgets force a bounded parse on their first decoration build, so a remounted feed row does not show raw markup while the background parser catches up. A multi-step turn now renders as one tool panel rather than a card per call: the thread's projection folds each run of tool-only messages into one message (the runtime delivers one block per message), and the panel shows a row per call — naming the call in flight while the turn is live, then counting the run once it settles.
- 9fe88c8: Fixed two errors when opening the assistant companion: a momentary "Cannot read properties of null" flash while the chat was being provisioned (the companion now renders blank until it exists), and a "RovingFocusGroupItem must be used within RovingFocusGroup" crash when another plugin contributed a plain toolbar action to the prompt (the contributed items now render inside a toolbar context).
- 6b0153a: A companion chat no longer takes keyboard focus when it mounts, so typing in the document it sits beside stays in that document. `ChatPrompt` takes an `autoFocus` prop, on by default.
- b83d607: Chats that have not picked a model now default to Claude Sonnet 5 instead of the first catalog entry (Opus 5). Space-home starter prompts skip the model until a space has five recent objects, and reuse cached prompts while the set of recent objects is unchanged (up to a week), regenerating at most hourly otherwise.
- 15f952c: The chat's activity line ("Assembling tools", "Contacting inference provider", …) now sits above the counters pill rather than below it, so the sentence reads as a caption over the elapsed/token numbers. Both lines are composed by a new `Chat.StatusStack`.
- b47fd84: A prompt in the assistant thread wears the reader's identity hue on its edge; clicking the selected commit in a `Timeline` clears the selection; the trace panel is an accordion of Processes, Trace and Details sections; the chat article's padding tightens and a task mnemonic copies with an `@` prefix.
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

- 51c7e91: Fix live sub-agent delegation: the `completeJob` tool schema is now sent to the provider verbatim (the structured-output transformer produced empty subschemas the Anthropic API rejects), and delegation failures post a concise message instead of a stack trace. Breaking: `Chat.outline` is replaced by `Chat.taskSet` — the conversation's working surface is a durable `TaskSet` (planning and delegation write `Task` objects; standalone chats delegate into their own set); the `Task.Status` literal `in-progress` is renamed `started` (named `Task.Priority`/`Task.Status` schemas are now exported); and `TaskList.Root` gains a `showGroupLabels` prop.
- abf082c: `Chat.Toolbar` takes an optional `switcher` naming the chats its history menu lists and what picking one does. The menu previously listed the companion chats of `companionTo` and switched the companion, with no way to scope it to anything else; omitting the prop keeps exactly that behaviour, so companion chats are unchanged.
- 45e7e4a: The `codeModeTurnProducer` plugin option is now a factory that receives the app's capability manager, so a host can build its code-mode sandbox from app services such as the client. Composer uses this to run code mode in a Web Worker on its own ECHO client instead of in the page; an operation the model's code invokes there receives the model's own objects, not JSON copies of them.
- 2fd4095: Compact the trace panel's process rows and label an agent row with the name of the chat it is serving.
- c507cf0: The assistant can offer to load a plugin by URL. Once it has built and served a plugin, it emits a `plugin-url-prompt` showing the manifest URL, and the plugin loads and enables when the user clicks **Load plugin** (the new `RegistryOperation.LoadPlugin` in `@dxos/plugin-registry`, which the Load Plugin dialog now uses too). The agent never gets a tool that loads code itself.

  A new sample space, Composer Plugin, sets this up as a project: four tasks that take a chat from an empty folder to a TypeScript plugin with its own sidebar page, built with `tsc` and `vite build` on the machine serving Composer and offered back through that prompt. The project binds the Computer skill, so it runs against a local Composer served by `vite preview`.

  Also fixed:

  - Choosing a chat from the companion's Chat History now shows that chat.
  - `composerPlugin` (`@dxos/app-framework/vite-plugin`) reads `dx.config.ts` from the Vite root, so `vite build <dir>` emits `manifest.json`.
  - The Load Plugin dialog shows why an import failed, e.g. `Invalid DXN` for a hyphenated plugin key.

- b63506b: `SessionConfig` (`@dxos/ai`) describes how an AI session runs — for now its model. **Breaking:** `Chat.model` (a ref whose URI was the model DXN) is replaced by `Chat.session: SessionConfig`, and `AgentService.Conversation.model` by `Conversation.session`; a model stored on an existing chat is not carried over, so that chat starts on the default once. `Project.session` sets the default for the sessions a project starts: a chat it creates, or one it delegates tasks to, is seeded from it (`Chat.seedSession`), and a model later picked in the chat stays the chat's own.

  `Tree` takes `indentGuides`, a vertical line down each open branch's children under the branch's chevron; a windowed tree draws it as per-row segments. The task list always shows them. **Changed geometry:** every tree indents each level by one block (`TREE_BLOCK`, 1.5rem — the icon plus a compact `IconButton`'s padding), which is also the width of the chevron column and the icon cell, so a child's chevron is centred under its parent's icon (previously an 8px step). A windowed tree now animates disclosure: opened rows fade in, and a close conceals the children before the branch collapses. A branch's count badge centres its number.

  The debug console's `report` command sends the title as the issue body when `--body` is omitted. `SystemIconButton.Clipboard` keeps a visible label through a copy, so a chip naming what it copies no longer changes size. A task's mnemonic chip renders in the monospace face, and a file card fits its image inside the card by default. Registry plugin cards carry a shadow, and the neutral surface (neutral tags, callouts, badges) is lighter in light mode.

- 17c714e: Desktop app fixes found by driving it end to end: a missing Ollama launcher no longer fails every model resolver
  (the assistant answered nothing where Ollama is not bundled); plugin switches are no longer read-only for the whole
  first session (settings sync now starts once the first identity exists, and identity setup keeps the settings object
  it already named); the inline plugin load prompt no longer grows past the chat to fit a long URL. Local sandboxes
  gain Publish Files, which serves a sandbox directory to the app so a plugin built there can be loaded by URL.
- 81b5eb2: Inline chat prompts now report their completed flow back to the agent as a synthetic turn, so the conversation resumes instead of stalling on a click the agent cannot observe: connecting a service reports the connector and the new credential's URI once it is in the space, and enabling a plugin reports the plugin.
- 9477170: Stop a queued prompt appearing in both the queue and the transcript while the agent's turn runs.
- 7c426d4: Present operations that yield via `Operation.runAgain()` (`RunAgainError`) as a distinct "incomplete" state in the trace graph and routine run list, rather than a hard error, since the run will be re-invoked. The `operation.end` trace event now carries the failing error's `errorCode` so consumers can distinguish a run-again yield from a genuine failure.
- 5959b41: The project pipeline chart no longer burns CPU while it is closed.

  `ProjectArticle` mounted `ProjectPipeline` unconditionally inside the splitter's end panel and let `showPipeline` collapse it visually, so the chart kept rebuilding its whole timeline from the space's trace feed with nothing on screen. It is now mounted only while shown.

  `useSessionTimeline` additionally debounces the trace feed by 500ms, matching the debounce already applied to the process tree. `buildSessionTimeline` is not incremental — it re-flattens the full message history on every emission — and the feed emits per message, far faster than a reader can read. `useTraceMessages` takes the interval as a new optional `debounce` option; callers that omit it (such as `TracePanel`) are unchanged.

  `RtcTransportProxy` also no longer logs whole bridge events. A data event carries the packet as a `Uint8Array`, which the logger serialises as one JSON key per byte — 20MB across a few minutes of an idle session. It now logs the event's case and the payload's byte length.

  `SpaceProxy` no longer re-applies an unchanged automerge root. The host re-sends the space several times a second as its feeds advance, and the root is the same in nearly all of those updates; the redundant ones were walked down into the database only to be discarded there.

- 256f286: Projects gain a lifecycle `status` field (`active | paused | blocked | ended`), surfaced through the MCP-projected verbs, and plugin-projects ships a project-management skill for external agents — including the `/codeProject setup` flow that binds a repo to an existing space. The skill's key segment is `codeProject` because the segment doubles as the projected MCP prompt name and plain `project` belongs to assistant-toolkit's own skill.

  `toEffectSchema` recognizes ECHO's reference sentinel before the generic `type: 'object'` branch, so a reference node widened with structural keywords (as a wire boundary may do for schema-unaware consumers) decodes as a reference instead of a plain struct. Serialization is unchanged — persisted schemas stay byte-identical to previous releases.

  Worker (`workerd`) bundles no longer pull in React. Wrangler resolves `workerd, worker, browser` and never `node`, so a `#capabilities` map offering only `node` and `default` handed workers the browser barrel and its React surfaces. Every plugin with a headless entry now resolves a server-safe barrel under a `workerd` condition, and the `check-module-structure` guards trace with `workerd,worker` — the conditions a worker actually resolves — so a reintroduced leak fails the check instead of passing against a build that is never shipped.

- 58b59d7: `Form.FieldSet` actions sit at the end of the heading row instead of overlapping the first field, and the Assistant, Debug, Script and Spaces settings panels now show the synced/local scope toggle.
- e3d7a8c: Reading a task now works the way reading a message does: a row in a project's ledger opens the task beside the list rather than navigating over it.

  `useDetailNavigation` in `@dxos/app-toolkit/ui` is that gesture, stated once — it publishes the row as the list's selection, then shows the detail in a companion where the host contributes one and the viewport has room, as a plank at the host's deck level otherwise, and always in a plank of its own for a meta-click. The project ledger, the mailbox and the calendar share it; the project and the mailbox each gain a companion for it to fill, and `Calendar` declares the `calendar → event` chain its plank form needs. A `Task` article renders the detail, built from the list's own editor so a task reads and edits the same way wherever it is opened, and it shows the task's activity log under its description.

  Task lists also filter from a query editor in their toolbar — free text over title and description, `#tag` over the task's tags, and typed terms like `status:started` — in the standalone article and in the section a project embeds, which had no filter at all. A query that does not parse matches nothing rather than everything.

  Smaller fixes that travelled with it: a tree row keyboard focus lands on is painted with the current-item background rather than ringed; focus-following no longer selects on a meta-click, which opened a second plank; and restoring an editor's recorded scroll position is skipped for an editor that does not scroll itself, which was pulling its host form down by the editor's offset on every mount.

- 631df48: A task's ID chip copies the task's full `echo://<space>/<id>` URI rather than `@mnemonic`, so the copied reference resolves wherever it is pasted; in the task list it reads the space from the live task rather than the row's snapshot.

  The terminal prints JSON — an object, or a string holding a JSON object or array — indented and highlighted, with keys, strings, numbers, booleans and null colored through the theme's ANSI palette.

  The terminal leaves a blank line after a command's output, and selected text is readable: the selection took a color token that does not exist, which resolved to the text color.

  The task list's filter button is filled and accented whenever anything narrows the list — a typed query as well as hidden statuses — so a filtered list is recognisable at a glance.

  In the task list a task's tags and artifacts sit on a line of their own under the title and above the description, instead of sharing the title line; the assignee stays right-aligned on the title line. `TaskTags` takes `assignee={false}` for a host that places the assignee itself.

  A task row's menu offers **Add sub-task**, which files an untitled task under that row, expands the row if it was collapsed, and opens the new task. A task editor focuses its title when the task has none, so the new task is named where it opens; an untitled row shows an "Untitled" placeholder.

  An answered question appears in the task's activity as one entry, the question with its answer, dated when it was answered; open questions stay in the article's Questions section, where each option is an item of its own. `TaskHistory` no longer takes `onAnswer`, and `TaskQuestion` no longer takes `date`.

  The task list's create pane takes files dropped or pasted on it (`TaskList.Editor` `acceptFiles`), holding them as chips until the task is created and then handing them to `onTaskCreate` with the draft. `onTaskCreate` may report a `TaskCreateResult`: `error` keeps the whole draft (a refused create no longer clears what was typed), `rejectedFiles` stay on the pane to retry, and a create that lands late clears only fields still holding what was sent; the task set article offers it only where a plugin can store files, and attaches them to the new task.

  In a hierarchical task list `Tab` indents the focused task under its previous sibling and `Shift+Tab` outdents it to follow its parent, alongside the existing `Shift+Arrow` moves; `Tab` is left to move focus when there is nothing to indent under or focus is on a control inside the row.

  The task set's filter — the query text and the statuses shown — is kept per device and per set (`TaskSetView.aspect`, the view-state `local` backend), so it survives navigating away and reloading.

  A tree row keeps focus after a key the consumer handles on it (e.g. a restructuring `Shift+Arrow` or `Tab` in the task list), so consecutive moves work without refocusing the row.

  `.dx-tag` no longer carries a margin, so chips are spaced only by their container's `gap` and tags and tag-styled buttons line up evenly; containers that relied on the margin (select cells in the grid, chat references, plugin list tags, devtools tree, card rows) now own a gap, and tags inline in CodeMirror text and the transcript gutter keep a local `mx-0.5`.

  Which branches of a task set's list are open is kept per device and per set, as a task id → open map on `TaskSetView.aspect`, so a collapsed branch stays collapsed across navigation; a task absent from the map is open, as before.

- 12bf248: The trace panel mounts only while it is the selected sidebar companion, so a session that never opens it no longer loads the space's whole trace history. Production builds no longer subscribe to the full trace for the dev-only `dxosDumpTrace` console hatch.
- f112c37: New `@dxos/react-ui-trace`: the `Timeline` commit graph and `Gantt` (moved from `@dxos/react-ui-components`), the `ProcessTree`, a presentational `TracePanel`, and the pure builders behind them — `buildExecutionGraph` (span tree → commits) and `buildSessionTimeline` (sessions, tasks and sub-agents on a time axis, now over a `Session` input rather than a `Chat`). The agent trace events (`AgentRequestBegin/End`, `CompleteBlock`, `PartialBlock`, `DelegationSpawned`, `RequestPhase`, `McpServerError`) move from `@dxos/assistant` to `@dxos/compute` `Trace`, and `Process.isHarnessHost` identifies a conversation's agent process by its annotation, so the package depends on the compute layer only. `@dxos/react-ui-components` no longer depends on `@dxos/assistant`; the message-based `useExecutionGraph` hook is gone (its two consumers inline it). `@dxos/plugin-assistant` keeps the app-bound `TracePanel` container and `useSessionTimeline`, whose lanes now carry `sessionId` instead of `chatId`.

  TracePanel: processes are multi-selectable (click selects one, meta-click toggles; selection kept in view state) and the trace narrows to the selected processes and their children; each trace line shows a `HH:mm:ss` timestamp. `Tree` gains a `multiple` selection mode where a plain click selects a row alone and a meta-click toggles it (`onSelect` reports `meta`), and `createStaticTreeModel` an `isCurrent` seed. `Accordion.Root` gains `rounded`.

- Updated dependencies [a92ea18]
- Updated dependencies [0280a6a]
- Updated dependencies [375de88]
- Updated dependencies [9477170]
- Updated dependencies [0c6c186]
- Updated dependencies [86d1482]
- Updated dependencies [4025ffe]
- Updated dependencies [62d755f]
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
- Updated dependencies [6a457ac]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [96f94c2]
- Updated dependencies [c95def4]
- Updated dependencies [9477170]
- Updated dependencies [09c1f56]
- Updated dependencies [b83d607]
- Updated dependencies [b47fd84]
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [f4e481a]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [c020513]
- Updated dependencies [592b00e]
- Updated dependencies [ab734ba]
- Updated dependencies [f48689d]
- Updated dependencies [f82c78f]
- Updated dependencies [1a8043c]
- Updated dependencies [6d52561]
- Updated dependencies [520c34f]
- Updated dependencies [28b7621]
- Updated dependencies [9714c75]
- Updated dependencies [3b78bb6]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [5df602e]
- Updated dependencies [63fc847]
- Updated dependencies [4a0b78b]
- Updated dependencies [2d58ea5]
- Updated dependencies [212361b]
- Updated dependencies [eac44e9]
- Updated dependencies [34a8433]
- Updated dependencies [bd6ba8e]
- Updated dependencies [0fe00c5]
- Updated dependencies [28ad891]
- Updated dependencies [7560ca7]
- Updated dependencies [b8762ef]
- Updated dependencies [f3f55a8]
- Updated dependencies [51c7e91]
- Updated dependencies [4521dec]
- Updated dependencies [b2d5bb2]
- Updated dependencies [3aa3d63]
- Updated dependencies [85ad256]
- Updated dependencies [2d4107f]
- Updated dependencies [c56ba34]
- Updated dependencies [ea4093c]
- Updated dependencies [069e8ed]
- Updated dependencies [7becabf]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [b4c7782]
- Updated dependencies [fee7666]
- Updated dependencies [fd23a8b]
- Updated dependencies [577b434]
- Updated dependencies [7d04444]
- Updated dependencies [5262408]
- Updated dependencies [194b1d3]
- Updated dependencies [d194929]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [557e243]
- Updated dependencies [864cd0d]
- Updated dependencies [b4a84e6]
- Updated dependencies [49aee6c]
- Updated dependencies [ea11703]
- Updated dependencies [042fcd3]
- Updated dependencies [cff33b7]
- Updated dependencies [5305365]
- Updated dependencies [c01fef6]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [9a36b1e]
- Updated dependencies [5dc2419]
- Updated dependencies [a09e18e]
- Updated dependencies [5d2ee16]
- Updated dependencies [34f7d92]
- Updated dependencies [a3d45c4]
- Updated dependencies [938bd20]
- Updated dependencies [8a77160]
- Updated dependencies [dcf911b]
- Updated dependencies [881f900]
- Updated dependencies [b63506b]
- Updated dependencies [b83b831]
- Updated dependencies [dd17e57]
- Updated dependencies [bb22f38]
- Updated dependencies [513cac6]
- Updated dependencies [6d28380]
- Updated dependencies [57d460a]
- Updated dependencies [6af89f4]
- Updated dependencies [329faa0]
- Updated dependencies [d770fe7]
- Updated dependencies [88e3ebd]
- Updated dependencies [a7f4329]
- Updated dependencies [da37a13]
- Updated dependencies [0a01ff7]
- Updated dependencies [1c995c4]
- Updated dependencies [6f4a887]
- Updated dependencies [318d610]
- Updated dependencies [ab56cfe]
- Updated dependencies [1aabb03]
- Updated dependencies [7575cb6]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [d0beedc]
- Updated dependencies [731b264]
- Updated dependencies [a69d861]
- Updated dependencies [ba08e65]
- Updated dependencies [2643a00]
- Updated dependencies [362fd0f]
- Updated dependencies [dbff1e4]
- Updated dependencies [3ee20ca]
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
- Updated dependencies [6c6987e]
- Updated dependencies [3e02201]
- Updated dependencies [261c821]
- Updated dependencies [ed43a8d]
- Updated dependencies [6c25ed3]
- Updated dependencies [dde6714]
- Updated dependencies [9d4dec3]
- Updated dependencies [2e4c299]
- Updated dependencies [4800a6f]
- Updated dependencies [1b62726]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [782a442]
- Updated dependencies [b02fe16]
- Updated dependencies [7b49616]
- Updated dependencies [f0d3620]
- Updated dependencies [4c52ca6]
- Updated dependencies [472ca95]
- Updated dependencies [5b99c47]
- Updated dependencies [181f374]
- Updated dependencies [49271cd]
- Updated dependencies [0426925]
- Updated dependencies [548e82c]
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
- Updated dependencies [bd792a6]
- Updated dependencies [8608f03]
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [66e9264]
- Updated dependencies [cafa240]
- Updated dependencies [813069c]
- Updated dependencies [84362af]
- Updated dependencies [9d0132f]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [84622b1]
- Updated dependencies [e5c13e4]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [9477170]
- Updated dependencies [eeff74c]
- Updated dependencies [279f87b]
- Updated dependencies [84568a0]
- Updated dependencies [251f586]
- Updated dependencies [3c85350]
- Updated dependencies [967b130]
- Updated dependencies [75d9c7c]
- Updated dependencies [0ef896f]
- Updated dependencies [d2f3d87]
- Updated dependencies [48fd9fe]
- Updated dependencies [d90fe83]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [5cf307d]
- Updated dependencies [6139557]
- Updated dependencies [5ceaf9c]
- Updated dependencies [48ea128]
- Updated dependencies [8ca2ac7]
- Updated dependencies [2c06e2e]
- Updated dependencies [098a0bb]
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
- Updated dependencies [4e4c25d]
- Updated dependencies [9c86066]
- Updated dependencies [608a172]
- Updated dependencies [d535d55]
- Updated dependencies [5180720]
- Updated dependencies [b600f72]
- Updated dependencies [3294b3d]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bf4f1e6]
- Updated dependencies [5913020]
- Updated dependencies [9477170]
- Updated dependencies [cc45381]
- Updated dependencies [bcfe4c5]
- Updated dependencies [6328de3]
- Updated dependencies [12b6618]
- Updated dependencies [df0ab57]
- Updated dependencies [ce194c0]
- Updated dependencies [41e2750]
- Updated dependencies [818a096]
- Updated dependencies [043c792]
- Updated dependencies [4aa6a33]
- Updated dependencies [b425bd6]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [4f760ce]
- Updated dependencies [9d2466a]
- Updated dependencies [0a7d273]
- Updated dependencies [557e243]
- Updated dependencies [ca34a80]
- Updated dependencies [9f2557b]
- Updated dependencies [b65d4fb]
- Updated dependencies [29543ca]
- Updated dependencies [e26af7e]
- Updated dependencies [ab79741]
- Updated dependencies [08cddf6]
- Updated dependencies [c0e5651]
- Updated dependencies [efdcf61]
- Updated dependencies [3214dcf]
- Updated dependencies [8efc4f1]
- Updated dependencies [a04ab6e]
- Updated dependencies [47d48cd]
- Updated dependencies [df22dec]
- Updated dependencies [a283607]
- Updated dependencies [40ecd44]
- Updated dependencies [24fcadc]
- Updated dependencies [1160094]
- Updated dependencies [77a2d34]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [61fe676]
- Updated dependencies [2bb84d8]
- Updated dependencies [d4b4919]
- Updated dependencies [770c73d]
- Updated dependencies [63e500b]
- Updated dependencies [9684ee8]
- Updated dependencies [b72c1a2]
- Updated dependencies [7c426d4]
- Updated dependencies [02fe893]
- Updated dependencies [064a184]
- Updated dependencies [cd4da46]
- Updated dependencies [ec4f4ca]
- Updated dependencies [78e5596]
- Updated dependencies [5662dfc]
- Updated dependencies [d1a69fb]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [5959b41]
- Updated dependencies [2a41efd]
- Updated dependencies [72b7606]
- Updated dependencies [139a3b0]
- Updated dependencies [d308bf8]
- Updated dependencies [07514c2]
- Updated dependencies [1b6e258]
- Updated dependencies [93c7523]
- Updated dependencies [4a71ef2]
- Updated dependencies [987f7e1]
- Updated dependencies [e7fc023]
- Updated dependencies [a09e18e]
- Updated dependencies [142ba02]
- Updated dependencies [1ab4bb8]
- Updated dependencies [e1ee9dd]
- Updated dependencies [b8ed8b0]
- Updated dependencies [f17ff25]
- Updated dependencies [cff311f]
- Updated dependencies [8610d9d]
- Updated dependencies [fc8c80c]
- Updated dependencies [a5dfa5e]
- Updated dependencies [f3c02b3]
- Updated dependencies [32468c3]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [22c7a70]
- Updated dependencies [08c82f9]
- Updated dependencies [256f286]
- Updated dependencies [306f50d]
- Updated dependencies [8f372ce]
- Updated dependencies [61becad]
- Updated dependencies [6c881a2]
- Updated dependencies [ddc01c6]
- Updated dependencies [f048062]
- Updated dependencies [690dcaa]
- Updated dependencies [3b09a05]
- Updated dependencies [14c2fab]
- Updated dependencies [89f2811]
- Updated dependencies [092f3be]
- Updated dependencies [74f9b30]
- Updated dependencies [b7822a7]
- Updated dependencies [cc9b81f]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [4cb12a9]
- Updated dependencies [c4188a6]
- Updated dependencies [5b504b4]
- Updated dependencies [eb95cd7]
- Updated dependencies [89bca65]
- Updated dependencies [0b1dcbd]
- Updated dependencies [a53cabb]
- Updated dependencies [eab5509]
- Updated dependencies [d7b0a3b]
- Updated dependencies [20e86ba]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [16e0588]
- Updated dependencies [983fe1d]
- Updated dependencies [af1ff99]
- Updated dependencies [2513a52]
- Updated dependencies [fa79a0e]
- Updated dependencies [5a00dcb]
- Updated dependencies [d7bec53]
- Updated dependencies [17ed864]
- Updated dependencies [1d6f730]
- Updated dependencies [f81a4f0]
- Updated dependencies [6668dba]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [10defed]
- Updated dependencies [9996125]
- Updated dependencies [0280a6a]
- Updated dependencies [8ffc14b]
- Updated dependencies [9e91762]
- Updated dependencies [4f55909]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [dea5df9]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9ffccd5]
- Updated dependencies [fc83abd]
- Updated dependencies [9a3f01e]
- Updated dependencies [7276d38]
- Updated dependencies [178bc6d]
- Updated dependencies [58b59d7]
- Updated dependencies [efa7836]
- Updated dependencies [678ba58]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [7263241]
- Updated dependencies [66e5008]
- Updated dependencies [ff45e97]
- Updated dependencies [dd039d2]
- Updated dependencies [6fed038]
- Updated dependencies [adcad97]
- Updated dependencies [77d0026]
- Updated dependencies [0a27bde]
- Updated dependencies [97b247c]
- Updated dependencies [e288833]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [886453b]
- Updated dependencies [baa40a1]
- Updated dependencies [0280a6a]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [582fc22]
- Updated dependencies [892b718]
- Updated dependencies [bda45ac]
- Updated dependencies [63629c5]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [4a320bf]
- Updated dependencies [6a1ec57]
- Updated dependencies [66f381d]
- Updated dependencies [a357f0c]
- Updated dependencies [82a9c4e]
- Updated dependencies [1957b39]
- Updated dependencies [e3d7a8c]
- Updated dependencies [d8e9de1]
- Updated dependencies [0c92b44]
- Updated dependencies [b27fa26]
- Updated dependencies [5883eca]
- Updated dependencies [72b2984]
- Updated dependencies [5dedae9]
- Updated dependencies [693d1b4]
- Updated dependencies [32584c9]
- Updated dependencies [32353e6]
- Updated dependencies [8bf7f0f]
- Updated dependencies [2e8ec6f]
- Updated dependencies [b5ff136]
- Updated dependencies [3ea8217]
- Updated dependencies [af2b954]
- Updated dependencies [7bddbf5]
- Updated dependencies [559acfa]
- Updated dependencies [7602b02]
- Updated dependencies [1862edc]
- Updated dependencies [8bf4620]
- Updated dependencies [631df48]
- Updated dependencies [97efbaa]
- Updated dependencies [b767bc1]
- Updated dependencies [d205e96]
- Updated dependencies [e8088ea]
- Updated dependencies [bb94124]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [578b543]
- Updated dependencies [78523d2]
- Updated dependencies [9986e16]
- Updated dependencies [211ae8e]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [a20d4d9]
- Updated dependencies [06cbe76]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [4ae2005]
- Updated dependencies [605455c]
- Updated dependencies [ff93962]
- Updated dependencies [9d8fcbd]
- Updated dependencies [e64e2b5]
- Updated dependencies [85bdad2]
- Updated dependencies [e426625]
- Updated dependencies [3d23fd7]
- Updated dependencies [b2a44d6]
- Updated dependencies [a1d42c4]
- Updated dependencies [714beb8]
- Updated dependencies [077cd58]
- Updated dependencies [77d0026]
- Updated dependencies [4a10672]
- Updated dependencies [ee180f6]
- Updated dependencies [c209b42]
- Updated dependencies [78433b0]
- Updated dependencies [26f8347]
- Updated dependencies [77976e4]
- Updated dependencies [e0a9adb]
- Updated dependencies [f99a6e9]
- Updated dependencies [eda8b55]
- Updated dependencies [11de244]
- Updated dependencies [79d5ecf]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/app-framework@0.12.0
  - @dxos/app-toolkit@0.12.0
  - @dxos/assistant@0.12.0
  - @dxos/compute-runtime@0.12.0
  - @dxos/agent-runtime@0.12.0
  - @dxos/client@0.12.0
  - @dxos/plugin-markdown@0.12.0
  - @dxos/plugin-registry@0.12.0
  - @dxos/plugin-space@0.12.0
  - @dxos/ai@0.12.0
  - @dxos/ui-theme@0.12.0
  - @dxos/schema@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/assistant-toolkit@0.12.0
  - @dxos/react-ui-assistant@0.12.0
  - @dxos/react-ui-components@0.12.0
  - @dxos/react-ui-task@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/app-graph@0.12.0
  - @dxos/graph@0.12.0
  - @dxos/react-ui-attention@0.12.0
  - @dxos/plugin-deck@0.12.0
  - @dxos/link@0.12.0
  - @dxos/config@0.12.0
  - @dxos/echo-client@0.12.0
  - @dxos/react-ui-trace@0.12.0
  - @dxos/plugin-tasks@0.12.0
  - @dxos/types@0.12.0
  - @dxos/plugin-client@0.12.0
  - @dxos/plugin-connector@0.12.0
  - @dxos/react-ui-list@0.12.0
  - @dxos/ui-editor@0.12.0
  - @dxos/react-ui-form@0.12.0
  - @dxos/devtools@0.12.0
  - @dxos/edge-client@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/plugin-routine@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-ui-menu@0.12.0
  - @dxos/react-ui-transcription@0.12.0
  - @dxos/react-ui-feed@0.12.0
  - @dxos/ui-types@0.12.0
  - @dxos/mcp-client@0.12.0
  - @dxos/plugin-transcription@0.12.0
  - @dxos/plugin-graph@0.12.0
  - @dxos/react-ui-chat@0.12.0
  - @dxos/react-ui-search@0.12.0
  - @dxos/react-hooks@0.12.0
  - @dxos/conductor@0.12.0
  - @dxos/echo-react@0.12.0
  - @dxos/react-client@0.12.0
  - @dxos/plugin-attention@0.12.0
  - @dxos/plugin-status-bar@0.12.0
  - @dxos/ui@0.12.0
  - @dxos/halo-react@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/react-list@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/agent-runtime@0.11.1
- @dxos/ai@0.11.1
- @dxos/app-framework@0.11.1
- @dxos/app-graph@0.11.1
- @dxos/app-toolkit@0.11.1
- @dxos/assistant@0.11.1
- @dxos/assistant-toolkit@0.11.1
- @dxos/async@0.11.1
- @dxos/client@0.11.1
- @dxos/compute@0.11.1
- @dxos/compute-runtime@0.11.1
- @dxos/conductor@0.11.1
- @dxos/devtools@0.11.1
- @dxos/echo@0.11.1
- @dxos/echo-client@0.11.1
- @dxos/echo-react@0.11.1
- @dxos/edge-client@0.11.1
- @dxos/effect@0.11.1
- @dxos/halo@0.11.1
- @dxos/halo-react@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/link@0.11.1
- @dxos/lit-ui@0.11.1
- @dxos/log@0.11.1
- @dxos/react-client@0.11.1
- @dxos/react-list@0.11.1
- @dxos/react-ui-attention@0.11.1
- @dxos/react-ui-chat@0.11.1
- @dxos/react-ui-components@0.11.1
- @dxos/react-ui-editor@0.11.1
- @dxos/react-ui-form@0.11.1
- @dxos/react-ui-graph@0.11.1
- @dxos/react-ui-list@0.11.1
- @dxos/react-ui-markdown@0.11.1
- @dxos/react-ui-masonry@0.11.1
- @dxos/react-ui-menu@0.11.1
- @dxos/react-ui-mosaic@0.11.1
- @dxos/react-ui-search@0.11.1
- @dxos/react-ui-syntax-highlighter@0.11.1
- @dxos/react-ui-tabs@0.11.1
- @dxos/react-ui-transcription@0.11.1
- @dxos/schema@0.11.1
- @dxos/types@0.11.1
- @dxos/ui@0.11.1
- @dxos/ui-editor@0.11.1
- @dxos/util@0.11.1
- @dxos/plugin-attention@0.11.1
- @dxos/plugin-client@0.11.1
- @dxos/plugin-connector@0.11.1
- @dxos/plugin-deck@0.11.1
- @dxos/plugin-graph@0.11.1
- @dxos/plugin-map@0.11.1
- @dxos/plugin-markdown@0.11.1
- @dxos/plugin-routine@0.11.1
- @dxos/plugin-space@0.11.1
- @dxos/plugin-status-bar@0.11.1
- @dxos/plugin-table@0.11.1
- @dxos/plugin-transcription@0.11.1

## 0.11.0

### Minor Changes

- f9ba47a: Agents become identity/presets (breaking, no data migration — 0.1.0 agents must be recreated): `Agent` 0.2.0 keeps only name, DID, enabled, and a typed `Instructions` ref; a chat and the agent it runs as are linked by the `CompanionTo` relation (resolved with `AgentChat.loadAgent` / `AgentChat.loadChat`), neither type referencing the other by field; durable artifacts belong to a Project collection; subscriptions and cron schedules compile to Routines whose relay qualifies events with a cheap model and forwards them onto the durable agent session.
- b5ecf54: Chats carry a typed `instructions` ref rendered into the system prompt at request time (replacing typename-based inlining of bound Instructions objects, which now bind as ordinary context objects), and the new Project skill lets the assistant file created objects into a project's artifacts collection and list them.
- 801b77f: Add a `Minimap` component (`@dxos/react-ui-components`): a vertical rail of ticks representing anchor markers in a scrollable document, with a wave hover animation, per-marker popover, and brighter ticks for the currently-visible range.

  `MarkdownStreamController` gains `scrollTo`, `getVisibleRange`, and `onVisibleRangeChange`. In `plugin-assistant` the chat thread now renders a `Chat.Minimap` rail (one tick per prompt turn, scrolls to the turn on click), and prompt prev/next navigation steps through the prompt range table rather than the xml-tag widget bookmarks.

### Patch Changes

- a256a87: Reorganize CodeMirror extensions into themed folders (`core`, `state`, `behavior`, `decoration`, `language`, `collab`, `completion`, `streaming`, `structure`, `demo`, `debug`) with per-folder barrels; the package's public export set is preserved. Fixes the misspelled exported type `CompoetionContext` → `CompletionContext`, de-duplicates `escapeRegExpSource` into `util` (closing a latent tag-escaping bug in `extendedMarkdown`'s mixed parser), and adds an `xmlTags` characterization test suite. `xmlTags` block widgets now keep their portal alive across viewport culls (removing the blank/flicker on scroll-back for known-height embeds). `@dxos/ui`: adds a `string` overload to `Domino.of` for custom-element tags (e.g. `dx-icon`); `@dxos/plugin-assistant` drops the now-unneeded `Domino.of(... as any)` casts.
- c9da903: Move the `useFlush` hook from `@dxos/plugin-assistant/hooks` to `@dxos/react-client/echo`. It operates on a `Space`, so it belongs with the other space hooks; import it from `@dxos/react-client/echo` instead of `@dxos/plugin-assistant/hooks`.
- bdf9f68: Add routed scripts to the scripted test language model (per-session cursors for supervisor/sub-agent scenarios) and restore per-message span publishing from the chat thread (minimap markers and prompt navigation).
- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [5585ec8]
- Updated dependencies [aea1e6e]
- Updated dependencies [9da013f]
- Updated dependencies [c3625d3]
- Updated dependencies [48d168e]
- Updated dependencies [e0e1a9f]
- Updated dependencies [31fe0b8]
- Updated dependencies [46ec569]
- Updated dependencies [53fde97]
- Updated dependencies [5b05d75]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [a77e1a2]
- Updated dependencies [a256a87]
- Updated dependencies [bce1dbc]
- Updated dependencies [a31ef40]
- Updated dependencies [eec72c5]
- Updated dependencies [bce1dbc]
- Updated dependencies [e7f0d9e]
- Updated dependencies [ed992c2]
- Updated dependencies [e510f3b]
- Updated dependencies [1a9bca1]
- Updated dependencies [68e61ca]
- Updated dependencies [ed992c2]
- Updated dependencies [ebb6383]
- Updated dependencies [bf013a1]
- Updated dependencies [a83d98a]
- Updated dependencies [fe63f19]
- Updated dependencies [a19443b]
- Updated dependencies [dd190a0]
- Updated dependencies [3f1fc67]
- Updated dependencies [6df314a]
- Updated dependencies [2048cb3]
- Updated dependencies [856c4f0]
- Updated dependencies [382d00d]
- Updated dependencies [382d00d]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [717edc0]
- Updated dependencies [2e10525]
- Updated dependencies [6a03a30]
- Updated dependencies [77fff35]
- Updated dependencies [2fe5a7a]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [717edc0]
- Updated dependencies [c58ebb7]
- Updated dependencies [d547045]
- Updated dependencies [b602d44]
- Updated dependencies [6439417]
- Updated dependencies [277e365]
- Updated dependencies [ba7aabf]
- Updated dependencies [410a019]
- Updated dependencies [d958118]
- Updated dependencies [2a68c3b]
- Updated dependencies [30ae5eb]
- Updated dependencies [2543b63]
- Updated dependencies [1dad41e]
- Updated dependencies [6d2afe0]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [9cde1c6]
- Updated dependencies [0d1f866]
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [9f7d5ad]
- Updated dependencies [9ded6b9]
- Updated dependencies [6067460]
- Updated dependencies [717edc0]
- Updated dependencies [12fd785]
- Updated dependencies [6e4ac74]
- Updated dependencies [51aaffe]
- Updated dependencies [801b77f]
- Updated dependencies [1a989ed]
- Updated dependencies [d547045]
- Updated dependencies [bda1a02]
- Updated dependencies [59a65a8]
- Updated dependencies [832d150]
- Updated dependencies [aea1e6e]
- Updated dependencies [f10b1ce]
- Updated dependencies [f7d7735]
- Updated dependencies [cec59a4]
- Updated dependencies [717edc0]
- Updated dependencies [cd3ed11]
- Updated dependencies [5f08a6a]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [f15c632]
- Updated dependencies [3761762]
- Updated dependencies [c9da903]
- Updated dependencies [a83d98a]
- Updated dependencies [bf055c8]
- Updated dependencies [55bb048]
- Updated dependencies [bdf9f68]
- Updated dependencies [4bb7e3b]
- Updated dependencies [179afc6]
- Updated dependencies [4df6cf3]
- Updated dependencies [7b270f2]
- Updated dependencies [77fff35]
- Updated dependencies [6e624bd]
- Updated dependencies [686fac1]
- Updated dependencies [ed992c2]
- Updated dependencies [25272e3]
- Updated dependencies [0e3a1a9]
- Updated dependencies [105dac4]
- Updated dependencies [96109be]
- Updated dependencies [37c17cc]
- Updated dependencies [f0ec728]
- Updated dependencies [08a3eea]
- Updated dependencies [bb63d91]
- Updated dependencies [392c700]
- Updated dependencies [20153c0]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
- Updated dependencies [a49131a]
- Updated dependencies [5585ec8]
- Updated dependencies [31fe0b8]
- Updated dependencies [4f24c4e]
- Updated dependencies [ac51564]
- Updated dependencies [499dde4]
- Updated dependencies [a1c89fa]
  - @dxos/echo@0.11.0
  - @dxos/plugin-markdown@0.11.0
  - @dxos/app-graph@0.11.0
  - @dxos/async@0.11.0
  - @dxos/schema@0.11.0
  - @dxos/react-ui-list@0.11.0
  - @dxos/plugin-connector@0.11.0
  - @dxos/plugin-routine@0.11.0
  - @dxos/link@0.11.0
  - @dxos/react-ui@0.11.0
  - @dxos/react-ui-editor@0.11.0
  - @dxos/app-toolkit@0.11.0
  - @dxos/plugin-client@0.11.0
  - @dxos/ui-editor@0.11.0
  - @dxos/ui@0.11.0
  - @dxos/client@0.11.0
  - @dxos/plugin-deck@0.11.0
  - @dxos/react-ui-search@0.11.0
  - @dxos/compute-runtime@0.11.0
  - @dxos/echo-client@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/app-framework@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/react-ui-form@0.11.0
  - @dxos/halo@0.11.0
  - @dxos/react-ui-components@0.11.0
  - @dxos/react-ui-attention@0.11.0
  - @dxos/types@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/echo-react@0.11.0
  - @dxos/react-ui-mosaic@0.11.0
  - @dxos/react-ui-masonry@0.11.0
  - @dxos/plugin-space@0.11.0
  - @dxos/react-ui-markdown@0.11.0
  - @dxos/assistant-toolkit@0.11.0
  - @dxos/react-client@0.11.0
  - @dxos/ai@0.11.0
  - @dxos/react-ui-tabs@0.11.0
  - @dxos/edge-client@0.11.0
  - @dxos/react-ui-menu@0.11.0
  - @dxos/agent-runtime@0.11.0
  - @dxos/assistant@0.11.0
  - @dxos/conductor@0.11.0
  - @dxos/devtools@0.11.0
  - @dxos/plugin-map@0.11.0
  - @dxos/plugin-status-bar@0.11.0
  - @dxos/plugin-table@0.11.0
  - @dxos/plugin-transcription@0.11.0
  - @dxos/react-ui-chat@0.11.0
  - @dxos/react-ui-transcription@0.11.0
  - @dxos/plugin-graph@0.11.0
  - @dxos/react-ui-graph@0.11.0
  - @dxos/plugin-attention@0.11.0
  - @dxos/react-ui-syntax-highlighter@0.11.0
  - @dxos/lit-ui@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/halo-react@0.11.0
  - @dxos/react-list@0.11.0
  - @dxos/invariant@0.11.0
