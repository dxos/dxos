# @dxos/observability

## 0.18.0

### Patch Changes

- 64206bc: Turning telemetry off now stops this device's exporters and writes its opt-out flag whatever changed the setting, including settings sync from another device, and one exporter that fails to shut down no longer leaves the others sending. Exporters in a dedicated worker read the flag only at startup, so they stop after the next reload; on a device whose setting already read off, the first launch after this update still exports from the worker.
- Updated dependencies [05d19a3]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [d6ea4ea]
- Updated dependencies [12ba949]
- Updated dependencies [a5df320]
- Updated dependencies [1ae3f18]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [0665bc9]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [48c6e00]
- Updated dependencies [d57c4d2]
- Updated dependencies [94efc6d]
- Updated dependencies [b382ee0]
- Updated dependencies [02584ce]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/client@0.18.0
  - @dxos/async@0.18.0
  - @dxos/client-protocol@0.18.0
  - @dxos/config@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/tracing@0.18.0
  - @dxos/context@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/log@0.18.0
  - @dxos/log-store-idb@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Patch Changes

- 6a37f4b: PostHog events no longer carry a space invitation code in `$current_url`, `$referrer` or their `$initial_*` forms. `@dxos/observability/OtelProxy` forwards OTLP from a Cloudflare Worker to PostHog with the project token. The `ResetDialog` stack trace scrolls inside the dialog instead of running past its edge.
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [a458aef]
- Updated dependencies [d338edb]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [782ee41]
- Updated dependencies [d7dc2fc]
- Updated dependencies [04d5fb1]
- Updated dependencies [034e231]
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
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [ece15ab]
- Updated dependencies [9471682]
- Updated dependencies [074e3e6]
- Updated dependencies [0d3e4cf]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [392bed0]
- Updated dependencies [c9c3867]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [2cebedc]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [3d06043]
- Updated dependencies [b8e76f9]
- Updated dependencies [b159f41]
- Updated dependencies [97de470]
- Updated dependencies [901c1e4]
- Updated dependencies [e50d1e5]
- Updated dependencies [df65316]
  - @dxos/echo@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/client@0.17.0
  - @dxos/context@0.17.0
  - @dxos/client-protocol@0.17.0
  - @dxos/util@0.17.0
  - @dxos/async@0.17.0
  - @dxos/config@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/tracing@0.17.0
  - @dxos/log@0.17.0
  - @dxos/log-store-idb@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- @dxos/echo@0.16.0
  - @dxos/client@0.16.0
  - @dxos/client-protocol@0.16.0
  - @dxos/config@0.16.0
  - @dxos/async@0.16.0
  - @dxos/context@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/log@0.16.0
  - @dxos/log-store-idb@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/tracing@0.16.0
  - @dxos/util@0.16.0
  - @dxos/protocols@0.16.0

## 0.15.0

### Patch Changes

- cd70a43: Move Effect from 4.0.0 to 4.0.4. In 4.0.0, `PartitionedSemaphore` lost its only permit once about a thousand waiters were queued, because each release resumed the next waiter on the same stack until it overflowed. The OPFS SQLite client guards its connection with that semaphore, so a statement backlog behind one index transaction left every later statement and query waiting forever.

  Effect 4.0.4 follows the current OpenTelemetry GenAI conventions, so model-call spans carry the serving product as `gen_ai.provider.name` instead of `gen_ai.system`. `ChatCompletionsAdapter` reports it under the new key, and `AiObservability` reads it from there, so `$ai_provider` on PostHog events keeps its value. `ChatCompletionsClientConfig.provider` is now required: it no longer falls back to the API format, which named an OpenAI-compatible server `openai`.

  The `effect` patch is dropped: 4.0.4 ships the `DecisionModel` image support it added.

