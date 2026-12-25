---
'@dxos/agent-code-mode': minor
'@dxos/protocols': minor
---

A code-mode sandbox can run its isolate in another worker. `WorkerSandboxWorkerd.remote(run)` spawns through a `run` that another worker serves. `WorkerSandboxRelay.serve` is that worker's side: it serves the isolate's ECHO client itself and relays every other call back to the host. `WorkerSandbox.Options.echo` is optional for such a spawner. `PluginProtocol.OperationHost` gains an optional `runScript`, the EDGE entrypoint a plugin process reaches the relay through.
