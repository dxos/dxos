# @dxos/plugin-host-worker

Runs an app's plugins inside its dedicated worker. The tab passes the plugin manifests, and the worker loads the modules
they list, the client services among them.

`@dxos/app-framework` holds what a plugin needs to contribute to the worker: `Capability.workerModule`,
`WorkerEvents` and `WorkerCapabilities`. This package holds what runs them, since it depends on runtime packages that
the framework may not.
