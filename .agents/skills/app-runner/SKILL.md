---
name: app-runner
description: >-
  Use when someone will work in a locally served app while its code changes: dogfooding Composer from a dev
  server, an agent running inside the app it is editing, or a page that keeps reloading, loses state or breaks
  halfway through an edit, a checkout or a rebase. Also use to update, check or stop such a pinned copy ("bump the
  runner", "update my Composer").
---

# App runner

A **runner** is a second worktree, detached at one commit, with the dev server running in it. Edits, tests and
rebases in your own worktree never reach it. When work is ready, commit it and **bump** the runner: the server
stops, moves to the commit and starts again, and an open page reloads once. With the config below, a Vite app's page
reloads for nothing else.

The user asked for this worktree, so it is the exception to the "no side worktrees" rule in `AGENTS.md`. The script
creates it, on no branch. Never edit, commit or build in it.

## Commands

Run from your own worktree, since `HEAD` means the current directory's commit. `start` and `bump` return when the
server answers, which can take minutes: run them in the background.

| Command                                                        | Effect                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------ |
| `node .agents/skills/app-runner/scripts/runner.mjs status`     | Every runner: commit, running or stopped, URL          |
| `… bump <name> [ref]`                                          | Move to `ref` (default `HEAD`) and restart             |
| `… start <name>`                                               | Serve again after a stop or a reboot, same options     |
| `… logs <name>` / `… stop <name>` / `… remove <name>`          | Server log / stop, keep the worktree / delete it       |

State lives in `<primary checkout>/.worktrees/app-runner/<name>/`.

## Composer

Against EDGE dev, with the certificate and `.env` from the primary checkout (`composer-dev-env` skill sets them up):

```bash
node .agents/skills/app-runner/scripts/runner.mjs start composer \
  --port 443 --url https://local.composer.space/ \
  --link key.pem --link cert.pem --link packages/apps/composer-app/.env \
  --env HTTPS=true --env DX_EDGE_BASE_URL=https://dev.dxos.network/ \
  --env DX_HUB_URL=https://dev.dxos.network/hub/ --env DX_AUTH_URL=https://account.dev.composer.space \
  --env DX_AGENT_CWD="$PWD" \
  -- moon run composer-app:serve -- --port 443 --strictPort \
  --config ../../../.agents/skills/app-runner/scripts/pinned.vite.mjs
```

- **`DX_AGENT_CWD` is where Composer's own agents run commands and edit files.** Without it they edit the pinned
  worktree, which reloads the app under them and blocks the next bump.
- **`--config` keeps the page open when the connection drops.** Vite's page reloads after any lost connection, which
  ends the turn of an agent in the app. `pinned.vite.mjs` wraps the app's own Vite config and lets the page reload only
  when the served commit has changed. The path is relative to the app's package. A runner started without it takes it
  with `stop`, then `start <name> --ref <commit> -- <the whole command>`; its other options stay. The pinned commit must
  contain `pinned.vite.mjs`, so pass a `--ref` that does (`HEAD` after a merge of `main`), and to go back to an older
  commit, `stop`, then `start` with that `--ref` and the command without `--config`.
- **After a restart, reload the page or start the debug port again before you use the port** (`composer-debug` skill).
  A page that stayed open keeps its old session id, while the server advertises a new one.
- **Keep the URL.** Browser storage belongs to the origin, so another host or port opens an empty profile.
- Check it in Chrome. Claude's built-in browser pane blocks scripts from `local.composer.space` and cannot start the
  app's shared worker over HTTPS, so a loader that never finishes there says nothing about the app.
- Another app needs only its own name, port and command after `--`. From your environment it gets only the
  basics (`PATH`, `HOME`, locale, toolchain), so no credentials and no `SSH_AUTH_SOCK`: pass what the app or its
  `pnpm install` needs (a proxy, say) with `--env`, or link the `.env` that holds it. `--env` values stay in the runner's `state.json`, which only you can read,
  until `remove`.

## Rules

- Commit before a bump: uncommitted changes are not in the runner. The script warns about them.
- Bump when the work is verified and the person or agent in the app can take a restart. A bump ends any command
  that an agent in the app is running.
- A bump that fails prints the command that goes back. Run it first, so the app is usable, then fix the commit.
- A bump refused because the pinned worktree has edits means something wrote there. Move the edits to a working tree
  before you restore the files; they may be the only copy.
- `remove` lists ignored files that no build generates, such as a hand-written `.env`, and refuses. Read the list and
  move what is needed before you use `--force`.