- ad4c7cf: PostHog error tracking no longer records "ResizeObserver loop completed with undelivered notifications". The browser raises it without a stack and delivers the skipped notifications on the next frame, so there is nothing to act on. An exception event is dropped only when every exception in it is this message, and a `before_send` passed through the PostHog config still runs.
- afba7ce: Session replay no longer keeps removed DOM alive. An element whose direct child is an iframe is left out of recordings, since the recorder never releases a cross-origin iframe removed along with an ancestor, and that iframe kept the whole removed tree in memory. `<body>` is always recorded, and an iframe given the `ObservabilityExtension.PostHog.REPLAY_IFRAME_CLASS` class is recorded with its content.
- Updated dependencies [9b2a2c0]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [0420f87]
- Updated dependencies [1e9c017]
- Updated dependencies [16bde33]
- Updated dependencies [ef9aea9]
- Updated dependencies [37edd53]
- Updated dependencies [7b47951]
- Updated dependencies [2b6a93a]
  - @dxos/echo@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/async@0.15.0
  - @dxos/client@0.15.0
  - @dxos/client-protocol@0.15.0
  - @dxos/config@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/tracing@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/log@0.15.0
  - @dxos/log-store-idb@0.15.0
  - @dxos/node-std@0.15.0

## 0.14.0

### Minor Changes

- 1fe9218: Skill hooks can now run in the background: an end-request `Skill.Hook` with `async: true` no longer holds up the request, and the agent process waits for it before finishing. Composer uses this for an opt-in **Report agent struggles** assistant setting (telemetry must also be on): a small model reviews each turn and, when the agent struggled because of its instructions or tools, the conversation is uploaded and an `agent_struggle` analytics event is emitted. `Observability.support` gains `uploadNdjson(ndjson, kind)` for uploading caller-built NDJSON bundles.

### Patch Changes

- 1819960: Invitation spans are no longer lost to sampling. Tail sampling now keeps every span marked `dxos.sampling.keep`, and both the host's `handleInvitationFlow` span and the guest's `acceptInvitation` span carry that mark, so short invitation flows are no longer dropped 70% of the time. The host span also records `ctx.outcome` when it ends.
- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
  - @dxos/echo@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/client@0.14.0
  - @dxos/client-protocol@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/config@0.14.0
  - @dxos/async@0.14.0
  - @dxos/context@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/log@0.14.0
  - @dxos/log-store-idb@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/tracing@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [32f32a0]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [2e96a73]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [c7cc480]
- Updated dependencies [8980a93]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [7715216]
- Updated dependencies [1737cad]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [4f8e566]
- Updated dependencies [a449958]
  - @dxos/echo@0.13.0
  - @dxos/util@0.13.0
  - @dxos/client@0.13.0
  - @dxos/client-protocol@0.13.0
  - @dxos/async@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/tracing@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/config@0.13.0
  - @dxos/log-store-idb@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/node-std@0.13.0

## 0.12.0

### Minor Changes

