---
'@dxos/compute': minor
---

Add `MachineService` (`@dxos/compute/MachineService`): one service that lists the machines a compute process can reach (the host, local sandboxes and EDGE sandboxes), creates sandboxes, and returns `Machine` handles that run commands (`exec`), spawn a `Process` with streaming stdio (`spawn`, optionally `detached` and later re-`attach`ed) and transfer files. The framework supplies each platform's host — `@dxos/compute-runtime/node-machine` under Node and `@dxos/compute-runtime/tauri-machine` in the desktop app, through a scoped `bash -c` — and plugins add machines with `Capabilities.MachineProvider`: sandboxes, and in a Composer served by the vite dev server the dev shell's route as the host and local sandboxes through the sandbox helper the dev server starts. Breaking: `ShellService` is removed (use `MachineService.host`), and `@dxos/compute-runtime/node-shell` is now `@dxos/compute-runtime/node-machine`.
