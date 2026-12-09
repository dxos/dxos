# Edge as the single transcript writer

Status: proposal. Spans `dxos/dxos` (plugin-meeting, plugin-calls, `@dxos/pipeline-transcription`) and `dxos/edge`
(calls-service, compute-service).

## Decision sought

Move the writing of a call's transcript from every participant's browser to one writer on edge, in two parts:

- **calls-service** owns the RealtimeKit side. A `TranscriberDO`, one per meeting, joins the meeting as a hidden agent
  participant, receives every speaker's live transcript, and forwards final segments.
- **compute-service** owns the space side. A transcription process, one per meeting, runs in the meeting's space. It
  runs the transcription pipeline (entity extraction included) and appends finished lines to the meeting's transcript
  feed.

Browsers stop writing.

Optionally, in the same change, Start/Stop transcription also switches whether Cloudflare transcribes at all, by
moving participants between two presets (see [Turning transcription off](#turning-transcription-off)).

![Architecture](diagrams/edge-transcript-writer.dx.svg)

## Decisions

| Decision | By | Status |
| --- | --- | --- |
| Hold each line until extraction has run, then append it once. One feed, a few seconds of delay. | user | Decided. |
| Host the pipeline in a compute-service process, which has the space's `Database.Service`, rather than in calls-service. | user | Decided. |
| Put `TranscriptWriter` and the process definition in `@dxos/pipeline-transcription`. edge registers it as a built-in process. | agent | Proposed, below. |

### Proposed: the package

`TranscriptWriter` and `TranscriptionProcess` live in `@dxos/pipeline-transcription`:

1. **It already holds the parts.** `PipelineRuntime`, `runLivePipeline`, the stages, `makeDatabaseLookup` and
   `linkTranscriptMessage` are there.
2. **It runs on a worker.** Its dependencies are `@dxos/echo`, `@dxos/pipeline`, `@dxos/ai`, `@dxos/types` and a few
   utilities. plugin-transcription would bring React and the app framework into compute-service.
3. **It is published.** It is not `private`, so edge can depend on it.
4. **edge already works this way.** compute-service hosts only built-in processes, named by key, because a process
   definition cannot cross the wire. Its registry already imports `SessionProcess` from `@dxos/agent-runtime`.
   `TranscriptionProcess` would be the second process registered the same way.

It adds one dependency, `@dxos/compute`, for `Operation.makeDurable`.

plugin-transcription keeps `EnrichMessage` for linking a single message on demand. It stops being on the live path.

## How it works today

Every participant's browser writes its own speech.

1. Cloudflare transcribes every participant on Workers AI, because calls-service gives everyone the
   `dxos_call_participant` preset, which has `transcription_enabled`. The client cannot change this.
2. Cloudflare sends every segment to every participant. `RealtimeKitTransport` drops the ones whose `peerId` is not
   its own, and `CallManager.transcript` emits only this peer's final segments.
3. plugin-meeting's `CallExtension` hands each segment to a `TranscriptSink` while the call's transcription activity
   is on. The sink resolves the active meeting's feed, links entities (`TranscriptOperation.EnrichMessage`) and
   appends the message.
4. ECHO replicates the feed to the other members of the space.

Start/Stop transcription only decides whether browsers save their segments. Cloudflare transcribes either way.

## Problems this solves

- **Lost speech.** A participant whose app has no plugin-meeting, whose device has not received the meeting yet, or
  who is not a member of the meeting's space has nowhere to write. Their speech is dropped.
- **Many writers.** Each browser appends to the same feed, so ordering across speakers depends on each device's clock
  and sync timing.
- **The toggle misleads.** "Stop transcription" stops saving, not transcribing.

## Proposal

### Components

| Component | Repo | Change |
| --- | --- | --- |
| `TranscriptWriter` | dxos, `@dxos/pipeline-transcription` | New host-independent module: takes speaker segments, dedupes, runs the transcription pipeline (entity extraction included), holds each block until it is final, and appends it. |
| `TranscriptionProcess` | dxos, `@dxos/pipeline-transcription` | New durable process (`Operation.makeDurable`) that runs `TranscriptWriter` against its space. Input: batches of speaker segments, then a stop. |
| compute-service process registry | edge | Registers `TranscriptionProcess` under its key, with `services: true` so the host resolves the space's database, AI and operations. |
| `TranscriberDO` | edge, calls-service | New Durable Object, one per RealtimeKit meeting. Holds the agent socket, maps speakers to identities, and forwards final segments to the process. |
| calls-service API | edge | New routes `POST /transcription/start` and `POST /transcription/stop`, and a read of the current state. |
| `agent` preset | Cloudflare dashboard | New preset for the hidden agent participant. |
| `Transcriber` capability | dxos, plugin-meeting | New: `start(room)`, `stop(room)` and a state atom. `EdgeTranscriber` calls calls-service; `LocalTranscriber` runs `TranscriptWriter` in the browser. |
| plugin-meeting | dxos | The call-menu toggle calls calls-service instead of setting the swarm activity. `CallExtension` stops writing live segments. |
| plugin-calls | dxos | `CallsServiceClient` gains the start/stop calls. |

### Start

1. A participant clicks Start transcription in the call's menu. plugin-meeting resolves the room's meeting, as
   `SetTranscription` does today (D-22), and calls `POST /transcription/start` with the RealtimeKit meeting id, the
   space id and the transcript feed's DXN.
2. calls-service authenticates the caller (`edgeAuth`, account-bound, as every calls route does). It checks the
   caller is a member of the space with `DataService.isSpaceMember`, as discord-service does.
3. calls-service gets the meeting's `TranscriberDO`. If it is already running, the call is idempotent and returns
   its state.
4. The Durable Object spawns the transcription process in the space through compute-service
   (`POST /processes/:spaceId`, `idempotencyKey` set to the meeting id), so a second start reaches the same process.
   The spawn passes the feed DXN and the meeting's `PipelineConfig`.
5. It adds a participant with the `agent` preset and `hidden_participant: true`, then connects to
   `wss://api.realtime.cloudflare.com/agent-ws/v1?subscriptions=transcript,participant` with that participant's
   token. It stores the space, the process id and `connection_id`.

### Each segment

1. The socket delivers `transcript.received` with `text`, `is_final`, `started_at`, `ended_at` and `speaker`.
   The Durable Object ignores partial segments.
2. It maps `speaker` to an identity DID. calls-service already names every participant by the identity DID it
   verified, so the participant record carries the DID.
3. It drops a segment it has already written, keyed on speaker and `started_at`, because events can be delivered
   twice after a Cloudflare restart and carry no segment id.
4. It forwards the segment to the process with `submitInput`, batching what arrives within about 250 ms. Each batch
   carries an idempotency key built from its first segment, so a retried batch is not taken twice.
5. The process pushes each segment into its pipeline as a transcript block (see
   [Entity extraction](#entity-extraction-in-the-pipeline)) and appends each block once it is final.

The Durable Object's queue keeps segments in arrival order, as `TranscriptSink` does in the browser today.

### Stop

`POST /transcription/stop` closes the socket with code `1000`, and the agent leaves the meeting, so its billed minutes
stop. The Durable Object then submits a stop to the process, which drains the pipeline (`LivePipeline.end`), appends
the held blocks, writes the last summary and ends. The same happens when the session ends.

### State the clients see

The transcription activity on the call swarm (`MeetingActivity.TRANSCRIPTION_KEY`) stays the signal that clients
render (the menu's checked state). The client that called start or stop sets it after calls-service answers, so
nothing in the UI reads calls-service directly. If the Durable Object stops on its own (session end, failure), the
activity can be stale until someone toggles it again. See [Open questions](#open-questions).

## Entity extraction in the pipeline

Entity extraction runs as a stage of `@dxos/pipeline-transcription`'s `PipelineRuntime`, inside the transcription
process, not per segment in each browser.

### Today

`CallExtension` calls `TranscriptOperation.EnrichMessage` on each segment before appending it. The operation runs
`linkTranscriptMessage`: it finds proper nouns deterministically, searches the space's people and organizations
(`makeDatabaseLookup`), links a noun only when its top match out-ranks the next, and keeps the rest as candidates.
It sees one segment at a time, and a per-device setting (`TranscriptionCapabilities.Settings.entityExtraction`)
turns it on or off, so participants in one call can disagree.

### With a single writer

The process runs one live pipeline per meeting (`runLivePipeline`), fed by the speaker segments:

| Pipeline input | From |
| --- | --- |
| `block` events | Each final segment, as a `ContentBlock.Transcript` carrying its speaker. |
| `silence` events | A gap in `transcript.received` longer than a threshold, which triggers `on-silence` stages. |
| `lookup` | `makeDatabaseLookup` over the process's `Database.Service`, limited to people and organizations, as `EnrichMessage` does. |
| `stages` | Built with `buildStages` from the meeting's `PipelineConfig`. The `Meeting` preset is `correct`, `extract`, `summarize`. |
| `commit` | The writer's commit function, below. |

The `extract` stage (`makeExtractionStage`) is the windowed form of what `EnrichMessage` does today. It runs per
block over the last 8 blocks with `latest-wins`, so a block whose invocation was interrupted is still covered by the
next one. Its output is a `BlockUpdate` per block: `references`, `candidates`, and `corrected` text with inline links.

The window only schedules the work. `resolveEntities` still reads one block's text at a time, so:

- a name split across two segments is not joined;
- a tie between two matches (two people named Alex) is not broken by a later block naming Alex's organization, and
  stays a candidate.

Resolving against the window is the stage's existing `TODO(LLM seam)`, and is not part of this proposal.

The other stages come with it. `correct` repairs ASR text over the window, and `summarize` patches the `Transcript`
object on silence. The meeting's `PipelineConfig` replaces the per-device setting, so everyone in the call gets the
same transcript.

### Committing into an immutable feed

The stages patch blocks after they arrive, but a feed message cannot change once appended. The writer therefore
holds each block until its per-block stages have run, then appends the final message (decided above):

1. A block enters a pending buffer when its segment arrives, in arrival order, with an empty set of stages that have
   covered it.
2. The writer's commit function receives each run's write, the slice the run covered and the stage that ran. It
   applies each `BlockUpdate` to the pending block, as `makeEchoCommit` applies it to a live object, and only once
   that succeeds records the stage as covering every block in the slice. A per-block stage covers its whole slice in
   one run (extraction skips only blocks already linked), so a run with no updates still counts.
3. A write to `corrected` is applied only if it was derived from the block's current text. Correction and extraction
   are peer stages and run concurrently, so extraction can read a block, await its lookup, and return links over
   text that correction has since changed. Before applying an extraction update, the commit strips its links
   (`[name](echo:…)` back to `name`) and compares the result with the block's current `corrected ?? text`. On a
   mismatch it discards that block's update and leaves the block uncovered by extraction, so catch-up (step 7) runs
   extraction again over the corrected text. A correction update is
   applied only while the block has no `corrected` text yet, which is the text it was computed from. No committed change is overwritten by a write computed from older text.
4. The commit function never fails out of the runtime. It is the writer's own code, so it catches its own errors
   (a storage write failing, for example), retries them a few times, and then marks the slice as failed for that
   stage (step 5). The runtime's own commit-failure log is never reached.
5. A failed run is reported the same way: the runtime hands the writer the stage and the slice it failed on, and the
   writer marks those blocks as failed for that stage. A failed block is final without that stage's updates: its text
   stays unlinked and its proper nouns (`extractProperNouns`, which needs no lookup) become candidates.
6. The writer appends the longest prefix of the pending buffer whose blocks are all final, in arrival order, so a
   later block that finishes first waits for the earlier ones. A block is final once every per-block stage has
   covered it or failed on it.
7. A run can be skipped. Under `latest-wins` the runtime keeps one queued slice and drops older ones, so if one run is
   slow while many blocks arrive, a block can leave the window without any run covering it. The writer therefore runs
   a catch-up pass: a pending block that a stage has neither covered nor failed on, once it is older than the stage's
   window, is run through that stage directly (`stage.run` over the window ending at that block), outside the
   runtime's queue, and recorded the same way.
8. If a block is not final within a latency target (about 5 s, for example because the lookup is slow), it keeps
   waiting, and so does every block after it; the Transcript tab shows nothing for them yet. A later run never
   rewrites a block that has been appended.
9. On stop, the writer runs catch-up over every pending block that is not final, then appends the whole buffer in
   order. A block still not final at that point (catch-up failed or the process is shutting down) gets the failed
   form from step 5.
10. A `transcriptUpdate` (the running summary) is written to the `Transcript` object, which is an ordinary ECHO
   object and can change.

Appending is idempotent across an eviction. The writer gives each block its message id when the block enters the
buffer, and stores the id with the block. It appends a block and then removes it from the buffer; an eviction between
the two leaves a block that is already in the feed, and the feed assigns a repeated append a new sequence rather than
rejecting it. So on restart, before appending anything, the writer reads the feed's tail back to the oldest pending
block's arrival and drops every pending block whose message id is already there.

This needs two changes to `PipelineRuntime`, both in `@dxos/pipeline-transcription`:

- `CommitFn` gains the stage id (`commit(write, window, stageId)`), carried through the runtime's internal `Enriched`
  record, so the writer can tell which stage covered a block.
- A failure hook, `onStageError(stageId, window, cause)`. Today a failed run is logged and swallowed, and its
  telemetry names the stage but not the slice.

The cost is a few seconds of delay before a line appears in the Transcript tab. The pending buffer lives in the
process's Durable Object storage, so an eviction does not lose held lines.

### What the process gets from its host

A compute-service process declared with `services: true` gets the space's service stack: database, AI, credentials
and operations.

- **Lookup.** `makeDatabaseLookup` queries the space directly, so a person added during the call can be linked on
  the next block, with no snapshot to refresh.
- **Append.** The process appends to the feed through `Feed.FeedService` itself, with no operation invocation per
  line.
- **Models.** `extract` needs no model. `correct` uses a model only when given a corrector
  (`correctWithLanguageModel`, `DEFAULT_STAGE_MODEL`), and `summarize` is deterministic until its model seam lands.
  Either reaches the model through the host's AI service.

### Local and edge parity

The same pipeline, stages, config and commit run in the browser host for storybook (below). A story can assert that a
seeded `Person` is linked in the appended messages, with the deterministic `extract` stage and no network. Without a corrector, `correct` runs its deterministic form, as its tests already do.

## Local and storybook testing

Storybook and local development must work with no edge, no RealtimeKit account and no network. The design keeps that
by putting the writer's logic in dxos and making the host swappable.

### One writer, two hosts

`TranscriptWriter` (`@dxos/pipeline-transcription`) holds everything done per segment once its speaker is known:
dedupe on speaker and start time, run the transcription pipeline, hold blocks until final, and append them. It reads
segments from a `TranscriptSource`:

```ts
type SpeakerSegment = { speaker: string; text: string; final: boolean; started: string };
type TranscriptSource = { segments: Stream<SpeakerSegment> };
```

| Source | Host | Used by |
| --- | --- | --- |
| RealtimeKit agent socket, through `TranscriberDO` and `submitInput` | `TranscriptionProcess` in compute-service | Production. |
| `CallManager.simulate` script (`simulatedUtterance`) | `LocalTranscriber` in the browser | Storybook, tests. |
| A scripted array, played on a clock | Either | Unit tests of `TranscriptWriter`, `TranscriptionProcess` and `TranscriberDO`. |

In the browser, `LocalTranscriber` runs `TranscriptWriter` with the story's own space as its database and feed, so a
local run writes exactly the messages the process would. If `@dxos/compute-runtime`'s `ProcessManager` can run a
durable process in the client, `LocalTranscriber` spawns `TranscriptionProcess` itself instead, and the browser and
edge share the process wrapper too. Not checked.

### Which transcriber a story gets

plugin-meeting contributes the `Transcriber` capability, and the call menu's toggle only talks to that capability.

- **Composer** contributes `EdgeTranscriber`.
- **Stories and tests** contribute `LocalTranscriber`, through a plugin option (for example
  `MeetingPlugin.make({ transcriber: 'local' })`) or a `withLocalTranscriber()` decorator. It subscribes to the
  `CallManager`'s simulated utterances and writes them through `TranscriptWriter`.

A story then runs the whole user flow offline: join a simulated call, click Start transcription in the call's menu,
and watch the scripted lines land in the meeting's Transcript tab. A play test asserts on the feed's messages
(speaker, order, no duplicates). This replaces today's `simulatedSink` in `CallExtension`, so simulated calls and live
calls share one write path.

The live Meeting story (preview EDGE, test account) keeps `EdgeTranscriber`, so it exercises the real Durable Object
once it ships. It stays tagged `!test`.

### Edge-side tests

- **`TranscriberDO`** is tested in edge's vitest (Miniflare) with a fake agent socket: a local WebSocket server that
  speaks the `realtimekit.v1` protocol and plays a scripted list of `transcript.received` events, including a
  partial, a duplicate and a disconnect inside the resume grace period. The process is stubbed at the compute-service
  binding, and the test asserts on the batches it receives.
- **`TranscriptionProcess`** is tested in compute-service as its other processes are (`TestProcess`,
  `MandelbrotProcess`): spawn it in a test space, submit scripted batches and a stop, and assert on the feed.

Because the per-segment logic is `TranscriptWriter`, most cases are covered once in dxos. The edge tests cover the
socket, forwarding, process hosting and the routes.

## Turning transcription off

The agent design changes who saves the transcript, not whether Cloudflare transcribes. RealtimeKit transcribes a
participant only when their preset has `permissions.transcription_enabled`. There is no meeting-level switch, and the
client SDK cannot start or stop it.

To make Stop mean "Cloudflare stops transcribing":

1. Add a second preset without transcription and make it calls-service's default.
2. On start, `TranscriberDO` moves every participant to the transcribing preset with `PATCH …/participants/{id}`
   (`preset_name`). On stop, it moves them back. New joiners get whichever preset matches the current state.

The docs do not say whether a preset change applies to a participant already in the meeting or only after they
rejoin. This needs one test against the API before we rely on it. If it needs a rejoin, every participant drops out
of the call briefly on each toggle, and we should not ship it.

## Failure modes

| Case | Result | Mitigation |
| --- | --- | --- |
| The agent socket drops | Events sent while it is out are lost. RealtimeKit holds unsent events for a 5 s resume grace period. | Reconnect with the stored `connection_id` inside the grace period. |
| Cloudflare restarts | Events can arrive twice. | Dedupe on speaker and `started_at`. |
| `submitInput` fails | The batch does not reach the process. | Retry from the Durable Object's queue under the same idempotency key. Persist the queue in Durable Object storage so an eviction does not lose it. |
| The process is evicted | In-memory pipeline state is gone. | Held blocks are in its storage. On restart it rebuilds the window from them; extraction over the window is idempotent (`isLinked`). |
| The space is not replicated to edge | compute-service cannot open it. | The spawn fails, start fails with a clear error, and the client says the space must sync to edge. |
| Nobody stops it | The agent keeps the session alive and keeps billing. | Stop when the last human participant leaves (`participant.leave`). |

## Cost

- The agent is billed as a participant for as long as it is joined. Today's design has no such cost.
- Workers AI transcription cost does not change, unless the preset switch is adopted, in which case it falls to the
  minutes transcription is on.
- Two Durable Objects per meeting while transcribing: `TranscriberDO` and the process host. Requests between them are
  batched (about 250 ms), not per segment.

## Open questions

1. **Which identity writes.** Should the process append as edge's identity, with each message's `sender` naming the
   speaker, or on behalf of the participant who started transcription?
2. **Who may spawn the process.** compute-service's `POST /processes/:spaceId` checks that the caller is a member of
   the space. calls-service calls it service-to-service, so it needs a binding that carries the starting
   participant's identity, or its own grant.
3. **Where the toggle's state lives.** Keep the swarm activity as the UI signal (above), or have clients read the
   Durable Object's state from calls-service so a stopped agent is never shown as running.
4. **Live preset change.** Whether `PATCH participant preset_name` takes effect without a rejoin.
5. **Room membership.** calls-service does not check that a caller may read the space a meeting belongs to (noted
   in its `api.ts`). Start checks space membership, but joining the call itself still does not.
6. **Local process runtime.** Whether `@dxos/compute-runtime`'s `ProcessManager` can host `TranscriptionProcess` in
   the browser, so stories run the process wrapper and not only `TranscriptWriter`.

## Alternatives considered

- **Post-meeting transcription (`transcribe_on_end`) and the `meeting.transcript` webhook.** One writer, no agent
  participant, but nothing is written until the call ends, and Cloudflare stores the transcript for 7 days in its own
  storage, which calls-service blocks today on purpose.
- **Elect one browser as the writer.** No edge work, but the elected browser still needs every participant's
  segments, the meeting and space membership, and a leader handover when it leaves. It keeps every failure mode that
  depends on a device.
- **Keep the current design.** Each participant writes their own speech. Simplest, and correct when every
  participant runs Composer with plugin-meeting and is a member of the space.

## Sources

- [Build an agent](https://developers.cloudflare.com/realtime/realtimekit/agents/get-started/),
  [agent events](https://developers.cloudflare.com/realtime/realtimekit/agents/events/),
  [agent capabilities](https://developers.cloudflare.com/realtime/realtimekit/agents/capabilities/)
- [Transcription](https://developers.cloudflare.com/realtime/realtimekit/ai/transcription/),
  [webhooks](https://developers.cloudflare.com/realtime/realtimekit/webhooks/),
  [edit participant](https://developers.cloudflare.com/api/realtime/kit/meetings/participants/methods/edit/)
- edge `origin/main` `e558124dc`: `packages/services/calls-service/src/worker/api.ts`,
  `packages/services/compute-service/src/processes/registry.ts`, `processes/spawn.ts`,
  `plugins/process-manager-service.ts`, `packages/sdk/edge-protocol/src/services/OperationService.ts`,
  `packages/services/discord-service/src/agent-bot/api.ts`
- dxos: `pipeline-transcription/src/runtime/live.ts`, `pipeline-transcription/src/stages/extraction.ts`,
  `plugin-calls/src/calls/realtime-kit-transport.ts`, `plugin-meeting/src/capabilities/call-extension.ts`,
  `plugin-meeting/src/transcript/transcript-sink.ts`, `sdk/client/src/calls/calls-service-client.ts`
