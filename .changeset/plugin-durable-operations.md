---
'@dxos/app-toolkit': minor
'@dxos/protocols': minor
'@dxos/plugin-host-cloudflare': minor
'@dxos/compute': minor
'@dxos/compute-runtime': minor
---

Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.

A process in a facet gets its space's database, queues, AI and credentials, runs its own plugin's operations in its isolate, and runs any other plugin's through `OPERATIONS`, a new binding in a bundle's env. `REGISTRY.listSkills` may also answer the enabled plugins' `hooks`.

`Operation.makeDurable` no longer takes `resumable`: a durable operation is always resumable. The runtime keeps only the processes it builds around a script or a non-idempotent operation in memory.
