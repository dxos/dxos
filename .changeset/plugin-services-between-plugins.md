---
'@dxos/compute': minor
---

Add `@dxos/compute/Service`: a service contract made from a shape of methods, properties and events, and a provider (`Service.provide`) that builds one contract or one plain Effect tag from the tags it requires. On EDGE a plugin's operation can call a contract that another plugin provides, through verbs of its own in the plugin protocol (`Entrypoint.callService`, the scope's `contracts`). **Breaking:** the provider replaces the layer spec, so `@dxos/compute/LayerSpec`, `Capabilities.LayerSpec` and `AppCapability.layerSpec` are removed; contribute `Service.provide(tag, { lifecycle, requires, make })` through `Capabilities.ServiceProvider` (`AppCapability.serviceProvider`) instead, one provider for each tag.
