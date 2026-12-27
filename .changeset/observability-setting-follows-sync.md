---
'@dxos/observability': patch
---

Turning telemetry off now stops this device's exporters and writes its opt-out flag whatever changed the setting, including settings sync from another device, and one exporter that fails to shut down no longer leaves the others sending. Exporters in a dedicated worker read the flag only at startup, so they stop after the next reload; on a device whose setting already read off, the first launch after this update still exports from the worker.
