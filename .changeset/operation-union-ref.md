---
'@dxos/echo': minor
---

`Ref.Ref` accepts a union of object types' schemas (`Ref.Ref(Schema.Union([Type.getSchema(A), Type.getSchema(B)]))`): the ref decodes to an instance of either, survives a JSON-schema round trip, and form ref pickers offer only the member types. `Operation.Operation` is the union of a registry record and a `Script`, and replaces `Runnable.Runnable` (removed) as the type of `Trigger.runnable` and a routine's operation action, so a trigger can fire a `Script` object directly. `Operation.invoke` also takes a stored operation, resolved with the new `Operation.toDefinition`.
