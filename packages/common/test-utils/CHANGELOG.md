# @dxos/test-utils

## 0.18.0

### Patch Changes

- Updated dependencies [65b8f0d]
  - @dxos/async@0.18.0
  - @dxos/node-std@0.18.0

## 0.17.0

### Patch Changes

- 73ed632: Collaborator cursors now reach a peer that joins a document after the others last moved. `SpaceAwarenessProvider` queries for peers only once its listener is registered, answers a peer's first post with its own state, and re-sends its state every 15 seconds for peers whose connection came up after its last post. Remote state is kept per session (each open editor), so a person with a document open on two devices or in two tabs shows one caret, from whichever session moved last, instead of the two overwriting each other. A session is dropped when it closes, or within a minute of its last post.

  An empty editor shows one placeholder at a time: the commands hint ("Press / for commands") replaces the editor's placeholder instead of rendering beside it. `createBasicExtensions` uses the new `emptyPlaceholder`, which gives way while a `placeholder` hint shows. Placeholders also sort after other widgets at their position, so a collaborator's caret in an empty document draws where the document starts rather than after the placeholder text. `placeholderWidget` builds that decoration for other extensions.

  On macOS, `setupPage` gives each Playwright WebKit context its own home directory, so each context gets its own OPFS. Before this, two peers in one test shared one identity.

- 622bdee: `ClaudeAgent` can load plugins with `pluginDirs`, and with `bare: false` runs Claude Code's full toolset against an empty config directory instead of `--bare`, which leaves only Bash, Edit and Read.
- Updated dependencies [e50d1e5]
  - @dxos/async@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- @dxos/async@0.16.0
  - @dxos/node-std@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [1e9c017]
  - @dxos/async@0.15.0
  - @dxos/node-std@0.15.0

## 0.14.0

### Patch Changes

- @dxos/async@0.14.0
  - @dxos/node-std@0.14.0

## 0.13.0

### Patch Changes

- @dxos/async@0.13.0
  - @dxos/node-std@0.13.0

## 0.12.0

### Minor Changes

- a85355a: Add `@dxos/test-utils/claude-agent`: a driver for one long-lived `claude --print`
  process in stream-json mode, so a test or eval can send a turn, wait for it to
  finish, assert, and send the next one down the same conversation. It moves here
  from the CLI's testing directory now that both the CLI's MCP end-to-end test and
  the assistant-evals MCP eval drive it.

### Patch Changes

- 659f554: Change two `e2ePreset` defaults: CI no longer retries a failed Playwright test (was 2 retries), and CI now runs 2 workers rather than 1. Set `PLAYWRIGHT_WORKERS` to override the worker count. The Knapsack Pro batch reporter and its per-invocation report naming are removed — CI now splits e2e by moon target across browser x composer/rest matrix cells.
- 4b9ae33: `setupPage` now returns a `close()` that disposes the browser context it created. Closing only the page left the context open, and Playwright re-serialized every live context into each later trace until the writer exceeded V8's string limit and left a truncated `trace.zip` behind.
- fdc12e7: WebKit e2e now runs against a persistent context on a Playwright whose WebKit enables OPFS off Apple platforms. WebKit serves OPFS only out of a browser data directory, which an ephemeral context lacks, and the Linux build kept `StorageAPIEnabled` off, so nothing backed by OPFS booted there. The preset also preloads an errno-preserving `sigaction` shim into Linux WebKit, whose suspend handler clobbers `errno` and aborted pages mid-test, and turns off WebKit's wasm in-place interpreter on x86_64, where boot crashes faulted. All three are off when `DX_E2E_WEBKIT_WORKAROUNDS=0`, so a Playwright upgrade can be tested without them. The suites now open the app over `127.0.0.1` rather than `localhost`, which resolves to IPv6 loopback first, where the newer Firefox fails ICE and strands every invitation.
- Updated dependencies [ce194c0]
- Updated dependencies [9d2466a]
- Updated dependencies [4da1052]
  - @dxos/async@0.12.0
  - @dxos/node-std@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/node-std@0.11.1

## 0.11.0

### Patch Changes

- bce1dbc: `e2ePreset` now defaults `timeout` to 60s. Playwright's 30s default equalled the preset's action bound, leaving a test no budget beyond one slow action — and a storybook-backed suite spends most of it on the story compile the first test pays for, which measured 29.3s against the 30s cap.
- Updated dependencies [aea1e6e]
  - @dxos/async@0.11.0
  - @dxos/node-std@0.11.0
