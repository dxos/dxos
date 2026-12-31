---
"@dxos/network-manager": patch
---

Replace `node-datachannel` with `@webrtc-node/webrtc` in the Node mesh and compiled CLI. Data channels negotiate through the same event as browsers and accept ICE candidates from older Node peers. TURN relays require UDP.
