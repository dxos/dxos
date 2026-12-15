---
'@dxos/observability': patch
---

Turning telemetry off now stops this device's exporters and writes its opt-out flag whatever changed the setting, including settings sync from another device, and one exporter that fails to shut down no longer leaves the others sending. Exporters in a dedicated worker read the flag at startup, so they stop after the next reload, including on the first launch after this update for a device whose setting already read off.
