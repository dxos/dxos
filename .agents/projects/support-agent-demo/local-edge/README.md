# Local EDGE + FakeDiscord for the Support story

The Support story (`packages/stories/stories-meeting`, `demos/Support`) runs its Discord chapter over a local EDGE
when its `discord` arg is `edge`. This directory holds the stack it talks to.

## What runs

One vitest process in a `dxos/edge` checkout hosts edge's e2e `TestHarness` (Miniflare):

- Real: the gateway (`edge`), `discord-service`, `compute-service`, `db-service`, `kms-service`, `identity-service`,
  `registry-service` (with the plugin bundles the edge catalog pins), `ai-service`, `jetstream-service`.
- Fake: Discord itself (`FakeDiscord` from `edge-test-harness`; the bot token is a dummy).
- Model on EDGE: scripted by default (it posts the `reply` the page sends with the question); live with a key, see below.
- Not hosted: `hub-service`. EDGE runs with `functions.noAuth` and `subductionReplicator.noAuth`.

## Ports

| What | Where |
| --- | --- |
| Control surface over the fake (CORS open) | `http://127.0.0.1:8911` (`DX_LOCAL_DISCORD_PORT`) |
| EDGE gateway | random per start; `edge` / `edgeWs` in `GET :8911/status` |
| FakeDiscord REST + gateway | random per start; only discord-service calls it |

Control surface: `GET /status`, `GET /messages`, `POST /messages { text, author?, addressed?, guildId?, thread?, reply? }`,
`POST /reset`, `GET /rest` (the bot's raw Discord calls), `POST /shutdown`.

## Steps

1. Check out `dxos/edge` beside this repository (or set `DX_EDGE_CHECKOUT`), on node 24.11.1 and moon 2.6.9 (proto).
2. Once per checkout: `pnpm install`, then
   `moon run compute-e2e:test -- test/discord-agent/agent.node.test.ts` (builds what the harness hosts; it must pass).
3. Start the stack:
   - Scripted model: `./start.sh`
   - Live model, with the key the local EDGE declares for ai-service (`packages/sdk/infra/src/secrets.ts` in edge), read
     by `op` so it never reaches the terminal:

     ```bash
     ANTHROPIC_API_KEY="op://eng-dev/com.anthropic.api/API_KEY" ANTHROPIC_BASE_URL=https://api.anthropic.com \
       DX_LIVE_MODEL=1 op run -- ./start.sh
     ```

     Set `ANTHROPIC_BASE_URL` explicitly: the harness sends the key to that variable's host, and a cloud session
     presets it to its own.
4. Wait for `${DX_LOCAL_EDGE_RUN_DIR:-${TMPDIR:-/tmp}/dx-local-edge}/ready.json` (1-2 minutes). The log is `stack.log`
   and the pid `stack.pid` in that directory.
5. Open the story with `&args=discord:edge`:
   `http://localhost:9009/iframe.html?id=stories-stories-meeting-demos-support--default&viewMode=story&args=discord:edge`
6. Stop: `curl -X POST http://127.0.0.1:8911/shutdown`.

`start.sh` copies `local-discord.edge-test.ts.txt` to
`<edge>/packages/e2e/compute-e2e/test/local/local-discord.node.test.ts`, where vitest resolves its imports. The copy
is untracked in edge and runs only with `DX_LOCAL_DISCORD=1`; do not commit it there.

## What the page does in `discord: edge`

- Reads `/status`, and points its client at `edgeWs` with the subduction and feed replicators on.
- Creates the space with EDGE replication, syncs, and binds the seeded `Channel` / `DiscordChannel` with
  `PUT <edge>/discord/bots/<application>/bindings/<channel>`, which takes the bot over from the stack's own space.
- Sends the question with `POST /messages` and draws `GET /messages` (polled every 500 ms).
- Kai's turn runs on EDGE. The channel chat (`Agent.Session`) it writes replicates back into the page's space.

The same file holds a second suite, `DX_LOCAL_DISCORD_CLIENT=1`, which checks that path with a Node client.
