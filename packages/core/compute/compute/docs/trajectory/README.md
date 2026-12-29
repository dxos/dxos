# Trajectories (`@dxos/compute`)

`@dxos/compute/Trajectory`, `@dxos/compute/Reducer` and `@dxos/compute/Transcript`: an agent conversation stored as an append-only log of immutable `Trajectory.Event` objects in one ECHO feed.
Nothing in the log is ever edited; every view of the conversation is derived from it by a reducer.

- `Trajectory.Event` has `sender` (`role`: `user` | `assistant` | `tool` | `event`, plus optional `identity`,
  `subject`, `name`), optional `thread` and `prev`, `created`, and a tagged `payload`.
- `Reducer.thread` renders the conversation for the UI, `Reducer.session` gives the agent process its state, and
  `Reducer.prompt` builds what is sent to the model.
- Every reducer is a left fold, so `Reducer.run(reducer, tail, checkpoint)` resumes from a saved `Checkpoint` and folds
  only the newer events.
- Threads and turns nest: each records its parent, merges into it when it ends, and `Reducer.promptFor(state, thread)`
  builds the prompt a turn in that thread sends.

## Several writers on one feed

Reducers fold the feed in **local order**: the order this replica stored events in, read with a walk of every branch
(`Feed.walk` with `branch: 'all'`) and resumed from `Feed.getLocalCursor`. Unlike the feed position EDGE assigns, local order never changes under a
reader, so a checkpoint stays valid while sync places other writers' events. An event that syncs in later is folded
after everything already stored. Three rules follow:

- **What a turn saw is its `from.event`.** A harness writes the last event it folded there. `promptFor` keeps only
  the parent entries placed at or before that event, so an event that arrives later never enters a running turn's
  prompt.
- **A merge onto entries the turn never saw is stale.** `PromptState.stale` lists, for each such turn or fork, the
  source events it missed. The merge still happens, and the harness decides whether to accept, re-run or correct.
- **The first consume a replica folds claims the message.** A later consume of the same message is listed in
  `SessionState.rejected`, and it changes neither the prompt nor the UI. Two replicas can each see their own consume
  first; the agent runtime avoids that by running one process per chat. A harness that races another writer must
  also check which consume EDGE confirmed first.

If a thread merges while a turn inside it is still running, the thread is kept frozen until that turn ends, so the
turn's prompt does not change under it.

## Storage and loading

`@dxos/assistant`'s `TrajectoryStore` is the only code that reads or writes a chat feed.

- **Legacy feeds load as events.** A feed written before events existed holds `Message`, `AiContext.Binding`,
  `Alarm` and `SessionLink` records with queue annotations. `Legacy.toEvents` converts them in memory: a user
  message becomes a `message` plus the `promptConsume` that took it, a binding becomes `contextBind`/`contextUnbind`,
  an alarm becomes `alarmSet` (and `alarmFire` once consumed), and a link becomes a `fork`. Rewound lineage is dropped
  with `Feed.history`. Nothing writes legacy records any more, and nothing rewrites old feeds.
- **Checkpoints are cached in SQLite.** `TrajectoryCache.load(feed, reducer)` keeps one row per trajectory and reducer
  (`trajectory_checkpoint`), holding the encoded state, the head event and the event count. A load reads only the
  events after the head in local order and folds them onto the stored state. If the head is gone or the state no
  longer decodes, it refolds the whole feed. The process also keeps the last checkpoint it folded, so a load reads
  only the new events and decodes nothing, with or without SQLite. Saving encodes the whole state, so it is batched: a
  checkpoint is saved once 64 events, or an eighth of those it was last saved with if that is more, have been folded
  since the last save. A restarted process refolds at most those.
- **The agent and the chat share one cache.** SQLite is the device's, served by the client services host. An agent
  process takes it as an optional service, and the chat view loads its `thread` and `session` checkpoints from it
  with `TrajectoryCache.loadAt`, then follows the feed with a live walk from the cursor they stop at. So a chat whose
  agent runs on the same device opens from what the agent already folded, and one whose agent runs elsewhere builds
  the same checkpoints itself.
