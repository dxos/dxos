---
'@dxos/plugin-brain': patch
---

The assistant no longer uses facts from a message once it is deleted, without waiting for the next extraction run. Turning fact extraction off for a chat also stops an assistant that was already open there from looking facts up.
