---
'@dxos/worker-framework': minor
---

`LeaderTimeouts.handshakeTimeout` sets how long a new worker gets to start its session; it stays 15 seconds by default. The terminal test helper `runCommand` waits for the prompt before it types, so no keys are lost, and takes the `prompt` of a terminal that sets its own.
