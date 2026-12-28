---
'@dxos/echo': minor
'@dxos/echo-client': minor
'@dxos/keys': minor
'@dxos/random': minor
---

Add `EFK`, the `echo-fk:` address of a row that a mount maps from an external source. An entity's own address and a relation's endpoints may be one, so `Relation.getSourceURI`, `Relation.getTargetURI` and `useActorContact` may return it; narrow with `EID.isEID` before reading an entity id. `Ref.make` and `Relation.make` store the address without copying the row into the space, and it resolves only through the backend registered for its space with the new `Hypergraph.registerFallbackLoadBackend`. That backend also resolves the ids of a space that its own database and feeds do not hold. Export the `LoadBackend`, `LoadResult` and `LoadOpState` types. Add `random.helpers.unique`, which wraps a string generator so it never repeats a value, and `random.person.lastName`. `Format.URL` no longer takes exponential time to reject a URL whose long path holds a character outside the pattern. A selected clickable card shows keyboard focus as a thicker border.
