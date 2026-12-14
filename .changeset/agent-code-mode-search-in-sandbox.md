---
'@dxos/agent-code-mode': minor
---

Code mode's `search` and `read` run inside the sandbox instead of as operations on the host, so a script needs no Skill Manager handlers to use them, and a lookup that fails now fails the program with its cause instead of saying that search is not available. A `WorkerSandbox` host can pass `publishedTypes` so that `search` also lists types it serves without registering them.
