---
'@dxos/echo': patch
---

A space no longer stops replicating its control feeds from EDGE when the device connected before its identity was bound to an account, as happens when an account is created after the identity. The client now asks EDGE again for any feed it has not answered, which also prompts EDGE to upgrade the connection once the account exists.
