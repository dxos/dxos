# Background processing and agents in containers: audit and plan

2026-12-24. Read from source on branch `vibrant-edison-2f16d6`. Stories were not run for this document, except
`ConversationFacts`. Paths are relative to `packages/`; `P/x` stands for `plugins/plugin-x`.

## Summary

1. **Background processing has one good extension point, and only the inbox uses it.** `InboxCapabilities.MailboxProcessor`
   lets any plugin add a pass with an id, a cost tier and an `after` list. Chats, channels, documents and meetings each wire
   their own operation and trigger. Proposal: the same contract for every subject (section 5.1).
2. **About 25 operations call a model directly, with no shared policy.** Model, timeout, error and cancel handling differ
   per call site, and at least six callers drop the error. Proposal: one helper (section 5.3).
3. **Four separate code paths answer a mention of Kai, and three more start an agent without one.** Each finds or creates its session differently.
   None lets the person choose an agent. Proposal: one invocation request and an agent directory (section 5.2).
4. **The device of the person who asks runs the turn.** If that app closes, the reply fails after 3.5 minutes. This is the
   root of most multi-user and offline problems (sections 6 and 7).
5. **The task-with-anchor feature mostly combines parts that exist**: `Task`, `AnchoredTo`, the comment extension and
   `delegate`. The missing parts are a durable run record, one status source and anchors for outline and chat (section 8).

Related documents, not repeated here: `P/assistant/docs/ACTIVITY.md` (tracing gaps), `P/assistant/docs/DESIGN.md`,
`P/review/docs/COMMENT-FEEDS.md` (threads on feeds), `P/agent/docs/DESIGN.md`, `P/projects/docs/FLOW.md`,
`P/inbox/docs/PIPELINE-AUDIT.md`.

## 1. Containers and stories with background processing

"Pipeline" here means stages run over a feed or a set of objects, whether or not they use the `Stage` type of
`@dxos/pipeline`.

### 1.1 Plugins

| Work | Container | Stages | Started by | Model |
| --- | --- | --- | --- | --- |
| Mail sync, `P/inbox/src/sync/mail-sync.ts` (run by plugin-google and plugin-jmap) | `MailboxArticle` | dedup, bound, decode, attachments, contacts, drafts, tags, stats | Button, or a timer every 10 minutes on EDGE | No |
| Mailbox cascade, `P/inbox/src/operations/analyze/analyze-mailbox.ts` | `MailboxArticle` | contributed `MailboxProcessor` passes: contacts, subscriptions, label, classify, summarize, crm, facts | Button, or a daily local timer | Some passes |
| Facts from a mailbox, `P/brain/src/operations/analyze-mailbox.ts` | `MailboxArticle`, `FactsCompanion` | `analyze()` of `@dxos/pipeline-conversation` | The cascade, or a timer that starts disabled | Yes |
| Facts from a chat or mailbox as messages arrive, `P/brain/src/operations/analyze-conversation.ts` | `FactsCompanion` beside `ChannelArticle`, `ThreadArticle`, `MailboxArticle` | the same `analyze()` | Feed trigger on EDGE, subscription trigger on a client without EDGE | Yes |
| Meeting notes, entities and summary, `P/meeting/src/extraction/*.script.ts` | `MeetingArticle` | `EntityStage`, `SummaryStage` | Feed trigger on EDGE, when transcription starts | Yes |
| Mailbox script templates, `P/script/src/routine-templates/index.ts` | `RoutineArticle`, `RoutineTraceCompanion` | `InboxStage`, sheet and board sinks | Feed trigger that starts disabled | Varies |
| Calendar sync, `P/google/src/operations/calendar/sync/sync.ts` | Calendar action | dedup, recurring, map | Button | No |
| Contacts sync, `P/google/src/operations/contacts/sync/handler.ts` | None | filter, map | Connector sync | No |
| Discord crawl, `P/discord/src/operations/crawl.ts` | `DiscordConnectionSetup` | persist, profile, questions, facts, topics, answers | Timer on EDGE | Yes |
| Contact and company images, `P/crm/src/operations/enrich-images.ts` | Mailbox and sender menu actions | attach image | Menu | No |

