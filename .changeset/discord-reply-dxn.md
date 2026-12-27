---
'@dxos/plugin-discord': patch
---

The Discord skill's description names its reply operation by DXN (`dxn:org.dxos.operation.discord.sendMessage`), the form `Database.resolve` takes. A code-mode agent on EDGE sees only the description, and with the bare key it searched for the DXN on the first turn of every thread, about 9 s before its first reply.
