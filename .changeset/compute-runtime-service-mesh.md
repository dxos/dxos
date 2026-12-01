---
'@dxos/compute-runtime': minor
---

Add `ServiceRuntime`, which runs a host's service providers over a `LayerStack` and makes its `resolver` the gateway to everything the host can reach: its system services and own providers by reference, and the contracts of an upstream host over rpc (`ServiceRuntime.connect`, `ServiceLink`). A host serves a `Catalog` of its providers, with each requirement's binding (local, host, remote, missing), method names and call counts; `stackCatalog` gives the same catalog for a bare `LayerStack`. `LayerStack` takes an `upstream` resolver for requirements no slice or ambient service supplies, lists the providers it holds and has built, and notifies subscribers when either changes. Composer's process manager serves its stack's catalog as a service, and plugin-devtools adds a Services companion to the R0 rail that lists it, each service tagged local or remote.