These containers do background work without a pipeline: live transcription (`P/transcription`, with its own `Stage` type),
the summarize, triage and extract loops of plugin-inbox, and `ProcessMailbox` of plugin-crm.

### 1.2 Stories

| Package | Stories |
| --- | --- |
| stories-brain | `ConversationFacts` (all nine), `Facts`, `Pipeline` |
| stories-inbox | `MailboxAnalyze`, `MailboxSync` |
| stories-meeting | `EntityExtraction`, `ProductDemo` |
| stories-assistant | `Pipeline`, `SupportPipeline`, `SenderTally` |
| stories-agent, stories-support, stories-projects | `DiscordPipeline`; `Support`; `FactSummaries` |
| stories-finance | `BankNotifications`, `BankTransfersScript` |
| Plugins | plugin-brain `FactsCompanion`, plugin-crm `EnrichImages`, plugin-transcription `Transcription`, plugin-routine `RoutineTraceCompanion` (synthetic data) |

### 1.3 Findings

- **No plugin can add a stage to another plugin's running pipeline.** `MailboxProcessor` adds a whole operation, which is
  the right grain: each pass has its own cursor and can fail alone.
- **Extraction on arrival is switched off.** `onArrivalExtractors` is commented out in `mail-sync.ts` because EDGE has no
  `Capability.Service`. A contributed stage must therefore be an operation named by key, not a closure.
- **Work runs in four forms**: a compiled `Pipeline.run`, a user-editable script in a routine, a batch function, and the
  live transcription runtime. Only the script form reports counts per stage.
- **Cursors differ.** Script routines hold two positions (the trigger's and the routine's), and a reset must rewind both.
  The fact pipeline compares a hash per message instead, because a cursor does not notice an edit.
- **Messages could be lost at startup.** A trigger that fired before its plugin had registered the operation was set aside
  for 15 minutes, and one that waits on data was not woken after that. A subscription trigger also counted the messages it
  had failed on as processed, so they were never read. This was found while writing this document and is fixed on this
  branch in `trigger-dispatcher.ts`.

## 2. Containers and stories with ad hoc model calls

An ad hoc call is one request made directly by an operation or component, with no session. H is Claude Haiku 4.5, S is
Claude Sonnet 5. No call reads its model from settings. The table covers calls
behind a container; a few more run only inside routines or have no caller.

| Plugin | Call | Container | Started by | Model | On failure |
| --- | --- | --- | --- | --- | --- |
| document | `check-grammar.ts` | `DocumentArticle`, `RichDocumentArticle` | Typing, 750 ms debounce | H | Log only |
| inbox | `useEmailComposerExtensions.ts` (proofreading) | `EditMessageArticle`, `ConversationStack` | Typing, 2 s delay | H | Log only |
| inbox | `create-project-from-message.ts` | `MessageArticle`, `MailboxArticle` | Menu | H, by a policy table | Dropped |
| inbox | `summarize-extractor.ts` | `MessageArticle` | Menu | H | Dropped |
| brain | `generate-reply.ts` | `MessageArticle`, `EditMessageArticle` | Button | H | Empty draft |
| bookmarks | `summarize.ts` | `BookmarkArticle` | Button | S | Toast |
| video | `summarize.ts` | `VideoArticle` | Automatic or button | S | Toast |
| meeting | `summarize.ts` (through plugin-transcription) | `MeetingArticle` | Button, end of recording | S | Dropped |
| lingo | `translate-passage.ts`, `translate-term.ts`, `analyze-text.ts` | `ReaderArticle` | Selection, button | H | Toast |
| assistant | `generate-home-suggestions.ts` | `SpaceHomeSuggestions` | On open, cached | H | None shown |
| assistant | `update-chat-name.ts` | `ChatArticle` | After a turn, menu | H | None shown |
| github | `generate-walkthrough.ts` | `PullRequestArticle`, card menu | Button | S | Toast; can be cancelled |
| code-graph | `Command.ts` | `CodeGraphArticle` | Prompt | H | Shown inline |
| studio | `generate.ts` (media provider) | `MediaArtifactForm` | Button | Provider's | Dropped; can be cancelled |
| conductor | `nodes/gpt/gpt.ts` | `CanvasArticle` | Graph run | Node's | Node state |
| trip | `trip-extractor.ts` | `MessageArticle` menu | Menu | H | Dropped |
| projects | `update-investor-log.ts` | None | Routine | H | Log only |

