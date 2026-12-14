---
'@dxos/plugin-meeting': minor
'@dxos/app-toolkit': minor
---

plugin-meeting contributes the meeting participant as a durable operation, so EDGE hosts it from the plugin's bundle. On EDGE it reaches calls-service through `CallsWire` (new in plugin-calls), a host service that answers as plain data, and the agent WebSocket opens in the plugin's own isolate. A process a bundle hosts now also gets EDGE's `Agent.Service` over the service broker, as EDGE's built-in processes do. The Mandelbrot and agent-demo sample processes move from the compute stories to a private dev plugin, `@dxos/plugin-compute-samples`, with their keys unchanged.
