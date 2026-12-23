---
'@dxos/compute-runtime': patch
---

A prompt sent to an agent at the moment its last turn finishes is answered; before, the agent's process could end with the prompt accepted and never run.