Stories that call a model themselves rather than through a plugin: `DocumentActions` and `GoalCompiler` (stories-brain),
`Generate` (plugin-github), `Assistant` (react-ui-editor). The plugin stories `ReaderArticle` and `MessageExtractor` cover
calls in the table.

### Findings

- **Errors are lost.** `invokePromise` resolves to `{ data, error }` and never rejects, so the `.catch` in
  `MessageArticle.tsx`, `MailboxArticle.tsx`, `useExtractorActions.tsx` and `MediaArtifactForm.tsx` never runs. The meeting
  containers ignore the result.
- **Paid work is discarded.** `create-project-from-message.ts` asks the model for a summary, keywords and questions, then
  keeps only the name; the other fields are commented out.
- **`classify-email.ts` cannot work as written.** It queries the space's tags, but is given `Database.notAvailable`. This is
  read from the code; no test covers it.
- **`ExtractVocabulary` in plugin-lingo has no caller.**
- **Two proofreaders exist** with different delays, prompts and result formats.
- Timeouts are 20, 30 or 40 seconds, or none. Busy state is a spinner, a meter or nothing.

## 3. Containers and stories that respond to "@Kai"

### 3.1 How each finds its session, and whose feed it uses

A session is an `Agent.Session` object. Its feed holds the conversation the model sees. `linkCompanion` parents the session
to a subject, so it is deleted with that subject.

| Surface | Trigger | Session | Feed |
| --- | --- | --- | --- |
| Channel chat, `P/thread` `ChannelArticle` | `AppendChannelMessage` schedules `AnswerMention` | Oldest session that is a child of the feed, else a new one parented to the feed. `P/assistant/src/capabilities/chat-agent-runner.ts` | The channel's own feed. Each turn runs in a trajectory thread under the message that asked |
| Thread chat, `P/thread` `ThreadArticle` | The client calls `AnswerMention` after it appends | As above | `Thread.feed` |
| Comments, `P/review` `CommentsArticle` | `AddMessage` schedules `RespondToThread` when `commentAgentMode` allows it | Any session that is a child of the thread, else a new one parented to the thread. `comments-agent-runner.ts` | `Thread.feed` |
| Outline items, `P/tasks` | `AnswerMention` in `OutlineOperation` | The outline's companion chat, through `CompanionAgentRunner` | The session's own feed; the answer replaces the request in the outline item, or, when the agent cannot do it, the chat says why |
| Meeting transcript, `P/meeting/src/process/MeetingParticipantProcess.ts` | A spoken line that names Kai | With an `Agent` in the space, that agent's session for the meeting; otherwise the meeting's own | The session's own feed; the reply is written to the meeting |

These start an agent without a mention:

| Surface | Trigger | Session | Feed |
| --- | --- | --- | --- |
| Assistant companion, `P/assistant` `ChatCompanion`, `ChatArticle`, `ChatDialog` | Prompt | Latest session that is a child of the subject, else a cached one that is saved on first use | The session's own feed |
| Discord, freeq and email, `P/agent` `ensure-channel-chat.ts`, `ensure-participant-chat.ts`, `ensure-session-chat.ts` | Message received on EDGE | Parented to an `Agent`, found by foreign key | One feed per conversation |
| Task delegation, `P/projects` `delegate-task-to-chat.ts` | Button or skill | New session with the task on it; the caller can choose the harness | The session's own feed |

Mailboxes, documents and sheets have no mention of their own. Documents and sheets reach Kai through comments.

