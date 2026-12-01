---
'@dxos/plugin-devtools': minor
---

Add a Services companion to Composer's R0 rail: every service in the process manager's stack, with its contract methods, where each requirement is bound, and whether it is built, each tagged local or remote. The catalog is itself a service (`ServiceRuntime.Catalog`), resolved through the `ServiceResolver` like any other.
