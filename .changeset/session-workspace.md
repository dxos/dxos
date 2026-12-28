---
'@dxos/compute': minor
'@dxos/plugin-assistant': minor
---

A plugin can add an aspect to a session (`AssistantCapabilities.SessionAspect`, made with `Agent.makeSessionAspect`), which forks and delegated chats take over from the chat they were made from. The new Coding plugin adds one: a project or a chat names the folder its agents work in on each device, and the dev shell's Bash and Edit tools and Claude Code run there. `Agent.findCurrentSession` and `Agent.resolveProject` tell a session or project that cannot be read from having none, so such a call fails instead of running in an unrelated folder.
