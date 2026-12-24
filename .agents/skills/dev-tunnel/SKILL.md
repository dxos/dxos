---
name: dev-tunnel
description: >-
  Share a running local dev server (storybook, Composer, any vite server) at a public HTTPS URL through a
  Cloudflare tunnel, behind a guard that requires a key and blocks the server's shell and file routes. Use when
  asked for a tunnel, a cloudflared or trycloudflare link, or to open a local dev server on a phone or on someone
  else's machine; and before pointing any other tunnel at a DXOS dev server.
---

# Sharing a dev server through a Cloudflare tunnel

**Never point `cloudflared`, ngrok or a tunnel vite plugin straight at a DXOS dev server.** Composer and
storybook mount `/api/dev-shell/exec`, which runs any shell command as you. It trusts callers on the loopback
interface, and a tunnel connects from loopback, so everyone with the URL would have a shell on your machine.
Composer also sets `fs.strict: false`, so `/@fs/<path>` serves any file you can read. `scripts/tunnel.mjs` puts
a guard in between.

**Status: unproven end to end.** The guard has unit tests only; it has not yet carried a real tunnel or fronted a
real storybook or Composer. On the first real run, check page load, hot reload and a blocked route, then delete
this note.

## Where it works

A tunnel needs outbound TCP to `region1.v2.argotunnel.com:7844`. A normal laptop network allows that.

**The Claude Code cloud sandbox does not.** It refuses port 7844 even when the environment's network access is
unrestricted, and no Cloudflare token or environment setting changes that. `/root/.ccr/README.md` lists
non-443 ports as unsupported, to be reported and not worked around, so do not build a relay. Re-test with:

```bash
timeout 5 bash -c '</dev/tcp/region1.v2.argotunnel.com/7844' && echo open || echo refused
```

From the sandbox, share something else instead: screenshots (`hosting-artifacts` skill), a recorded demo
(`autocue` skill), or the PR's Composer preview when the user asks for the `preview` label.

## Start one

1. Install `cloudflared` once per machine: `brew install cloudflared`, or <https://pkg.cloudflare.com>. No
   Cloudflare account or token is needed.
2. Start your own dev server on a free port (`AGENTS.md` → "Long-running servers"). Serve it over plain HTTP,
   not `HTTPS=true`; Cloudflare supplies the certificate.
3. Tell the user the server is about to be public, unless they asked for the tunnel themselves.
4. Run the script in the background, from the repo root:

```bash
node .agents/skills/dev-tunnel/scripts/tunnel.mjs --port 9009
```

It prints `Tunnel: https://<random>.trycloudflare.com/?tunnel-key=<key>` once the tunnel is connected. For
Composer, pass its port (5173 by default). To link to one story, add `--path '/?path=/story/<story-id>'`.

5. Open the printed link yourself before handing it over. The first open swaps the key for a cookie.
6. Stop the script when the user is done. Each run gets a new URL and a new key.

The link is a credential: give it only to the user, never put it in a PR, issue or commit.

## What the guard does

- Answers 401 to anyone without the key.
- Allows only `GET`, `HEAD` and WebSockets, so hot reload works.
- Blocks `/api`, `/__dx`, `/__inspect` and `/__open-in-editor`; credential files such as `.env*`, `.secrets` and
  `*.pem`; and `/@fs` outside the repository.
- Sends the dev server its own `Host`, so no `allowedHosts` change is needed.

Someone holding the link can still read the repository's source, and can use storybook's WebSocket channel,
which can write story files. Share it with people you would give the checkout to.

A new dev-server route that runs code or touches files belongs under `/api`, or in `BLOCKED_ROUTES`. After
changing the script, run `node --test .agents/skills/dev-tunnel/scripts/tunnel.test.mjs`.

## What does not work through it

- Composer features on the blocked routes: the Dev Shell, local agents, local sandboxes, the code graph, local
  files and RSS feeds.
- Your existing Composer identity. Browser storage and passkeys belong to an origin, so the tunnel URL starts as
  a new device.
- Server-Sent Events, and more than 200 requests in flight (`429`): both are quick-tunnel limits. An unbundled
  first load sends many requests, so reload if modules fail with `429`.

## A stable hostname

Quick tunnels have random names. A fixed one, such as `<name>.dxos.dev`, needs a named tunnel and a token with
account `Cloudflare Tunnel: Edit` and zone `DNS: Edit`. Run the guard alone on a fixed port and point the named
tunnel at that port, never at the dev server:

```bash
node .agents/skills/dev-tunnel/scripts/tunnel.mjs --port 9009 --guard-only --guard-port 9100
```

`vite-plugin-cloudflare-tunnel` automates named tunnels, but do not add it here: it tunnels straight to the dev
server, and its supported vite versions stop at 7.
