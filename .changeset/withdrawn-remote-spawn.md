---
'@dxos/compute-runtime': patch
---

A chat moved off EDGE, or given another model, before EDGE has started its agent now sends its next prompt; the prompt used to fail with "HTTP code 403" or a connection error. An agent that EDGE was already starting at that moment is now stopped there instead of being left running.