- **Reducers fold a batch in one pass.** `Reducer.run` hands the batch to a reducer's `fold`, which copies the state
  once and updates the copy in place, so a long fold stays linear while the state passed in is left as it was.
- **An interrupted turn is redelivered.** A turn consumes its queued prompt when it begins. If the turn is
  interrupted (its process stops or restarts), it writes no `turnEnd` and stays open, and
  `SessionStore.loadPending` lists the prompt as pending again. A rehydrated process redelivers it:
  `resumeInterrupted` closes the dead turn as interrupted, so its partial output joins the conversation, and the new
  turn does not consume the prompt a second time. A freshly spawned process, which is what the user's stop leads to,
  acks what it inherits instead, and acking closes the turn the same way.
- **A turn is one batched append.** Producers write a turn's events through `TrajectoryStore.turn` or
  `beginTurn` → `promptEvents` → `appendMessages` → `endTurn`. Each call is a single `Feed.append`, so a turn costs a
  handful of writes however many events it holds.

Measured with `DX_BENCH=1` (`TrajectoryStore.bench.test.ts`, in-memory database, 5 events per turn, indexing off).
"Turn reads" is what a turn does before calling the model: `SessionStore.loadState`, which loads all three reducers and
builds the history.

| Turn reads                                         | 100 turns            | 1,000 turns          | 5,000 turns            |
| -------------------------------------------------- | -------------------- | -------------------- | ---------------------- |
| First open on a device (no checkpoint)             | 195 ms               | 1.58 s               | 7.3 s                  |
| Reopen after a restart (stored checkpoints)        | 106 ms               | 657 ms               | 3.6 s                  |
| Next turn, nothing new                             | 54 ms                | 81 ms                | 288 ms                 |
| Next turn, one new turn folded                     | 53 ms                | 57 ms                | 90 ms                  |
| Legacy chat, first open                            | 556 ms               | 4.9 s                | 26 s                   |
| Legacy chat, next turn                             | 55 ms                | 49 ms                | 117 ms                 |
| One whole turn (reads, fork, prompt, answer, end)  | 70 ms                | 72 ms                | 153 ms                 |
| Folding every event (`prompt`/`thread`/`session`)  | 5 / 2 / 0.7 ms       | 38 / 19 / 14 ms      | 223 / 104 / 80 ms      |

A first open reads the whole feed once (3.0 s for 25,000 events) and happens once per conversation and device; the
three reducers share that read. After it, a turn reads only what is new: the events after the checkpoint's cursor, and
the feed's last event to check the cursor still stands. Both are walks of every branch, bounded by the cursor or by a
limit. "One whole turn" is everything a turn producer writes through `TrajectoryStore.turn`, including the fork of
the turn's branch, which waits for the store.

## Sample trajectories

The samples are built and asserted, output for output, in [`src/trajectory/samples.test.ts`](../../src/trajectory/samples.test.ts).

### 1. A chat turn with a tool call and a prompt typed mid-turn

Each turn is a thread, and a thread is a branch of the feed: `turnBegin` is the base of the turn's branch, forked from
its parent thread, and records in `from` the parent and the last event the turn could see. Every event the turn
produces continues that branch; the `thread` column names it by its `turnBegin`. `turnEnd`, the branch's last event,
merges the turn into its parent as one block, so turns from two writers never interleave. An agent writes only on its
own branches, never on main.

| #   | sender     | thread | payload                                                    |
| --- | ---------- | ------ | ---------------------------------------------------------- |
| 1   | user alice |        | `message` "What is the weather in Oslo?"                   |
| 2   | assistant  | #2    | `turnBegin { model, from: { event: #1 } }`                 |
| 3   | assistant  | #2     | `promptConsume { message: #1 }`                            |
| 4   | assistant  | #2     | `message` toolCall `weather({"city":"Oslo"})`              |
| 5   | user alice |        | `message` "And in Bergen?" (typed mid-turn)                |
| 6   | tool       | #2     | `message` toolResult "12°C, rain"                          |
| 7   | assistant  | #2     | `message` "Oslo is 12°C with rain."                        |
| 8   | assistant  | #2     | `turnEnd { finishReason: 'stop' }`                         |
| 9   | assistant  | #9    | `turnBegin { model, from: { event: #8 } }` (the next turn) |
| 10  | assistant  | #9     | `promptConsume { message: #5 }`                            |

