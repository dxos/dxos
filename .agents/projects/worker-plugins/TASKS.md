# worker-plugins — Tasks

Design: [`./DESIGN.md`](./DESIGN.md). Branch `dm/zen-hawking-92843m`.

## Phase 1 — base worker

- [x] `runtime.client.plugin_manifests` proto field (plugin manifests the tab passes).
- [x] `@dxos/app-framework/{PluginWorker,WorkerEvents,WorkerCapabilities}`.
- [x] Browser test: toy plugin by URL contributes a service provider + RPC group; tab calls it.

## Phase 2 — client services as a plugin

- [x] `clientServiceSpecs({ externalRouter })`; worker helpers (`WorkerRuntime.openStack`, `SqliteSpec`,
      `workerStackOptions`, `probeOpfs`) shared with `makeWorkerRuntime`.
- [x] `ClientPlugin`'s `WorkerServices` module (the same plugin as the tab's; activates only on the worker's event).

## Phase 3 — Composer

- [x] Observability back in the worker entry (`onBeforeStart`/`onStart`), per review.
- [x] Worker entry → `PluginWorker.run`; tab config lists plugin URLs (`?module-url`).
- [x] Dev boot verified with Playwright: identity created, survives reload, second tab boots.
- [x] Worker plugins built into the dedicated worker's own build (`ModuleUrlPlugin({ workers })`).
- [ ] Production boot verified locally; CI production build + Composer e2e green.

## Follow-ups

- [ ] Run plugins loaded by URL in the worker, their imports rewritten by the service worker (`PLUGIN-WORKER.mdl`, To do).

- [ ] `@dxos/compute-runtime/LayerStack` subpath so the worker base stops importing the root barrel.
- [ ] Move the tasks/todomvc apps (and `@dxos/client/worker`'s `runDedicatedWorker`) onto `PluginWorker`,
      then delete `makeWorkerRuntime`.
