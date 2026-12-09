---
'@dxos/echo': patch
---

When one model response makes several tool calls, the chat's tool panel now answers each call with the result that carries its id. Before, every result went to the latest unanswered call, so rows showed each other's labels and results.