- 577b434: Report spaces and invitations as product events however they start. On the `trace.events` channel, the client emits `client.space.create` and `client.invitation.create` (resumed invitations are not reported again), and the invitation services emit `client.invitation.admit` for each guest a host admits and `client.invitation.accept` when a guest is admitted, so each success is reported once across tabs and reloads. Events cover both space and device invitations, and their names are exported once as `ClientTraceEvents` from `@dxos/client-protocol`. `spaces.create` takes an `origin` option (`unknown` when not given) that `space.create` carries as a property; the app's own default, settings and mirror spaces pass `system`, and the space plugin's create operation passes the origin it was invoked under. The new `ObservabilityProvider.SpaceEvents` data provider reports them as `space.create`, `space.share`, `space.admit`, `space.join`, `identity.device.invite`, `identity.device.admit` and `identity.join`.
- 497caab: Report every write to a space as a product event, however it happened, with whether it was a person's action. ECHO emits vendor-neutral events on a new `trace.events` channel in `@dxos/tracing` for adds and removes of objects and relations, persisted types, and feed appends, named by `Database.TraceEvents`. Each carries an origin: `user` for a person's own action, `system` for everything else (agents, syncs and imports, seeding, automation), or `unknown` when nothing attributed the write, so unattributed call sites stay visible. The origin is passed with the new `origin` write option or provided once as `Database.Origin`, and replaces the `track` add option. Operations the app framework's invoker runs are attributed to the `user`, trigger runs and operations in an agent's conversation to the `system`, and each process passes its origin to the operations it invokes. The new `ObservabilityProvider.ObjectEvents` data provider reports every write as `space.object.add`, `space.object.remove`, `space.relation.add`, `space.relation.remove`, `space.type.add` or `space.feed.append`, with the `origin` as a property.
- 3124a68: Metrics forwarded to an observability worker are aggregated per series and posted as one `otel-metric-batch` message per second instead of one `otel-metric` message per call; `OtelMetricsSink.Sink.append` now takes that batch. Breaking for anyone posting `otel-metric` records to the sink directly.
- 4560ba3: Metrics can now be observed rather than pushed. `trace.metrics.observe(name, callback, data)` and `observability.metrics.observe(...)` register a callback that is read once per export interval and return a cleanup function, which is the correct instrument for any "current value" metric — a pushed gauge only lands in the export windows its producer happens to tick in, so a producer on a slower cadence than the exporter leaves the series full of gaps. Observations registered before a collector attaches are replayed to it, so SDK code can register at startup, and `RemoteMetrics.unregisterProcessor` detaches a collector on shutdown so a closed one neither keeps receiving samples nor double-reports alongside its replacement.

  Metric instruments now carry `unit` and `description`, supplied via the new fourth `meta` argument on `gauge`/`increment`/`distribution`/`observe`.

  New client metrics: `dxos.client.spaces.count` / `.ready.count`, `dxos.echo.documents.count{location}` and `dxos.echo.documents.unsynced.count`, and `dxos.client.runtime.memory.bytes{scope}` — the last reporting cross-realm usage via `measureUserAgentSpecificMemory`, which is the only way to see shared and dedicated worker heaps. The existing heap gauges keep their names but are now observed with declared `By` units, and the `dxos.client.space.*` gauges report device-wide totals instead of carrying a per-space `key` attribute that cost one series per space.

  Three fixes to the OTLP metrics exporter: it now requests **delta** temporality, so a client reload is no longer read downstream as a counter reset; the metrics resource no longer carries `session.id`, which minted a new time series on every page load; and instruments are cached instead of re-created on every sample.

  Adds sync-timing metrics: `dxos.echo.sync.episode.duration` (how long a client takes to reach a synced state) and `dxos.echo.sync.stalled.duration` (how long it has made no progress). Both are needed — a client that never finishes syncing records no duration at all, so the stall gauge is what makes it visible.

  Adds runtime responsiveness metrics: `dxos.client.runtime.eventLoop.lag` reports the peak time a timer fired behind schedule per export window (per realm, so the tab and the workers are separable), and `@dxos/worker-framework`'s `RpcTiming` now publishes `dxos.rpc.queueWait.duration` and `dxos.rpc.service.duration`. Queue wait is the cross-thread signal — time a message spent waiting for the receiving thread rather than time spent working — which makes a blocked worker visible without instrumenting it.

  Breaking for anyone implementing the observability extension API directly: the `metrics` kind now requires an `observe` method.

- 5ae704b: `@dxos/observability` exposes one entrypoint per namespace (`/Observability`, `/ObservabilityExtension`, `/ObservabilityProvider`, `/ObservabilityClientProvider`, `/AiObservability`, `/OtelLogSink`, `/OtelMetricsSink`, `/OtelSpanSink`), and the `dxos-subpath-imports` lint rewrites barrel imports onto them, so a consumer no longer pulls the whole package into its eager graph. The barrel keeps exporting the first four. The AI sink and the `Otel*Sink` trio are standalone entrypoints off the barrel, since only a lazily activated capability and the log-writer worker use them.

  Breaking: the providers that reach `@dxos/client` moved from `ObservabilityProvider.Client` to `ObservabilityClientProvider.Client`, and `eventLoopLagProvider` to `ObservabilityProvider.EventLoopLag`.

  `dxos-subpath-exports` now resolves a `dist-runtime` package's entrypoints from `types` when the toolbox has stripped `source`, so the barrel-versus-subpath check runs for those packages too; it caught `@dxos/sql-sqlite` missing `SqlExport` from its barrel.

