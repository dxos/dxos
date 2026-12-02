---
'@dxos/compute-runtime': minor
---

`ServiceBroker` now lists what it reaches: `resolver.services` is a live list of `ServiceInfo` (key, host, lifecycle, contract methods, where each requirement is bound — local, host, remote or missing — whether it is built, whether the host serves it over rpc, and call counts), and `compose` concatenates the lists of the resolvers it joins. A `LayerStack`'s resolver lists its providers. Add `ServiceRuntime`, which runs a host's providers over a `LayerStack` and makes its `resolver` the gateway to everything the host can reach: its system services and own providers by reference, and the contracts of an upstream host over rpc (`ServiceRuntime.connect`, `ServiceLink`), whose services it lists alongside its own. `LayerStack` takes an `upstream` resolver for requirements no slice or ambient service supplies, and retries one whose lookup failed the next time a resolution needs the provider it pruned. plugin-devtools adds a Services companion to Composer's R0 rail that shows the app resolver's services, each tagged local or remote.

**Breaking:** `@dxos/compute/ServiceResolver` is renamed `@dxos/compute/ServiceBroker`, with every name built on it: `ServiceBroker.ServiceBroker`, `Capabilities.ServiceBroker`, `LayerStack.getServiceBroker()`. No alias is kept; import the new module path.
