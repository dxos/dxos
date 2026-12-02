---
'@dxos/compute': minor
---

`OperationRegistry.host` runs an operation call by its key: it finds the operation the key names and runs that definition, so its own input schema, services and permissions apply. `OperationRegistry.forward` is the `Operation.Service` that sends each call to a host as its key and input, so code such as a script holds neither the operation's definition nor its handler.
