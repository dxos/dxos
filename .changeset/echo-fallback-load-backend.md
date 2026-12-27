---
'@dxos/echo': patch
'@dxos/echo-client': minor
'@dxos/random': minor
---

Add `Hypergraph.registerFallbackLoadBackend`, which resolves the ids of a space that its own database and feeds do not hold. Export the `LoadBackend`, `LoadResult` and `LoadOpState` types. Add `random.helpers.unique`, which wraps a string generator so it never repeats a value, and `random.person.lastName`. `Format.URL` no longer takes exponential time to reject a URL whose long path holds a character outside the pattern.
