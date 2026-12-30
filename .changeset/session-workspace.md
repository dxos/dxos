---
'@dxos/compute': minor
'@dxos/plugin-assistant': minor
---

Forks and delegated chats take over the annotations of a chat whose id starts with `Agent.SESSION_ANNOTATION_PREFIX` (`Agent.inheritAnnotations`), so a plugin can add to what a chat is set up with. The new Coding plugin adds one: a project or a chat names the folder its agents work in on each device, and the dev shell's Bash and Edit tools and Claude Code run there. `Agent.findCurrentSession` and `Agent.resolveProject` tell a session or project that cannot be read from having none, so such a call fails instead of running in an unrelated folder.