### 3.2 Stories

- **Chat:** stories-brain `ConversationFacts` (`Assistant`, `LiveAssistant`, `TestAssistant`), `ChannelCall` (stub agent).
- **Comments:** stories-agent `CommentsAgent`, plugin-review `CommentsArticle` (stub agent).
- **Meetings:** stories-meeting `ProductDemo`.
- **Assistant panel:** plugin-assistant `ChatArticle`, `ChatPlane`, `ChatPrompt`, `AgentArticle`; plugin-presenter
  `SlideAssistant`; most of stories-assistant.
- **Delegation:** stories-projects `AgentSimulation`, `ProjectTaskDetail`, `SenderResearch`.

### 3.3 Differences between chat and comments

| | Chat | Comments |
| --- | --- | --- |
| Finds the mention | `findMentions`, aware of members' names | Substring match on the name |
| Model is given | Last 20 messages | The latest comment and the anchored text, on a session that keeps its history |
| Destructive tools | Withheld | Available |
| Objects bound for the turn | Unbound afterwards | Stay bound |
| Session when two exist | The oldest | Whichever the query returns first |
| Empty reply | "Sorry, I couldn't respond." | The pending message is deleted |

The destructive-tools row is a safety gap: anyone who can comment can ask for a deletion, and it runs with the asker's own
client.

## 4. How agent status reaches the UI

| Mechanism | Where | Seen by | Lifetime |
| --- | --- | --- | --- |
| `PendingReply`: a placeholder message ("Working on it…") whose text is rewritten at most once a second and replaced by the reply | Channel, thread and comment chats | Everyone in the space | Stored in the feed. Times out after 3 minutes, plus 30 seconds of grace |
| `Agent.running` atom and streamed text, drawn by `ChatActivity` and `ChatStatus` | Assistant panel | This client, or an EDGE process it is attached to | Lost on reload |
| `AgentStatus`: listening or working, derived from two feeds | Meeting transcript | Everyone in the meeting | Derived; a turn expires after 120 seconds |
| `Trace.StatusUpdate` and `ProgressStatusIndicator` | Mail sync and the mailbox cascade | This client | The run |
| `TriggerStatus` | Status bar | This client | The run |
| `Task.status`, `Task.history` | Projects | Everyone in the space | Permanent |

Two gaps follow. A person on another device sees status in a chat but not in the assistant panel. A turn that waits for a
permission says so only in the panel, so in a chat or a comment it looks like slow work until it times out.

## 5. Proposals

### 5.1 One way to configure background processing

Generalize `MailboxProcessor` from mailboxes to any subject. A plugin contributes a processor; a subject has one
configuration that says which are on.

```ts
/** Contributed by a plugin. Data only, so that EDGE can run it without the plugin's UI. */
type Processor = {
  id: string;
  label: string;
  /** Typenames it can read: Channel, Thread, Mailbox, Document, Meeting. */
  subjects: readonly string[];
  /** Cost class; a model tier needs consent before it is turned on. */
  tier: 'deterministic' | 'classify' | 'model';
  after?: readonly string[];
  /** Invoked with { subject, since }; keeps its own cursor or per-item hashes. */
  operation: DXN;
  configSchema?: Schema.Schema.AnyNoContext;
};

/** Stored: one per subject, a child of it. */
type ProcessingConfig = {
  subject: Ref<Obj.Unknown>;
  processors: Record<string, { enabled: boolean; since?: string; config?: unknown }>;
  trigger: 'arrival' | 'schedule' | 'manual';
  host: 'edge' | 'client';
};
```

- **One runner.** `Processing.Run({ subject })` sorts the enabled processors by `after`, invokes each operation and reports
  progress under one key. It is `AnalyzeMailbox` with the mailbox type taken out.
- **One routine per subject** in place of one per feature. `ConversationRoutine` already solves the hard parts: a
  deterministic winner when two members turn it on, a start time so that old messages are not read, and the EDGE or client
  choice.
