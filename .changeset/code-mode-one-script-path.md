---
'@dxos/agent-code-mode': minor
---

`dx eval` and the MCP server's `runScript` now run a program the way a Composer agent's `eval` call runs: as a script process spawned through the host's process manager, and in the CLI on a worker thread with its own ECHO client, so a program that outruns its timeout is stopped. `dx eval` also reaches the operations and skills of the plugins enabled in the profile, not only the CLI's built-in set. Breaking: `evaluate` needs `Process.ManagerService` in its `runtime`, and `McpServer`'s `script: { sandbox }` option also takes `processes`. `WorkerSandbox.echoServices` builds the worker's services from a client's rpc surface. A script that ran and failed is logged at info level instead of error, since the failure is the program's answer.