While turn #2 runs, the main prompt is empty and `Reducer.promptFor(state, #2)` is what the turn sends. #8 merges it into
main as one block, and the follow-up typed during the turn stays held, so the prefix the running turn sent never
changes:

```text
user: What is the weather in Oslo?
assistant: toolCall
tool: toolResult
assistant: Oslo is 12°C with rain.
```

`Reducer.promptFor(state, #9)` after #10 is those four lines followed by `user: And in Bergen?`. It only extends the
prompt, so the provider's prompt cache covers everything sent before.

`Reducer.session` after #8: `queue` is `[#5]` and `turns` is empty. `Reducer.thread` shows #5 where it was typed, as
`queued`, until #10 moves it to the end as `consumed` in thread #9, the position the model sees it at. After #10 it
lists #1, #4, #6, #7 in thread #2, then #5 in thread #9.

### 2. An alarm, a subagent thread and a compaction

| #   | sender       | thread | payload                                                                   |
| --- | ------------ | ------ | ------------------------------------------------------------------------- |
| 1   | user alice   |        | `message` "Watch CI and tell me what fails."                              |
| 2   | assistant    |        | `promptConsume { message: #1 }`                                           |
| 3   | assistant    |        | `alarmSet { wakeAt, message: 'check CI' }`                                |
| 4   | assistant    | #4    | `threadOpen { mode: 'fresh', purpose: 'triage failures' }`                |
| 5   | assistant    | #4     | `message` "Reading the failing logs."                                     |
| 6   | event alarm  |        | `alarmFire { alarm: #3 }`                                                 |
| 7   | event alarm  |        | `message` "CI finished: 2 failures."                                      |
| 8   | assistant    | #4     | `threadMerge { mode: 'summary', summary }`                                |
| 9   | assistant    |        | `compact { from: #1, to: #7, summary }`                                   |

`Reducer.prompt` after #8. The subagent's own work (#5) stays in its thread, and only its summary reaches the main
prompt:

```text
user: Watch CI and tell me what fails.
event: CI finished: 2 failures.
event: Both failures are a flaky echo test.
```

After #9 the range #1–#7 is replaced by its summary. This is the one event that rewrites the prompt rather than
extending it:

```text
event: Alice asked to watch CI; it finished with 2 failures.
event: Both failures are a flaky echo test.
```

`Reducer.session` after #8: no pending alarms, and thread #4 is `merged`.

### 3. Two harnesses race for one prompt while a notice syncs in

A laptop and an EDGE agent share the feed, and both see #1 as their head.

| #   | sender           | thread | payload                                                           |
| --- | ---------------- | ------ | ----------------------------------------------------------------- |
| 1   | user alice       |        | `message` "Summarise the design doc."                             |
| 2   | assistant laptop | #2    | `turnBegin { model, from: { event: #1 } }`                        |
| 3   | assistant edge   | #3    | `turnBegin { model, from: { event: #1 } }`                        |
| 4   | assistant laptop | #2     | `promptConsume { message: #1 }` (folded first, so it wins)        |
| 5   | assistant edge   | #3     | `promptConsume { message: #1 }` (rejected)                        |
| 6   | assistant edge   | #3     | `turnEnd { finishReason: 'other', error }`                        |
| 7   | event alarm      |        | `message` "CI is green." (lands on main while the laptop runs)    |
| 8   | assistant laptop | #2     | `message` "It replaces messages with one event log."              |
| 9   | assistant laptop | #2     | `turnEnd { finishReason: 'stop' }`                                |

The edge harness sees #5 in `Reducer.session`'s `rejected` and ends its turn without calling the model. The laptop's
turn sent only `user: Summarise the design doc.`, because #7 came after its `from.event`. #9 merges the turn after
#7:

```text
event: CI is green.
user: Summarise the design doc.
assistant: It replaces messages with one event log.
```

The merge is recorded as `stale: { #2: [#7] }`, so the harness knows its answer did not take the notice into account.
