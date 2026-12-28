---
'@dxos/echo': patch
'@dxos/echo-client': minor
'@dxos/random': minor
---

Add `Hypergraph.registerFallbackLoadBackend`, which resolves the ids of a space that its own database and feeds do not hold. Export the `LoadBackend`, `LoadResult` and `LoadOpState` types. Add `random.helpers.unique`, which wraps a string generator so it never repeats a value, and `random.person.lastName`. `Format.URL` no longer takes exponential time to reject a URL whose long path holds a character outside the pattern. An entity's own address and a relation's endpoints may be an `echo-fk:` address, so `Relation.getSourceURI` and `Relation.getTargetURI` return `EID.EID | EFK.EFK`; narrow with `EID.isEID` before reading an entity id. `Ref.make` and `Relation.make` of an object that carries such an address store it, without copying the object into the space, and it resolves through the backend registered for its space alone.
