# @dxos/host-bridge

Lets `dx` run against the client services of an open Composer app instead of starting its own, selected with `DX_HOST`.

| `DX_HOST`                                    | Connects to                                                            |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| `http://localhost:5173`, or `localhost:5173` | A Composer dev server, through the app open in a browser tab.          |
| `composer`, `composer-staging`, …            | The desktop app, on its socket `~/.local/state/dx/run/<name>.sock`.    |
| `unix:///path/to.sock`                       | The desktop app, on an explicit socket.                                |

Either way `dx` only sets `runtime.client.remoteSource`: `createClientServices` then opens the client services rpc group
over a WebSocket, one effect-rpc message per binary message, and the app answers from its own client services.

Beside them every connection serves `HostOperation.invoke`, with which `invokeHostOperation` runs an operation in the app
itself, for work that needs its page, such as an agent's turn (`dx session prompt`).

- **Dev server** (`./vite-plugin`): the services live in the browser tab, which cannot listen. The tab keeps a control
  WebSocket open to `/.well-known/dx-host`; for every `dx` connection the plugin asks the most recently opened tab to dial
  back, then relays messages between the two sockets. Only loopback peers are accepted, and only the app's own origin can
  register. `DX_HOST_BRIDGE=false` on the dev server turns it off.
- **Desktop app** (`packages/apps/composer-app/src-tauri/src/dx_host.rs`): the shell listens on a unix socket that only the
  user can open, accepts the same WebSocket on it, and relays messages to the main window.
