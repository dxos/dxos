---
'@dxos/observability': minor
'@dxos/plugin-observability': minor
---

`@dxos/observability` runs on workerd. The three per-condition specifiers gain a `workerd` half. Storage is a no-op, since a worker has no installation to opt out. OTel traces route `@dxos/tracing` spans into the provider the host already registered rather than replacing it. The PostHog transport is `posthog-node`, which ships a workerd build; browser workers keep the stub, because posthog-js runs in the page. The PostHog node transport's `distinctId` can be a function, asked on every capture, for a host that serves many people and knows the current one from request context. `anonymousDistinctId` attributes captures no person claims to a service id, with person profiles off; without it they are dropped. `@dxos/observability/PostHogNode` exposes that transport on its own, for a host such as an EDGE worker that would otherwise bundle posthog-js and the OTel exporters without running them.

plugin-observability's `namespace`, `observability` and operation-handler modules now load on workerd, so a worker host passing its own `observability` gets a working `SendEvent`. The workerd handler stub that dropped every event is gone.