- 242faca: Add `OtelLogSink` (`@dxos/observability/OtelLogSink`) and an `observabilityWorker` option on the Otel extension: OTLP log export can now run in the observability worker, on its own event loop, so a realm blocked by a long synchronous task keeps exporting the lines it logs in near-real-time. `OtelLogs` gains an `emit()` seam and stamps records with the producing log call's timestamp.
- 8d62799: Metric export can now run in the observability worker: `OtelMetricsSink` (`@dxos/observability/OtelMetricsSink`) hosts the `MeterProvider` and export timer, fed by instrument calls the producing realm forwards synchronously (`RemoteMetricsForwarder`, active when the Otel extension's `observabilityWorker` option is set). A realm blocked by a long synchronous task keeps landing datapoints. Observable gauges are sampled producer-side on a timer and forwarded as plain gauges.
- 6eaddf3: Span export can now run in the observability worker: `OtelSpanSink` (`@dxos/observability/OtelSpanSink`) hosts the batch processor and OTLP exporter, fed by ended spans the realm's tracer provider forwards via `PortSpanProcessor` (active when the Otel extension's `observabilityWorker` option is set). Sampling, span IDs, and context propagation stay in the producing realm; only batching and export move out, so spans ended by code inside a long synchronous task export while the realm is still blocked.
- a78a66d: AI model calls, tool calls, and conversation turns are reported to LLM analytics. `@dxos/observability` gains an `ai` extension kind: `AiObservability` reads the finished `gen_ai.*` spans, applies the capture policy (nothing while telemetry is off; the prompt, the response, and the tool names only for a space its `allowContent` predicate accepts), and reports `Inference`, `Turn`, and `ToolCall` records. The PostHog extension maps them onto `$ai_generation`, `$ai_trace`, and `$ai_span`, with prompt-cache token counts and the streaming flag. Conversation content never reaches a trace backend: every OTLP export strips it from the span, and the span itself stays in the trace.

  Traces are complete and attributable. The compute runtime opens a span around every handler dispatch, spawn, hydrate, operation invoke, trigger invocation, and layer materialization, and an alarm or child event runs with the process's own context rather than under the span that scheduled it, so a model call fired from an alarm exports under its turn. Every span carries the identity as `did` in the tab and in the dedicated worker, and `spaceId` wherever the work is scoped to one space: ECHO, the feed store, the index engine, and the process runtime. Logs carry the active trace and span ids in the browser and in node, and a warning or error log promotes its trace through the tail sampler.

  Breaking: `ProcessContext.setAlarm` returns an `Effect` and must be yielded. `SpanAttributes` in `@dxos/effect` holds the shared attribute keys, `Database.withSpaceId` stamps the current database's space on the spans below it, and `EffectEx.contextWithoutParentSpan<R>()` captures a context for work dispatched later.

- 78a3bd7: Replace survey-based feedback capture with PostHog Support tickets.

  The feedback panel now has a single submit that files the report through the support service, which creates the PostHog ticket anchoring its telemetry (session replay, events, errors, debug logs) and opens the public Discord help thread. The crash dialog files through the same path. The GitHub-issue action and the separate PostHog/Discord submit buttons are gone.

  Breaking, `@dxos/observability`: the `feedback` extension kind and `observability.feedback.captureUserFeedback` are replaced by a `support` kind supplying what only the browser knows — `uploadLogs()`, `sessionContext()`, and `flushLogs(attributes)` — with the ticket itself filed by the service. `Extension.initialize` now receives an `ExtensionContext`, and `setTags` takes an optional kind so tags can be scoped to one signal.

  Breaking, `@dxos/plugin-support`: `FeedbackForm.Submit` replaces `SubmitPosthog` / `SubmitGitHub` / `SubmitDiscord` and renders the public-posting notice itself, so no caller can post publicly without showing it. A new `@dxos/plugin-support/SupportService` subpath carries the service client (endpoint plus the two submits) apart from the operation definitions, keeping them off consumers' eager boot graph.

- 059900a: Observability now works outside the browser. Three internal specifiers — storage, OTel traces, and the PostHog transport — resolve per condition through package `imports`, so a node host gets the node half where it used to inline the browser stub, and the browser keeps a graph with no `posthog-node` in it. PostHog gains a `posthog-node` transport, and MCP server sessions and tool calls are a new `mcp` extension kind. Opting out now stops OTel: the exporters were constructed before the consent check, so a metric reader kept exporting on its own schedule whatever the user had chosen. `isObservabilityDisabled` reports disabled when the state cannot be read, and the first-run notice creates the profile directory it writes its marker into.

  `dx` sends usage and performance data, matching what Composer collects: an event per command, the operations plugins map to events, errors, and MCP `initialize` and `tools/call` when `dx mcp serve` is running. Events are attributed to the identity DID once there is one, and to a per-installation id before that, aliased across the transition so one person is not two. Only a released binary reports: it sends OTel through the deployment's ingestion proxy, which holds the credential server-side, and to whichever PostHog project was injected when it was built. A source checkout reports nothing unless `DX_POSTHOG_API_KEY` or `DX_OTEL_ENDPOINT` says where. Manage it with `dx telemetry [status|enable|disable]`, or `DX_DISABLE_OBSERVABILITY=true`.

