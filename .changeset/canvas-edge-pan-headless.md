---
'@dxos/react-ui-canvas': patch
---

The edge-pan zone, speed and ramp (`EDGE_PAN_ZONE`, `edgeVelocity`) are exported from the React-free `headless` entry, so a test can keep a drag clear of the zone where the canvas pans.
