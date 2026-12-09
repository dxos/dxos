---
'@dxos/compute-runtime': minor
---

The services EDGE provides to an operation are now built from one `Service.provide` provider per service in `EdgeServices`, over root tags each host fills (`EdgeServices.HostContext`); `FunctionContext.createLayer` builds that list. A host adds its own providers and per-call roots through the `services` option of `wrapFunctionHandler` (`EdgeServices.Extension`). `makeOperationServiceLayer` is no longer exported from the package root.