- **Triggers.** `arrival` is a feed trigger on EDGE and a subscription trigger on a client, for feeds. For a document it is
  a subscription with a debounce. `schedule` is a timer. `manual` has no trigger.
- **One settings surface.** A "Processing" companion lists the processors for the subject with a switch, cost class and
  last result. The facts switch becomes a row in it.
- **Meeting scripts stay scripts.** A script routine is wrapped as a processor whose operation is `RunScript`.

Order of adoption: mailbox (no behaviour change), then chat facts, then meetings, then documents.

### 5.2 One way to invoke an agent

Replace the comment, chat and companion runners and the meeting hand-off with one effect and one stored request. The
effect is the API; the request is data, because other people's devices show its status and another host can take it over.

```ts
/** Writes the request and returns; does not wait for the answer. */
const request: (options: {
  message: Message.Message;
  subject: Obj.Unknown;
  anchor?: string;
  agent: Agent.Agent;
}) => Effect.Effect<AgentRequest, never, Database.Service>;

/** Claims a request and runs its turn. Interrupting it marks the request `stopped`. */
const run: (
  request: AgentRequest,
) => Effect.Effect<Message.Message, ClaimedError | TurnError, Agent.Service | Database.Service>;
```

`run` updates the request's status as it goes and releases the claim in a finalizer, so a failed or stopped turn never
leaves "Working on it…" behind. A host that dies runs no finalizer; the claim's expiry covers that case.

```ts
/** Stored on the conversation's feed, beside the message that asked. */
type AgentRequest = {
  message: Ref<Message>;
  /** The channel, thread, document or meeting it is about. */
  subject: Ref<Obj.Unknown>;
  anchor?: string;
  agent: Ref<Agent.Agent>;
  requestedBy: Actor;
  status: 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
  /** What it is doing, or what it waits for. */
  detail?: string;
  /** The runner that holds it. Expires, so that another can take over. */
  claim?: { host: string; until: string };
  session?: Ref<Agent.Session>;
};
```

- **One trigger.** The operation that appends a message finds mentions with `findMentions`, once,
  and yields `request` for each agent named. The host then runs `run` from an operation, on EDGE or on a client.
- **One session rule.** The session is the child of the conversation (feed or thread) for that agent. When two
  devices create one at once, both settle on the oldest, as chat does now. This replaces "first" and "latest".
- **One policy.** What a turn may do depends on where it was asked: a shared chat or comment withholds destructive tools, a
  private panel does not. Bindings made for a turn are removed after it.
- **An agent directory.** `@name` resolves against `Agent.Agent` objects in the space, with Kai as the built-in entry. An
  agent carries `name`, `instructions`, and new fields `harness`, `model` and `host`. The harness list already exists as
  `AssistantCapabilities.Agent`, so Claude Code becomes mentionable by creating an `Agent` that names it.
- **Defaults.** Space setting, then subject override, then the name used in the message.

`P/meeting` already prefers a space's `Agent` over the default, so it is the precedent for the directory.

### 5.3 One way to make an ad hoc model call

An effect, used inside an operation handler in place of `LanguageModel.generateObject` and its model layer:

```ts
const run: <A>(options: {
  id: string;
  /** Resolved to a model from settings; never a model id. */
  tier: 'fast' | 'quality';
  prompt: string;
  schema: Schema.Schema<A>;
  timeout?: Duration.Input;
  cacheKey?: string;
}) => Effect.Effect<A, ModelTaskError, AiService.AiService | ModelSettings>;

const { issues } = yield* ModelTask.run({ id: 'org.dxos.document.grammar', tier: 'fast', prompt, schema: Issues });
```

- `ModelTaskError` covers an unavailable model, a timeout and a response that does not match the schema. Callers today turn
  all three into defects with `Effect.orDie`.
- `ModelSettings` is a service, so one settings page chooses the models and a test provides its own.
- **Typed errors stop at the operation.** `Operation.invoke` declares only `NoHandlerError`, so a handler either handles
  `ModelTaskError` or lets it reach the container as a plain `Error`.
