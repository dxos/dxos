---
'@dxos/functions-runtime-cloudflare': patch
---

A working-set refresh resolves for a subscriber that reads `DataService.subscribe` directly rather than through `DataServiceImpl.makeClient`, such as code mode's isolate on EDGE.
