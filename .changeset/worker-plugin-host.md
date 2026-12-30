---
'@dxos/app-framework': minor
'@dxos/plugin-client': minor
---

An app's dedicated worker can now run its plugins with `@dxos/app-framework/PluginWorker`: the tab passes their manifests (`runtime.client.pluginManifests`), and the worker builds one layer stack from the service providers their modules contribute. `Capability.workerModule` declares such a module in a plugin's `dx.config.ts`, in the `app-worker` environment, so the page's manifest never lists it; the plugin's lazy stub carries it in a worker manifest (`Plugin.getWorkerManifest`, `Plugin.getStartupWorkerManifests`). `pluginConfigPlugin({ workerHost })` builds those modules into the worker's own build. `Hooks.readEnabled` reads the plugins an app starts with before it renders. `ClientPlugin` gains a worker module, `WorkerServices`, which hosts the client services there, and accepts its host client as a getter.
