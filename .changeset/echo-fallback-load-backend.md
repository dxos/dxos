---
'@dxos/echo': minor
---

Add `EFK` in `@dxos/keys`, the `echo-fk:` address of an object that a mount maps from a row, and `Hypergraph.registerFallbackLoadBackend` in `@dxos/echo-client`, whose backend answers loads of such addresses. An entity's own address and a relation's endpoints may now be one, so `Relation.getSourceURI`, `Relation.getTargetURI`, `useActorContact` and `EntityMeta.source`/`target` in `@dxos/index-core` are typed as a URI where they were `EID`. A tool's ref parameter in `@dxos/assistant` accepts an `echo-fk:` address too. Also add `random.helpers.unique` and `random.person.lastName`, and fix `Format.URL` taking exponential time to reject some long URLs.
