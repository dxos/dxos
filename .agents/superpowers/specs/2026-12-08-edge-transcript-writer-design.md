# Edge as the single transcript writer

Status: proposal. Spans `dxos/dxos` (plugin-meeting, plugin-calls, plugin-transcription) and `dxos/edge`
(calls-service, compute-service).

## Decision sought

Move the writing of a call's transcript from every participant's browser to one Durable Object in edge's
calls-service. The Durable Object joins the RealtimeKit meeting as a hidden agent participant and receives every
speaker's live transcript. It writes each final segment into the meeting's transcript feed through a compute-service
operation. Browsers stop writing.

Optionally, in the same change, Start/Stop transcription also switches whether Cloudflare transcribes at all, by
moving participants between two presets (see [Turning transcription off](#turning-transcription-off)).

![Architecture](diagrams/edge-transcript-writer.dx.svg)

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
| `TranscriptWriter` | dxos, plugin-transcription | New host-independent module: takes speaker segments, dedupes, maps speakers to identities, runs the transcription pipeline (entity extraction included), and appends ready blocks. Runs in the Durable Object and in the browser. |
| `Transcriber` capability | dxos, plugin-meeting | New: `start(room)`, `stop(room)` and a state atom. `EdgeTranscriber` calls calls-service; `LocalTranscriber` runs `TranscriptWriter` in the browser. |
| `TranscriberDO` | edge, calls-service | New Durable Object, one per RealtimeKit meeting. Holds the agent socket and runs `TranscriptWriter`. |
| calls-service API | edge | New routes `POST /transcription/start` and `POST /transcription/stop`, and a read of the current state. |
| `agent` preset | Cloudflare dashboard | New preset for the hidden agent participant. |
| transcript append operation | dxos, plugin-transcription | An operation that appends segments to a transcript feed, run by compute-service. `EnrichMessage` already exists. |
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
4. The Durable Object adds a participant with the `agent` preset and `hidden_participant: true`, then connects to
   `wss://api.realtime.cloudflare.com/agent-ws/v1?subscriptions=transcript,participant` with that participant's
   token. It stores the space, feed and `connection_id`.

### Each segment

1. The socket delivers `transcript.received` with `text`, `is_final`, `started_at`, `ended_at` and `speaker`.
   The Durable Object ignores partial segments.
2. It maps `speaker` to an identity DID. calls-service already names every participant by the identity DID it
   verified, so the participant record carries the DID.
3. It drops a segment it has already written, keyed on speaker and `started_at`, because events can be delivered
   twice after a Cloudflare restart and carry no segment id.
4. It pushes the segment into the meeting's transcription pipeline as a transcript block (see
   [Entity extraction](#entity-extraction-in-the-pipeline)). The pipeline decides when a block is ready to append.
5. It appends ready blocks through compute-service's `OperationService.invoke`, with the `spaceId`. That request
   gives the append operation `Database.Service` and `Feed.FeedService`.

One queue per Durable Object keeps segments in arrival order, as `TranscriptSink` does in the browser today.

### Stop

`POST /transcription/stop` closes the socket with code `1000`. The agent leaves the meeting, and its billed minutes
stop. The Durable Object also stops when the session ends.

### State the clients see

The transcription activity on the call swarm (`MeetingActivity.TRANSCRIPTION_KEY`) stays the signal that clients
render (the menu's checked state). The client that called start or stop sets it after calls-service answers, so
nothing in the UI reads calls-service directly. If the Durable Object stops on its own (session end, failure), the
activity can be stale until someone toggles it again. See [Open questions](#open-questions).

## Entity extraction in the pipeline

Entity extraction runs as a stage of `@dxos/pipeline-transcription`'s `PipelineRuntime`, inside the single writer,
not per segment in each browser.

### Today

`CallExtension` calls `TranscriptOperation.EnrichMessage` on each segment before appending it. The operation runs
`linkTranscriptMessage`: it finds proper nouns deterministically, searches the space's people and organizations
(`makeDatabaseLookup`), links a noun only when its top match out-ranks the next, and keeps the rest as candidates.
It sees one segment at a time, and a per-device setting (`TranscriptionCapabilities.Settings.entityExtraction`)
turns it on or off, so participants in one call can disagree.

### With a single writer

The writer runs one live pipeline per meeting (`runLivePipeline`), fed by the speaker segments:

| Pipeline input | From |
| --- | --- |
| `block` events | Each final segment, as a `ContentBlock.Transcript` carrying its speaker. |
| `silence` events | A gap in `transcript.received` longer than a threshold, which triggers `on-silence` stages. |
| `lookup` | An `EntityLookup` over the space's people and organizations. |
| `stages` | Built with `buildStages` from the meeting's `PipelineConfig`. The `Meeting` preset is `correct`, `extract`, `summarize`. |
| `commit` | The writer's commit function, below. |

The `extract` stage (`makeExtractionStage`) is the windowed form of what `EnrichMessage` does today. It runs per
block over the last 8 blocks with `latest-wins`, so a name split across two segments, or one that only becomes
unambiguous later in the window, still links. Its output is a `BlockUpdate` per block: `references`, `candidates`,
and `corrected` text with inline links.

The other stages come with it. `correct` repairs ASR text over the window, and `summarize` patches the `Transcript`
object on silence. The meeting's `PipelineConfig` replaces the per-device setting, so everyone in the call gets the
same transcript.

### Committing into an immutable feed

The stages patch blocks after they arrive, but a feed message cannot change once appended. The writer therefore
holds each block until its per-block stages have run, then appends the final message:

1. A block enters a pending buffer when its segment arrives.
2. The commit function applies each `BlockUpdate` to the pending block, as `makeEchoCommit` applies it to a live
   object.
3. A block is appended once it has left the extraction window, or after a short timeout (about 5 s) so a quiet
   speaker's last line is not held back.
4. A `transcriptUpdate` (the running summary) is written to the `Transcript` object, which is an ordinary ECHO
   object and can change.

The cost is a few seconds of delay before a line appears in the Transcript tab. The alternative, appending raw
lines at once and writing enrichment to a second annotations feed keyed by message id, shows lines sooner but makes
every reader merge two feeds. See [Open questions](#open-questions).

### Where the lookup and the models run

The pipeline itself needs no database; its two outside needs are the lookup and the model calls.

- **Lookup.** On start, the writer loads the space's people and organizations once (names and DXNs) through a
  compute-service operation, and builds an in-memory `EntityLookup` that applies the same ranking rule as
  `makeDatabaseLookup`. It reloads on a timer so a person added during the call can be linked. Searching the space
  through an operation per noun would also work but costs one invocation per name.
- **Models.** `extract` needs no model. `correct` uses a model only when given a corrector
  (`correctWithLanguageModel`, `DEFAULT_STAGE_MODEL`), and `summarize` is deterministic until its model seam lands.
  On edge the writer reaches a model through ai-service, which compute-service already binds (`AiServiceBinding`).

### Local and edge parity

The same pipeline, stages, config and commit run in the browser host for storybook (below). A story can assert that a
seeded `Person` is linked in the appended messages, with the deterministic `extract` stage and no network. Without a corrector, `correct` runs its deterministic form, as its tests already do.

## Local and storybook testing

Storybook and local development must work with no edge, no RealtimeKit account and no network. The design keeps that
by putting the writer's logic in dxos and making the host swappable.

### One writer, two hosts

`TranscriptWriter` (plugin-transcription) holds everything the Durable Object does per segment: drop partials, dedupe
on speaker and start time, map the speaker to an identity, run the transcription pipeline, and append ready blocks. It reads segments
from a `TranscriptSource`:

```ts
type SpeakerSegment = { speaker: string; text: string; final: boolean; started: string };
type TranscriptSource = { segments: Stream<SpeakerSegment> };
```

| Source | Host | Used by |
| --- | --- | --- |
| RealtimeKit agent socket (`transcript.received`) | `TranscriberDO` on edge | Production. |
| `CallManager.simulate` script (`simulatedUtterance`) | `LocalTranscriber` in the browser | Storybook, tests. |
| A scripted array, played on a clock | Either | Unit tests of `TranscriptWriter` and of `TranscriberDO`. |

The append operation is an ordinary `Operation`. On edge, compute-service runs it. In the browser, the
`OperationInvoker` runs it against the story's own space, so a local run writes exactly the messages edge would.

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

`TranscriberDO` is tested in edge's vitest (Miniflare) with a fake agent socket: a local WebSocket server that speaks
the `realtimekit.v1` protocol and plays a scripted list of `transcript.received` events, including a partial, a
duplicate and a disconnect inside the resume grace period. The append operation is stubbed at the
`OperationService` binding, and the test asserts on the calls it receives. Because the per-segment logic is
`TranscriptWriter`, most cases are covered once in dxos, and the edge test only covers the socket, the Durable
Object's storage and the routes.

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
| compute-service fails an append | The segment is not written. | Retry from the Durable Object's queue. Persist the queue in Durable Object storage so an eviction does not lose it. |
| The space is not replicated to edge | compute-service cannot open it. | Start fails with a clear error, and the client says the space must sync to edge. |
| Nobody stops it | The agent keeps the session alive and keeps billing. | Stop when the last human participant leaves (`participant.leave`). |

## Cost

- The agent is billed as a participant for as long as it is joined. Today's design has no such cost.
- Workers AI transcription cost does not change, unless the preset switch is adopted, in which case it falls to the
  minutes transcription is on.
- One compute-service invocation per final segment. Batching a few segments per invocation is the obvious lever if
  this shows up.

## Open questions

1. **Which identity writes.** compute-service binds an operation to "the invoking agent process's working set" for the
   space. Should segments be appended as edge's agent identity, with each message's `sender` naming the speaker, or
   on behalf of the participant who started transcription?
2. **Is the transcript operation available on edge.** compute-service resolves operation keys to plugin bundles
   published to registry-service. plugin-transcription's bundle has to be published for `EnrichMessage` and the
   append operation to resolve. Not checked.
3. **Where the toggle's state lives.** Keep the swarm activity as the UI signal (above), or have clients read the
   Durable Object's state from calls-service so a stopped agent is never shown as running.
4. **Live preset change.** Whether `PATCH participant preset_name` takes effect without a rejoin.
5. **Room membership.** calls-service does not check that a caller may read the space a meeting belongs to (noted
   in its `api.ts`). Start checks space membership, but joining the call itself still does not.
6. **Hold or annotate.** Hold blocks until extraction has run (a few seconds of delay, one feed), or append raw
   lines at once and write enrichment to a second annotations feed (no delay, two feeds to merge).
7. **Pipeline host on edge.** The Durable Object runs the pipeline and reaches the database through operations. A
   long-running compute-service process with its own `Database.Service` would avoid the entity snapshot, if
   compute-service can host one per meeting. Not checked.
8. **Package for `TranscriptWriter`.** plugin-transcription (where `EnrichMessage` lives) or
   `@dxos/pipeline-transcription` (where entity linking lives). edge consumes either as a published `@dxos` package.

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
  `packages/sdk/edge-protocol/src/services/OperationService.ts`,
  `packages/services/discord-service/src/agent-bot/api.ts`
- dxos: `plugin-calls/src/calls/realtime-kit-transport.ts`, `plugin-meeting/src/capabilities/call-extension.ts`,
  `plugin-meeting/src/transcript/transcript-sink.ts`, `sdk/client/src/calls/calls-service-client.ts`