- `useModelTask(operation)` is the React edge: it runs the operation in a fiber and gives a container
  `{ run, cancel, busy, error }`. `cancel` interrupts the fiber; to check first: that this also stops the model request. It
  shows the error as a toast unless told otherwise.
- Background checks such as grammar use the same helper with `silent`, and are the first to run on a local model offline.
- Start with the callers that drop errors, then remove the copied no-op layers in bookmarks, video and transcription.

### 5.4 One status component

`AgentRequest.status` is the source for shared surfaces, and `Agent.running` stays for streaming in the panel. One
`AgentStatus` component in `react-ui-chat` draws both: queued, running, waiting for you, done, failed. It replaces the
per-plugin spinners.

## 6. Current issues

### Multi-user contention

- **The asker's client runs the turn.** Close it and nobody answers. A client with no agent plugin writes no placeholder, so
  the message is ignored without a word.
- **The lock is local.** `PendingReply` excludes turns in one app with a semaphore. Across devices it polls stored pending
  messages, so two devices that have not synced yet can run at once.
- **A second device discards queued work.** A new harness on a feed acknowledges and drops whatever it finds waiting
  (`core/compute/assistant/src/harness/Harness.ts`), because it assumes the previous one is dead.
- **Serial turns share one clock.** A request has 3 minutes from when it was made, not from when it starts. A few slow turns
  ahead of it are enough to fail it.
- **Identity.** A turn acts with the asker's client and rights. `Agent.did` exists and nothing sets it, so edits cannot be
  attributed to the agent.

### Multiple agents

- One global name. `AgentIdentity` is a singleton capability, and plugin-meeting has its own constant.
- `Agent.Agent` objects in a space cannot be mentioned in chats or comments.
- A person named Kai collides with the agent.
- Neither mention path lets the caller choose a harness or model.

### Task queue for a container

- The queue is per session, and only the assistant panel shows its size. Nothing lists the work for "this document" across
  its comments, its panel and its tasks.
- The harness can run queued prompts in parallel (`thread-scheduler.ts`), but the chat paths run one at a time.
- Delegated tasks move without a trace event, and task history records a status change only as prose. `ACTIVITY.md`
  section 4 has both, with fixes.

### Facts and corrections

- A corrected fact does not replace the earlier one. Both stay, and the list marks them as a conflict when they name
  different objects. The assistant resolved the corrections in the `LiveAssistant` story, but it had the conversation's
  messages within reach of its tools as well as the facts.
- The assistant is given only the day of each fact, so it cannot order two facts from one day by date.

## 7. Working offline

What works today without a network: ECHO objects and feeds, the app itself, and local model providers (built-in, Ollama, LM
Studio). What does not: the default model provider is EDGE, remote routines and sessions wait for EDGE, and no check before
a turn says that the model cannot be reached.

1. **Store the request, not the run.** `AgentRequest` is an object, so asking works offline and syncs later. The placeholder
   reads "Waiting for a connection" in place of failing after 3.5 minutes. The timeout then counts from the claim.
2. **Claim by capability.** A runner takes a request only if it can serve it: it has the agent's harness, and a model it can
   reach. EDGE, a desktop with Ollama and a browser are three runners with different abilities.
3. **Leases.** A claim expires unless renewed. ECHO has no compare-and-set, so two offline devices can both claim. They
   settle on the lower claim id after sync, and the loser discards its reply. That is safe for a reply, but not for edits.
   Turns that change objects should therefore run only with EDGE as arbiter, or on a branch that is merged when the claim is
   confirmed.
4. **Fall back by tier.** `ModelTask` with tier `fast` can use a local model. Sessions should not switch model silently;
   offer it.
5. **Processors.** Deterministic ones run anywhere. Model ones wait, and each keeps its own cursor, so nothing is lost.

`core/compute/compute-runtime/src/QueuedRemoteControl.ts` already gives remote processes a durable queue that delivers at
least once and shows state locally at once. It is the starting point for item 1.

## 8. Feature plan: tasks assigned to an agent, shown where they apply

