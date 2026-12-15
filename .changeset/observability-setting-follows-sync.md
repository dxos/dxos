---
'@dxos/plugin-observability': patch
---

Turning telemetry off stops this device's exporters and sets its opt-out flag whatever wrote the setting, including settings sync from another device, so a device whose setting reads off no longer keeps sending telemetry.
