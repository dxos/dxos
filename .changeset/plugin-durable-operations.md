---
'@dxos/app-toolkit': minor
'@dxos/protocols': minor
'@dxos/plugin-host-cloudflare': minor
---

Plugins can contribute durable operations to EDGE with `AppCapability.durableOperation`. The plugin protocol moves to version 3: a bundle's catalog lists its `processes`, and the bundle exports a `PluginProcess` Durable Object class that EDGE runs as a facet, one per process.
