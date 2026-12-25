---
name: dev-tunnel
description: >-
  Share a running dev server (storybook, Composer, any vite server) at a public HTTPS URL through a hostc tunnel,
  behind a guard that requires a key and blocks the server's shell and file routes. Works from the Claude Code
  cloud sandbox. Use when asked for a tunnel or a link to a dev server, or to open one on a phone or on someone
  else's machine; and before pointing any other tunnel at a DXOS dev server.
---

# Sharing a dev server through a tunnel

**Never point a tunnel straight at a DXOS dev server.** Composer and storybook mount `/api/dev-shell/exec`, which
runs any shell command as you. It trusts callers on the loopback interface, and a tunnel connects from loopback,
so everyone with the URL would have a shell on your machine. Composer also sets `fs.strict: false`, so
`/@fs/<path>` serves any file you can read. `scripts/tunnel.mjs` puts a guard in between.

## Start one

1. Start your own dev server on a free port (`AGENTS.md` → "Long-running servers"). Serve plain HTTP, not
   `HTTPS=true`; the relay supplies the certificate.
2. Run the script in the background, from the repo root:

```bash
node .agents/skills/dev-tunnel/scripts/tunnel.mjs --port 9009
```

It prints `Tunnel: https://<id>.hostc.app/?tunnel-key=<key>`. To link to one story, add
`--path '/?path=/story/<story-id>'`.

3. Open the link yourself before handing it over. The first open swaps the key for a cookie and installs the retry worker.
4. Stop the script when the user is done. Each run gets a new URL and a new key. In the cloud sandbox the link
   also dies with the container.

Run the dev server and the tunnel as tracked background tasks, never detached with `setsid` or `&`.

If a page stalls, add `--log <file>`: each request writes a `>` line when it starts and a `<` line when it ends. A `>`
without its `<` is where the page is stuck; no new lines at all means that the browser or the relay stopped asking.

The link is a credential: give it only to the user, never put it in a PR, issue or commit.

## What the guard does

- Answers 401 to anyone without the key.
- Allows only `GET`, `HEAD` and WebSockets, so hot reload works, plus `POST` to the log sink, so the visitor's browser
  logs reach the dev server's `app.log` (`packages/apps/composer-app/app.log`, `tools/storybook-react/app.log`).
- Installs a service worker that fetches cut-off scripts again. The path from the relay to the browser drops a file now
  and then (`ERR_QUIC_PROTOCOL_ERROR`), and one missing module stops the app.
- Blocks `/api`, `/__dx`, `/__inspect` and `/__open-in-editor`; credential files such as `.env*`, `.secrets` and
  `*.pem`; and `/@fs` outside the repository.
- Sends the dev server its own `Host`, so no `allowedHosts` change is needed.

Someone holding the link can still read the repository's source, and can use storybook's WebSocket channel,
which can write story files. Share it with people you would give the checkout to.

A new dev-server route that runs code or touches files belongs under `/api`, or in `BLOCKED_ROUTES`. After
changing the script, run `node --test .agents/skills/dev-tunnel/scripts/tunnel.test.mjs`.

## The relay

[hostc](https://github.com/akazwz/hostc) is a root dev dependency. Its client holds one WebSocket on port 443 to
`hostc.dev`, a third-party relay on Cloudflare Workers. **The relay's operator can see everything that passes
through, the key included**, so do not serve private data through it. `HOSTC_SERVER=<url>` selects a self-hosted
relay instead.

hostc is given only the variables in `HOSTC_ENV`, never the session's credentials.

`cloudflared` does not work in the cloud sandbox: it needs port 7844, which is refused even with unrestricted
network access.

## What does not work through it

- Composer features on the blocked routes: the Dev Shell, local agents, local sandboxes, the code graph, local
  files and RSS feeds.
- Your existing Composer identity. Browser storage and passkeys belong to an origin, so each tunnel URL starts as
  a new device.
