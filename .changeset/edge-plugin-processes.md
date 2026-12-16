---
'@dxos/plugin-meeting': minor
'@dxos/plugin-calls': minor
'@dxos/app-toolkit': minor
---

plugin-meeting contributes the meeting participant as a durable operation, so EDGE can host it from the plugin's bundle. On EDGE it reaches calls-service through `CallsWire`, a new plugin-calls export that adapts a host service answering in plain data to `CallsService`, and the agent WebSocket opens in the plugin's own isolate. A process a bundle hosts now also gets EDGE's `Agent.Service` when EDGE offers it over the service broker. The Mandelbrot and agent-demo sample processes move from the compute stories to a private dev plugin, `@dxos/plugin-compute-samples`, with their keys unchanged. `HeadlessPluginSummary` lists the process keys a plugin contributes, and the EDGE bundle check accepts a plugin whose only contributions are processes.
