---
'@dxos/agent-runtime': minor
---

`@dxos/agent-runtime/claude-code` is a new entry point holding the Claude Code session process (`ClaudeCodeProcess`) and the ACP agent it drives (`AcpAgent`, `AcpSession`, `Projection`), with `AgentError`, `claudeCodeToken` and the key and token constants they use. They moved from `@dxos/plugin-claude`, whose `./AcpAgent` entry point is gone, so a host other than Composer (EDGE) can run the process. `AcpAgent.connectTo`, which reaches the desktop agent helper, moved to `@dxos/plugin-claude/HelperClient`.
