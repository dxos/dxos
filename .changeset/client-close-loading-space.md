---
# multiple-changesets: a client that hangs on close is looked up under the client, not under chat threads or forms
'@dxos/client': patch
---

A client closes at once while a space it joined is still loading; before, it waited for the space's properties, which may never arrive.
