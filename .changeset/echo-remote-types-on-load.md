---
'@dxos/echo-client': minor
---

An object whose type the registry lacks now gets that type from a registry source (`registerRegistrySource`) however it is loaded. Query results used to come back without one, so `Obj.getType` and `Obj.getLabel` returned nothing for them, while the same object loaded by reference had it. An object is still returned when no source knows its type or a source takes longer than five seconds.
