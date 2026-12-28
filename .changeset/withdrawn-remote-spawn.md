---
'@dxos/compute-runtime': patch
---

An agent that EDGE was already starting when its chat was moved off EDGE, or given another model, is now stopped there; it used to stay running. Reading a process that was terminated before EDGE started it no longer asks EDGE about it.
