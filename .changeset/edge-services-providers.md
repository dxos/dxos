---
'@dxos/compute-runtime': minor
---

The services EDGE provides to an operation are now built from one `Service.provide` provider per service in `EdgeServices`, over root tags each host fills (`EdgeServices.HostContext`); `FunctionContext.createLayer` builds that list. A host adds its own providers and per-call roots through the `services` option of `wrapFunctionHandler` (`EdgeServices.Extension`); a host provider replaces a shared one of the same tag, and a provider that requires `ServiceBroker` gets the stack's own broker, from which `EdgeServices.resolveContext` builds a fresh context. The new `signal` option interrupts the handler's fiber when the call is cancelled. `makeOperationServiceLayer` is no longer exported from the package root.