### Patch Changes

- 882ac2a: The ECHO indexer now reports why it ran.

  Each pass is a single `EchoHost._runIndexPass` span carrying the histogram of requests that triggered it (`documents-saved`, `feed-blocks`, `batch-continuation`, …) plus what the pass did (`updated`, `done`, `invalidates`), and the two `IndexEngine.update` calls nest under it instead of each starting its own root trace.

  The trigger and outcome ride on the span rather than a log line: the only level the OTLP log sink exports is INFO, which is also a level the browser console shows, and at three passes a second that would bury the console it is meant to help.

  Supporting changes:

  - `EffectEx.withContext(ctx)` runs an Effect under a DXOS `Context`: the context's W3C trace identity becomes the effect's parent span, and disposing the context interrupts the fiber. Apply it before `RuntimeProvider.runPromise`/`provide`.
  - `@trace.span({ attributes })` accepts a function of the decorated call's own arguments, and a new `resultAttributes` derives attributes from the return value, attached when it resolves. A fault in either extractor costs the span its attributes and never fails the traced method.
  - `RemoteSpan.setAttributes` lets a backend attach attributes after a span started; buffered spans replay them.

- 4aa6a33: MCP servers speak protocol revision 2026-07-28, which carries the client's identity and requested
  revision in each request rather than in a session opened by `initialize`. Effect moves to
  4.0.0-rc.117 for it. 2025-06-18 is still served, and everything it needs sits in `legacy-*` modules
  or under a marker naming the surface that must drop it, so removing that support later is deletion.

  `McpServer.normalizeResponse` takes the request, so a reply Effect framed as an event stream
  collapses back to its single JSON message, and a notification-only reply answers 202.
  `$mcp_initialize` is recorded once per successful handshake on either revision, and every MCP event
  carries a client name. `@dxos/log` gains a `noop` processor, which a server whose stdout carries a
  protocol selects so it logs only through the processors observability installs.

- 71645f0: Stamp the build's commit hash on exported telemetry as `vcs.ref.head.revision`, so two deploys of one `service.version` can be told apart.
- 5dfa21e: OTel export fans out to a list of destinations instead of a single endpoint, so a second collector
  can be trialled without moving the first. Each destination gets its own batch processor (traces,
  logs) or metric reader (metrics), so a slow or failing backend only stalls its own queue. Delta
  counters are not split across readers — the temporal processor holds one unreported accumulation per
  collector — but observable-gauge callbacks now run once per destination, so they must stay
  side-effect free.

  The list is resolved in the producing realm and shipped in the log-writer worker's init messages, so
  the worker sinks fan out too. A span still crosses the port once, whatever the destination count.

  `PostHog.otelDestination(config)` builds a destination from the existing `DX_POSTHOG_API_HOST` and
  `DX_POSTHOG_API_KEY` — PostHog serves OTLP under `/i` of the same host it ingests product analytics
  on, and authenticates with the public `phc_` project token, so no server-side proxy is needed to
  hold a secret and no new variable is needed to address it. Composer sends to it alongside SigNoz on
  every deployed environment.

