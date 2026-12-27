---
name: observability
description: >-
  Query deployed EDGE logs and traces in PostHog, and line them up with an exported Composer log. Use when
  asked to check PostHog or edge logs, to cross-check client timings against edge-dev, preview or production,
  or to debug replication, latency or a failed request that crosses the client and EDGE. For local log files
  (`app.log`, `test.log`) use `logging`.
---

# Observability: EDGE telemetry in PostHog

## Pick the project first

The environment decides the PostHog project. The wrong project returns zero rows, not an error.

| Environment | Host                           | PostHog project          | `service.name`          |
| ----------- | ------------------------------ | ------------------------ | ----------------------- |
| dev         | `dev.dxos.network`             | **Composer Test**, 93152 | `db-service`, no suffix |
| preview     | `preview.dxos.network`, `main.dxos.network` | Composer, 126171         | `db-service-preview`    |
| staging     |                                | Composer, 126171         | `db-service-staging`    |
| production  | `dxos.network`                 | Composer, 126171         | `db-service-production` |
| local       | `localhost`                    | not exported             | use `edge-dev.log`      |

- The connector starts on Composer (126171). For dev, run `call switch-project {"projectId":93152}` first.
- Find the environment from the hosts in the client log (`base-http-client.ts`, message `fetch`).
- The router worker logs as `edge`. The others are `db-service`, `compute-service`, `identity-service` and so on.
- The mapping is `MODE_OBSERVABILITY` in `packages/sdk/worker-toolchain/src/config.ts` of the edge repo. Check it
  there if a project looks empty.

## Query logs

Logs are exported at rate 1, so start with them. Use the PostHog connector's `exec` tool.

1. Summarize: `call logs-patterns {"query":{"searchTerm":"<spaceId>","dateRange":{"date_from":"…Z","date_to":"…Z"}}}`
2. Read rows: `call query-logs` with the same filter plus `serviceNames`, `"orderBy":"earliest"` and
   `"excludeAttributes":true`.

Pitfalls:

- **`spaceId`, `peerKey`, `message` and `callSite` are inside the JSON body, not log attributes.** A
  `log_attribute` filter on `spaceId` matches nothing. Use `searchTerm`.
- **`log(…)` (debug) is not exported; `log.verbose` and above are, and verbose shows as `info`.** A missing debug
  message proves nothing. Read the level at the call site before you reason from absence.
- Use absolute UTC times. Composer log timestamps (`t`) are UTC too.

## Query traces

Traces are sampled: about 10% of Worker invocations on dev, 5% on preview, 10% on production. Use them for latency
and call structure, never to prove that something did not happen.

- `call query-apm-spans` with `"flatSpans":true`, or a filter on a child span finds nothing.
- Durable Object class: resource attribute `cloudflare.entrypoint` (such as `FeedSpace`). RPC method: span attribute
  `jsrpc.method` (such as `insertObjects`). Spans carry the object's id, not the space id.
- Sampling rules and broken trace trees: `docs/design/dev/observability.md` in the edge repo.

## Line up a client log with EDGE

Composer's exported log is gzipped NDJSON: `t` time, `l` level, `m` message, `f` file, `i` realm, `c` context as a
JSON string. Unpack it to the scratchpad, then query it with `scripts/query-logs.mjs` (`logging` skill).

- **The export holds debug lines for tabs but only info and above for the dedicated worker.** Sync code such as
  `feed-syncer.ts` runs in the worker, so its debug lines are absent.
- **An object's creation time is in its id.** The first 10 characters of a ULID are Crockford base32 milliseconds.
  Subtract that from the time the client logged the object to get its end-to-end lag.
- **The feed block key names the writer.** `org.dxos.key.feed-block` is `<sequence>@<actor>`, and the actor
  `feed-space-server` means EDGE wrote the block.
- **Look at the arrival pattern.** Objects created steadily but shown in groups a fixed interval apart are polled,
  not pushed. The interval names the poll: in `feed-syncer.ts`, 5 s means EDGE never answered the subscribe and
  30 s means it did, but hints are not driving the pulls.
