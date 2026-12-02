---
'@dxos/compute': minor
---

Add `MachineService` (`@dxos/compute/MachineService`): one service that lists the machines a compute process can reach (the host, local sandboxes and EDGE sandboxes), creates sandboxes, and returns `Machine` handles that run commands, spawn processes with streaming stdio and transfer files. Plugins contribute machines with `Capabilities.MachineProvider`. Breaking: `ShellService` is removed (use `MachineService.host`), and `@dxos/compute-runtime/node-shell` is now `@dxos/compute-runtime/node-machine`.