- 5cefa04: Every PostHog event now carries the SDK version as `sdkVersion`, alongside the existing app-level `release` property.
- Updated dependencies [a92ea18]
- Updated dependencies [0c6c186]
- Updated dependencies [86d1482]
- Updated dependencies [af1c007]
- Updated dependencies [12461e1]
- Updated dependencies [4862c8e]
- Updated dependencies [106d38a]
- Updated dependencies [9049c30]
- Updated dependencies [6186edc]
- Updated dependencies [e3ceced]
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
- Updated dependencies [f82c78f]
- Updated dependencies [3b78bb6]
- Updated dependencies [e954c0f]
- Updated dependencies [9ef5485]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [5df602e]
- Updated dependencies [63fc847]
- Updated dependencies [b4ceea2]
- Updated dependencies [bdb02cd]
- Updated dependencies [48eb05d]
- Updated dependencies [0fe00c5]
- Updated dependencies [069e8ed]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [b4c7782]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [577b434]
- Updated dependencies [7d04444]
- Updated dependencies [194b1d3]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [ea11703]
- Updated dependencies [c01fef6]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [34f7d92]
- Updated dependencies [dcf911b]
- Updated dependencies [881f900]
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
- Updated dependencies [6c6987e]
- Updated dependencies [3e02201]
- Updated dependencies [ed43a8d]
- Updated dependencies [6c25ed3]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [b02fe16]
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
- Updated dependencies [967b130]
- Updated dependencies [75d9c7c]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [48ea128]
- Updated dependencies [8ca2ac7]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
- Updated dependencies [a74e9b0]
- Updated dependencies [3ea0b0f]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [608a172]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [1556525]
- Updated dependencies [617b125]
- Updated dependencies [ea11703]
- Updated dependencies [bcfe4c5]
- Updated dependencies [ce194c0]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [9d2466a]
- Updated dependencies [ca34a80]
- Updated dependencies [df22dec]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [63e500b]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [5959b41]
- Updated dependencies [2a41efd]
- Updated dependencies [139a3b0]
- Updated dependencies [142ba02]
- Updated dependencies [e1ee9dd]
- Updated dependencies [a5dfa5e]
- Updated dependencies [f3c02b3]
- Updated dependencies [256f286]
- Updated dependencies [4689d66]
- Updated dependencies [61becad]
- Updated dependencies [690dcaa]
- Updated dependencies [e207c68]
- Updated dependencies [c4188a6]
- Updated dependencies [5b504b4]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [17ed864]
- Updated dependencies [b125655]
- Updated dependencies [9996125]
- Updated dependencies [9e91762]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9a3f01e]
- Updated dependencies [dd039d2]
- Updated dependencies [adcad97]
- Updated dependencies [f8bfba0]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [56276cd]
- Updated dependencies [0280a6a]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [bda45ac]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [72b2984]
- Updated dependencies [693d1b4]
- Updated dependencies [32353e6]
- Updated dependencies [559acfa]
- Updated dependencies [e8088ea]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [85e6347]
- Updated dependencies [40b50c2]
- Updated dependencies [85bdad2]
- Updated dependencies [4a10672]
- Updated dependencies [c209b42]
- Updated dependencies [4da1052]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/client@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/config@0.12.0
  - @dxos/client-protocol@0.12.0
  - @dxos/util@0.12.0
  - @dxos/tracing@0.12.0
  - @dxos/log-store-idb@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/context@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/client@0.11.1
- @dxos/client-services@0.11.1
- @dxos/config@0.11.1
- @dxos/context@0.11.1
- @dxos/invariant@0.11.1
- @dxos/log@0.11.1
- @dxos/log-store-idb@0.11.1
- @dxos/network-manager@0.11.1
- @dxos/node-std@0.11.1
- @dxos/protocols@0.11.1
- @dxos/tracing@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- 41d1e4a: Send `$survey_completed` with captured user feedback so PostHog survey destinations trigger, and serialize errors logged as context to OTel instead of dropping them.
- Updated dependencies [aea1e6e]
- Updated dependencies [eec72c5]
- Updated dependencies [3f1fc67]
- Updated dependencies [6df314a]
- Updated dependencies [962c8cd]
- Updated dependencies [856c4f0]
- Updated dependencies [410a019]
- Updated dependencies [f6a01e3]
- Updated dependencies [c727a43]
- Updated dependencies [d547045]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [f15c632]
- Updated dependencies [c727a43]
- Updated dependencies [da66270]
- Updated dependencies [41141d8]
- Updated dependencies [08a3eea]
  - @dxos/async@0.11.0
  - @dxos/client@0.11.0
  - @dxos/util@0.11.0
  - @dxos/client-services@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/log@0.11.0
  - @dxos/config@0.11.0
  - @dxos/tracing@0.11.0
  - @dxos/network-manager@0.11.0
  - @dxos/context@0.11.0
  - @dxos/log-store-idb@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
