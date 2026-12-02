---
'@dxos/compute': minor
---

`Operation.invoke` also takes an operation's key (`'dxn:…'` or the bare NSID) for code that holds no definition. `OperationRegistry.host` runs such calls as the operation the key names, so its own input schema, services and permissions apply, and `OperationRegistry.forward` is the `Operation.Service` that sends each call to a host by key.
