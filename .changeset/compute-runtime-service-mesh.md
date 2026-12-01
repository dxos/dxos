---
'@dxos/compute-runtime': minor
---

Add `ServiceRuntime`, which runs a host's service providers over a `LayerStack` and makes its `resolver` the gateway to everything the host can reach: its system services and own providers by reference, and the contracts of an upstream host over rpc (`ServiceRuntime.connect`, `ServiceLink`). A host serves its contracts and a `Catalog` of its providers, with each requirement's binding (local, host, remote, missing), method names and call counts. `LayerStack` takes an `upstream` resolver for requirements no slice or ambient service supplies, and lists the providers it has built (`materialized`).
