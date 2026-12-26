# Composer end-to-end tests

The behavioural browser suite for the Composer app (`packages/apps/composer-app`): it drives the
real app in chromium, firefox and webkit against the production bundle.

```bash
DX_PWA=false moon run composer-e2e:e2e
```

Add `--inspect` to step through a test. `PLAYWRIGHT_BROWSER=webkit` (or `chromium` / `firefox`)
targets one browser; the default in CI is all three, one cell each.

- **[`BEST-PRACTICES.md`](./BEST-PRACTICES.md)** — how to write a test here. Read it first.
- **[`DASHBOARD.md`](./DASHBOARD.md)** — the `ci.e2e-test` event contract and the PostHog tiles.

Every test is the automated arm of a `test QA-n` flow in an `.mdl` spec, bound by a Playwright tag
and the flow's `automated:` field; `node scripts/check-qa-coverage.mjs` checks both sides. A
skipped test keeps its tag but is left out of `automated:` — it is not coverage while it does not
run. `--grep @QA-1` runs everything that automates one flow.

## Desktop app

`src/tauri` drives the real macOS desktop app, over the WebDriver server its automation build embeds, with the launcher
autocue uses (`.agents/skills/autocue/scripts/tauri`). A second participant runs in Chromium.

```bash
moon run composer-e2e:e2e-tauri
```

- **It never runs in CI** and is not part of `e2e`. It needs a Mac, a logged-in desktop session, Xcode and Rust; the first
  build takes about ten minutes. Without a build, or off macOS, the tests skip and say why.
- **It reaches real services**: the preview EDGE, its calls-service and Cloudflare RealtimeKit, with new identities bound
  to throwaway `test+…@dxos.org` accounts.
- **It leaves an installed Composer alone.** The build has its own identifier, port (26781) and data store, and each run
  starts by deleting that store. A window opens, but it needs no focus.
- **The desktop app's camera and microphone are synthetic** (`src/tauri/synthetic-media.js`), so macOS asks for no
  permission. Capture from real devices is therefore not covered.
- Keep the screen unlocked and awake for the run: macOS draws no window otherwise, and the test stops with that message.
- Unset `DX_ENVIRONMENT` and `DX_EDGE_BASE_URL` if your shell exports them: moon lets the shell's value win over the
  task's. The test refuses a build that points at production.
- To run it again without rebuilding: `pnpm exec playwright test --config=src/tauri/playwright.config.ts` in this package.
  `DX_TAURI_APP` names another binary.

The **measurement** harnesses are not here — `startup.spec.ts`, `perf-*.spec.ts` and
`dev-*.spec.ts` stay in composer-app beside the budget tasks that gate on them, because a number
must never gate a merge from this suite.

Note: the webkit boot path is sensitive to plugin chunk-graph shape. Plugins should keep their
top-level `Plugin.ts` static imports minimal and put module `activate` bodies behind
`Capability.lazy` — broad top-level imports can shift bundler chunk ordering and trip ESM init
order in Linux webkit.
