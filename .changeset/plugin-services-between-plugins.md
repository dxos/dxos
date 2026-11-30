---
'@dxos/compute': minor
---

Add `@dxos/compute/Service`: a service contract made from a shape of methods, properties and events, and a provider that builds one contract or one plain Effect tag from the tags it requires. A plugin contributes providers through the new `Capabilities.ServiceProvider` capability (`AppCapability.serviceProvider`), and on EDGE a plugin's operation can call a contract that another plugin provides. Such a call has verbs of its own in the plugin protocol (`Entrypoint.callService`, the scope's `contracts`), apart from operations.