A person selects text in a document, an outline item or a chat message and assigns it to an agent. An anchor appears there.
Its icon animates while the agent works, and opens the task.

### 8.1 Model

No new object type. Three existing ones are related:

```ts
Task.Task            // title, status, delegate, history, artifacts
AnchoredTo           // source: Task, target: the document, outline or chat; anchor: where in it
AgentRequest         // section 5.2; subject and anchor are the same as the relation's
```

A comment thread is optional. The first reply to a task creates one, anchored at the same place, so a discussion never
duplicates the task. `AnchoredTo` accepts any source, so a task can use it without a schema change.

### 8.2 Icon

| State | Derived from | Icon |
| --- | --- | --- |
| Queued | request `queued` | Static, muted |
| Working | request `running` with a live claim | Animated |
| Needs you | request `waiting`, or an open question on the task | Accent, still |
| Review | task `review` | Check, outlined |
| Done | task `done` | Hidden after it is seen |
| Failed | request `failed`, or a claim that expired | Warning |

An animation must stop when its runner dies, which is why "working" needs a live claim and not only a stored status.
Respect the reduced-motion setting.

### 8.3 Anchors by container

| Container | Anchor | Exists | Work |
| --- | --- | --- | --- |
| Document | Text range | Yes: config, resolver, sort, locator | Draw a task beside a comment |
| Project | Path into the object | Yes | As above |
| Sheet | Cell range | Config, sort, locator | Add a resolver, so that the agent is given the text |
| Outline | Item id | No | All four, and a gutter icon in the outline |
| Chat | Message id | No | All four, and an icon on the message tile |

The editor extension takes a `CommentSource` (`P/review/src/extensions/comment-source.ts`) whose comments are
`{ id, cursor }`. Extend that item with `kind` and `state` so that one extension draws both, in CodeMirror and in the rich
text editor. The source itself must change too: `createCommentSource` drops every anchor whose source is not a `Thread`, and
it does not subscribe to tasks, so it must let task anchors through and redraw when a task's status changes.

### 8.4 Automatic assignment

"Automatically assigned" needs a rule, and the safe default is explicit:

- **Explicit.** "Assign to…" on a selection, or `@name` in a comment. Runs at once.
- **Suggested.** A processor (section 5.1) finds work, such as a to-do in a chat, and creates a task in `backlog` with its
  anchor. A person accepts it.
- **Automatic.** The same processor, with a setting on the subject that lets it assign without asking. Off by default, with a
  daily limit.

### 8.5 Steps

Each step ships alone.

1. **Fix what is unsafe or silent today.** Withhold destructive tools in comments, use `findMentions` in comments, say when
   no runner is available, and surface the lost errors of section 2.
2. **`AgentRequest` and one runner.** Move chat, then comments, then meetings onto it. `PendingReply` becomes a view of the
   request. Test: two clients, one closes mid-turn, and the other or EDGE finishes.
3. **Status component** on the request, including "needs you".
4. **Task anchors in documents.** Assign from a selection, animated icon, open the task from it. Story with a scripted agent
   that goes through every state.
5. **Queue for a container.** A companion lists the requests and tasks anchored in the subject, with stop and reorder.
6. **Outline and chat anchors.**
7. **Agent directory** and choosing an agent when assigning.
8. **Processors** and suggested tasks.
9. **Offline claims.**

Steps 1 and 2 come first because the icon is only as truthful as the record behind it.

### 8.6 Decisions needed

1. **Who runs a shared request?**
   1. EDGE when it is available, otherwise the asker's client (recommended: replies survive a closed app).
   2. Always the asker's client, as today.
2. **Whose rights does the agent have?**
   1. The asker's, limited by the surface's policy (recommended for now; no new identity work).
   2. Its own, through `Agent.did`.
3. **How does an agent edit a shared document?**
   1. In place, as today (recommended while EDGE arbitrates).
   2. On a branch that a person merges.
4. **Is a comment that mentions an agent also a task?**
   1. Only when the agent changes something or cannot finish in one turn (recommended).
   2. Always.
