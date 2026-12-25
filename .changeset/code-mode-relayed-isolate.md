---
'@dxos/agent-code-mode': minor
'@dxos/compute': minor
'@dxos/protocols': minor
---

A code-mode sandbox can run its isolate in another worker. `WorkerSandboxWorkerd.remote(run)` spawns through a `run` that another worker serves. `WorkerSandboxRelay.serve` is that worker's side: it serves the isolate's ECHO client itself and relays every other call back to the host. `WorkerSandbox.Options.echo` is optional for such a spawner. A host that keeps isolates offers them as `@dxos/compute/ScriptHost`, and the code-mode producer builds its sandbox over it when no other sandbox is provided. `PluginProtocol.OperationHost` gains an optional `runScript`, which a plugin bundle on EDGE reaches the relay through.
